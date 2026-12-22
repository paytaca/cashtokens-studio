<template>
  <router-view />
  <ColdConnectSigningDialog
    :show="coldSigningShow"
    :phase="coldDialogPhase"
    :psbt-base64="coldPsbtBase64"
    :summary="coldSummary"
    :descriptor="coldDescriptor"
    :scan-progress="coldScanProgress"
    :partial-info="coldPartialInfo"
    :partial-psbt-base64="coldPartialPsbtBase64"
    :error-info="coldErrorInfo"
    @update:show="onColdDialogShow"
    @cancel="coldConnectWallet.cancelSigning"
    @scan-signed="coldConnectWallet.beginScanning"
    @back-to-qr="coldConnectWallet.backToQr"
    @frame-detected="coldConnectWallet.handleScanFrame"
    @paste-payload="coldConnectWallet.handlePastedPayload"
    @retry-scan="coldConnectWallet.retryScan"
  />
</template>

<script setup lang="ts">
import { watch, provide, ref, onMounted } from 'vue';
import { useWizardConnectWallet } from './composables/useWizardConnectWallet';
import { useWalletSigner } from './composables/useWalletSigner';
import { isWalletConnectEnabled, useWalletConnectWallet } from './composables/useWalletConnectWallet';
import { useColdConnectWallet } from './composables/useColdConnectWallet';
import ColdConnectSigningDialog from './components/cold-connect/ColdConnectSigningDialog.vue';
import { useWalletStore } from './stores/wallet';
import { Notify } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { useAuthguardStore } from './stores/authguard';
import { UtxoWithAuthKey } from './core/types';
import { AuthheadId } from './core/authguard';

import { useRegistryStore } from './stores/registry';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';

const { setActiveIdentitySnapshot } = useRegistryStore();
const wizardConnectWallet = useWizardConnectWallet();
const { state, manager, connect } = wizardConnectWallet;

// `wallet` and `walletIsReady` come from the signer so both connect paths are visible app-wide;
// WizardConnect's own `state`/`manager` still drive its reconnect and QR flow.
const walletSigner = useWalletSigner();
const { wallet, walletIsReady } = walletSigner;
const { restore: restoreWalletConnect } = useWalletConnectWallet();
const coldConnectWallet = useColdConnectWallet();
const { restore: restoreColdConnect } = coldConnectWallet;
const {
  dialogShow: coldSigningShow,
  dialogPhase: coldDialogPhase,
  activePsbtBase64: coldPsbtBase64,
  activeSummary: coldSummary,
  activeDescriptor: coldDescriptor,
  scanProgress: coldScanProgress,
  partialInfo: coldPartialInfo,
  partialPsbtBase64: coldPartialPsbtBase64,
  errorInfo: coldErrorInfo,
} = coldConnectWallet;
const walletStore = useWalletStore();

const authguardStore = useAuthguardStore();
const { setActiveAuthhead, loadAuthhead, loadAuthkeys, loadAuthheads, reconcileActiveAuthhead } =
  authguardStore;
const { activeAuthhead } = storeToRefs(authguardStore);

provide('wizardConnectWallet', wizardConnectWallet);
provide('walletSigner', walletSigner);

/**
 * False until the WalletConnect restore attempt has settled. The redirect watcher below has to wait
 * for it, otherwise a restored WalletConnect session would be bounced to the index page on load.
 */
const walletConnectRestoreDone = ref(!isWalletConnectEnabled());
const coldConnectRestoreDone = ref(false);

const onColdDialogShow = (show: boolean) => {
  if (!show) coldConnectWallet.closeSigningDialog();
};

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const dashboardVisited = ref<boolean>(false);

/**
 * Warm the authguard store the moment a wallet is available, so the managed tokens page opens with
 * rows instead of a skeleton. Silent and fire-and-forget: it must not delay the connect flow, and
 * it must not replace rows that are already on screen. The wallet's UTXO set is already cached by
 * then (initWallet syncs it), so this costs no extra chain request.
 *
 * The tail of the warm-up reconciles a restored authhead with the chain: the stored selection is
 * otherwise only refreshed by the page that spends it, so a mint or publish that ran elsewhere
 * leaves this session pointing at an authhead that has already been superseded.
 */
const warmUpAuthguardData = async () => {
  try {
    await loadAuthkeys(wallet.value, undefined, true)
    await reconcileActiveAuthhead()
  } catch (error) {
    console.error(error)
  }
};

watch(
  () => wallet.value?.ready,
  async (walletIsReady) => {
    if (walletIsReady) warmUpAuthguardData();
    if (
      walletIsReady &&
      route.query.authkey &&
      route.query.authhead &&
      !activeAuthhead.value
    ) {
      const [txid, vout] = (route.query.authkey as string).split(':');
      if (!txid || !vout) {
        return;
      }
      const authkey = wallet.value?.utxos?.find((authkeyUtxo) => {
        return authkeyUtxo.txid === txid && Number(authkeyUtxo.vout) === Number(vout);
      });

      if (!authkey) {
        return;
      }

      if (authkey) {
        const authhead = await loadAuthhead({
          authkey,
          authheadId: route.query?.authhead as AuthheadId,
        });
        if (!authhead) {
          return;
        }
        setActiveAuthhead(authhead as UtxoWithAuthKey);
        setActiveIdentitySnapshot(authhead.identitySnapshot);
      }
    }
  }
);

/**
 * Redirects to the index page when no wallet is connected. `flush: 'sync'` matters: the mount hook
 * restores the current path with `router.replace` right after the WalletConnect restore settles, and
 * a queued watcher would otherwise push '/' after that replace and lose the deep link.
 */
watch(
  () => [state.value, walletConnectRestoreDone.value, coldConnectRestoreDone.value, walletSigner.activeProvider.value] as const,
  () => {
    if (!walletConnectRestoreDone.value || !coldConnectRestoreDone.value) return;
    if (walletSigner.activeProvider.value === 'wallet-connect') return;
    if (walletSigner.activeProvider.value === 'coldconnect') return;
    if (
      state.value === 'disconnected' ||
      (state.value === 'idle' && !Boolean(manager.value))
    ) {
      router.push('/');
    }
  },
  { immediate: true, flush: 'sync' }
);

watch(
  () => walletSigner.activeProvider.value,
  (provider) => {
    if (provider === 'wallet-connect') walletStore.setConnectionType('walletconnect');
    else if (provider === 'wizard-connect') walletStore.setConnectionType('wizardconnect');
  },
  { flush: 'sync' }
);

onMounted(async () => {
  // Re-attach to a WalletConnect session the wallet still remembers. Runs here (not during setup)
  // because it touches localStorage and the relay.
  try {
    await restoreWalletConnect();
  } finally {
    walletConnectRestoreDone.value = true;
  }

  if (!walletSigner.activeProvider.value) {
    try {
      await restoreColdConnect();
    } catch (error) {
      console.error('Cold Connect restore failed:', error);
      Notify.create({ type: 'negative', message: t('coldConnect.restoreFailed') });
    }
  }
  coldConnectRestoreDone.value = true;

  if (process.env.CLIENT) {
    const [navigation] = performance.getEntriesByType('navigation');
    if ((navigation as PerformanceNavigationTiming)?.type === 'reload') {
      const url = new URL(navigation!.name);
      router.replace({
        path: url.pathname,
        query: {
          ...Object.fromEntries(new URLSearchParams(url.search)),
        },
      });
    }
  }
});
</script>
