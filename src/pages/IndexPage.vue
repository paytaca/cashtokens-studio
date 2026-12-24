<template>
  <q-page class="index-page text-white">
    <!-- The app's sidebar (and its Help entry) only appears once a wallet is connected, so the
         connect screen needs its own way into the documentation. -->
    <q-btn v-if="!walletIsReady" round unelevated icon="help_outline" color="grey-9" text-color="grey-3"
      class="index-help-btn" :to="{ name: 'help-introduction' }" :aria-label="t('help.needHelp')">
      <q-tooltip>{{ t('help.needHelp') }}</q-tooltip>
    </q-btn>

    <div class="index-shell">
      <div class="row items-center q-col-gutter-xl">

        <!-- Hero panel (desktop only) -->
        <div v-if="showHeroPanel" class="col-12 col-md-6 gt-sm">
          <div class="hero-panel relative-position overflow-hidden">
            <div class="hero-texture absolute-full" aria-hidden="true" />
            <div class="hero-glow" aria-hidden="true" />
            <div class="hero-ring hero-ring--one" aria-hidden="true" />
            <div class="hero-ring hero-ring--two" aria-hidden="true" />

            <div class="hero-content relative-position column items-start q-pa-xl">
              <q-chip dense outline color="primary" text-color="primary" class="index-eyebrow-chip">
                {{ t('index.hero.badge') }}
              </q-chip>

              <q-img src="/images/cts_transparent.png" class="hero-logo q-mt-lg" alt="CashTokens Studio" />

              <div class="hero-headline text-h4 text-weight-bold q-mt-lg">
                {{ t('index.hero.tagline') }}
              </div>

              <p class="hero-description text-body1 text-grey-5 q-mt-md q-mb-none">
                {{ t('index.hero.description') }}
              </p>
            </div>

            <div class="hero-footer relative-position row items-center q-pa-xl q-pt-none q-gutter-sm">
              <q-chip v-for="item in heroHighlights" :key="item.label" dense outline color="grey-4" text-color="grey-4"
                :icon="item.icon" class="hero-highlight-chip">
                {{ item.label }}
              </q-chip>
            </div>
          </div>
        </div>

        <!-- Connect column -->
        <div class="col-12 col-md-6">
          <div class="connect-column column q-gutter-md">

            <!-- Compact logo when the hero panel is hidden -->
            <div v-if="!showHeroPanel" class="column items-center q-mb-md">
              <q-img src="/images/cts_transparent.png" class="mobile-logo" alt="CashTokens Studio" />
            </div>

            <template v-if="!walletIsReady">
              <div class="q-mb-sm">
                <div class="section-eyebrow text-overline text-primary text-weight-medium">
                  {{ t('index.connect.eyebrow') }}
                </div>
                <div class="text-h5 text-weight-bold">{{ t('index.connect.title') }}</div>
                <div class="text-body2 text-grey-5 q-mt-xs">{{ t('index.connect.hint') }}</div>
              </div>

              <!-- Primary: WizardConnect -->
              <q-card v-ripple class="connect-card connect-card--primary"
                :class="{ 'connect-card--busy': isConnecting }" role="button" tabindex="0" :aria-busy="isConnecting"
                :aria-disabled="isConnecting || walletIsReady" @click="onConnect" @keydown.enter="onConnect"
                @keydown.space.prevent="onConnect">
                <q-card-section class="row items-center no-wrap q-pa-md">
                  <div class="connect-icon connect-icon--primary">
                    <q-img :src="WIZARDCONNECT_LOGO" class="connect-icon-img" />
                  </div>

                  <div class="col q-ml-md" style="min-width: 0">
                    <div class="text-subtitle1 text-weight-bold text-white">
                      {{ isConnecting ? connectingLabel : t('index.connect.wizardConnect.title') }}
                    </div>

                    <div v-if="!isConnecting" class="text-caption text-grey-5 q-mt-xs">
                      {{ t('index.connect.wizardConnect.subtitle') }}
                    </div>

                    <q-linear-progress v-if="isConnecting" indeterminate rounded color="primary" track-color="grey-9"
                      class="q-mt-sm" size="4px" />
                  </div>

                  <q-icon v-if="!isConnecting" name="arrow_forward" size="22px" color="grey-6"
                    class="connect-arrow q-ml-md" />
                </q-card-section>
              </q-card>

              <!-- WalletConnect -->
              <q-card v-if="walletConnectEnabled" v-ripple class="connect-card"
                :class="{ 'connect-card--busy': walletConnectState === 'connecting' }" role="button" tabindex="0"
                :aria-busy="walletConnectState === 'connecting'"
                :aria-disabled="walletConnectState === 'connecting' || walletIsReady" @click="onWalletConnect"
                @keydown.enter="onWalletConnect" @keydown.space.prevent="onWalletConnect">
                <q-card-section class="row items-center no-wrap q-pa-md">
                  <div class="connect-icon">
                    <q-img src="/images/walletconnect_icon.png" fit="contain" class="connect-icon-img" />
                  </div>

                  <div class="col q-ml-md" style="min-width: 0">
                    <div class="text-subtitle1 text-weight-bold text-white">
                      {{ t('index.connect.walletConnect.title') }}
                    </div>
                    <div class="text-caption text-grey-5 q-mt-xs">
                      {{ walletConnectState === 'connecting'
                        ? t('index.connect.walletConnect.connecting')
                        : t('index.connect.walletConnect.subtitle') }}
                    </div>
                    <q-linear-progress v-if="walletConnectState === 'connecting'" indeterminate rounded color="primary"
                      track-color="grey-9" class="q-mt-sm" size="4px" />
                  </div>

                  <q-icon v-if="walletConnectState !== 'connecting'" name="arrow_forward" size="20px" color="grey-6"
                    class="connect-arrow q-ml-md" />
                </q-card-section>
              </q-card>

              <!-- Paytaca Cold Connect -->
              <q-card v-ripple class="connect-card" :class="{ 'connect-card--busy': coldConnecting }" role="button"
                tabindex="0" :aria-busy="coldConnecting" :aria-disabled="coldConnecting || walletIsReady"
                @click="onConnectCold" @keydown.enter="onConnectCold" @keydown.space.prevent="onConnectCold">
                <q-card-section class="row items-center no-wrap q-pa-md">
                  <div class="connect-icon">
                    <q-img src="/images/paytaca_cold_logo.png" fit="contain" class="connect-icon-img" />
                  </div>

                  <div class="col q-ml-md" style="min-width: 0">
                    <div class="text-subtitle1 text-weight-bold text-white">
                      {{ t('index.connect.coldConnect.title') }}
                    </div>
                    <div class="text-caption text-grey-5 q-mt-xs">
                      {{ coldConnecting
                        ? t('index.connect.coldConnect.connecting')
                        : t('index.connect.coldConnect.subtitle') }}
                    </div>
                    <q-linear-progress v-if="coldConnecting" indeterminate rounded color="primary" track-color="grey-9"
                      class="q-mt-sm" size="4px" />
                  </div>

                  <q-icon v-if="!coldConnecting" name="arrow_forward" size="20px" color="grey-6"
                    class="connect-arrow q-ml-md" />
                </q-card-section>
              </q-card>
            </template>

            <!-- Connected state -->
            <template v-else>
              <q-card class="connect-card connect-card--primary">
                <q-card-section class="column items-start q-pa-lg">
                  <div class="connect-icon connect-icon--primary">
                    <q-icon name="check_circle" size="30px" color="primary" />
                  </div>
                  <div class="text-h6 text-weight-bold q-mt-md">{{ t('index.connected.title') }}</div>
                  <!-- <div class="text-body2 text-grey-5 q-mt-xs">{{ t('index.connected.subtitle') }}</div> -->
                  <q-chip v-if="coldConvertedFromXpub" dense outline color="warning" text-color="warning"
                    icon="warning_amber" class="q-mt-sm">
                    {{ t('coldConnect.status.convertedFromMainnetXpub') }}
                  </q-chip>
                  <q-btn unelevated no-caps icon="dashboard" :label="t('index.connected.action')"
                    :to="{ name: 'dashboard' }" class="q-mt-md" />
                </q-card-section>
              </q-card>

              <div class="q-mt-sm">
                <div class="section-eyebrow text-overline text-primary text-weight-medium">
                  {{ t('index.create.title') }}
                </div>
                <div class="text-h6 text-weight-bold">{{ t('index.create.subtitle') }}</div>
              </div>

              <div class="column q-gutter-sm">
                <q-card v-for="card in featureCards" :key="card.name" v-ripple class="connect-card feature-card"
                  role="button" tabindex="0" @click="onFeatureCardClick(card)" @keydown.enter="onFeatureCardClick(card)"
                  @keydown.space.prevent="onFeatureCardClick(card)">
                  <q-card-section class="row items-center no-wrap q-pa-md">
                    <div class="connect-icon feature-graphic" :class="`graphic-${card.name}`">
                      <q-icon :name="card.icon" size="28px" />
                    </div>
                    <div class="col q-ml-md" style="min-width: 0">
                      <div class="text-subtitle1 text-weight-bold text-white">{{ card.title }}</div>
                      <div class="text-caption text-grey-5 q-mt-xs">{{ card.caption }}</div>
                    </div>
                    <q-icon name="arrow_forward" size="20px" color="grey-6" class="connect-arrow q-ml-md" />
                  </q-card-section>
                </q-card>
              </div>
            </template>

          </div>
        </div>

      </div>
    </div>

    <WizardConnectQRDialog :show="showQR" :qr-uri="qrUri as string" :uri="uri as string" :onClose="closeQR"
      :title="t('index.connect.wizardConnect.title')" :subtitle="t('index.connect.wizardConnect.qrSubtitle')"
      :copy-label="t('index.connect.wizardConnect.copyUri')" :qr-copy-label="t('index.connect.wizardConnect.copyQr')"
      @update:show="onQRUpdateShow" />

    <ColdConnectImportDialog :show="coldImportShow" :busy="coldImportBusy" :preview="coldImportPreview"
      :preview-error="coldImportPreviewError" :error-info="coldImportError" @update:show="onColdImportShow"
      @text-change="onColdTextChange" @submit="onColdSubmit" />
  </q-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { WIZARDCONNECT_LOGO, WizardConnectQRDialog } from 'wizardconnect-vue';
import { useWizardConnectWallet } from 'src/composables/useWizardConnectWallet';
import { useWalletSigner } from 'src/composables/useWalletSigner';
import { useWalletConnectWallet } from 'src/composables/useWalletConnectWallet';
import { useColdConnectWallet } from 'src/composables/useColdConnectWallet';
import ColdConnectImportDialog from 'src/components/cold-connect/ColdConnectImportDialog.vue';
import { ColdConnectError, type ColdConnectDescriptor } from 'src/core/cold-connect';
import type { ColdConnectUiError } from 'src/composables/useColdConnectWallet';

const { t } = useI18n();
const $q = useQuasar();
const router = useRouter();

$q.dark.set(true);

const { state, connect, showQR, uri, qrUri, closeConnectDialog } =
  useWizardConnectWallet();
const { walletIsReady } = useWalletSigner();
const {
  isEnabled: walletConnectEnabled,
  state: walletConnectState,
  connect: connectWalletConnect,
} = useWalletConnectWallet();
const coldConnect = useColdConnectWallet();
const coldConnecting = coldConnect.isConnecting;
const coldConvertedFromXpub = computed(
  () => coldConnect.activeDescriptor.value?.convertedFromMainnetXpub === true
);

const coldImportShow = ref(false);
const coldImportBusy = ref(false);
const coldImportPreview = ref<ColdConnectDescriptor | null>(null);
const coldImportPreviewError = ref<ColdConnectUiError | null>(null);
const coldImportError = ref<ColdConnectUiError | null>(null);

/** Covers the post-connect window too: `state` is already 'connected' while initWallet() runs. */
const isConnecting = computed(
  () =>
    state.value === 'connecting' ||
    state.value === 'reconnecting' ||
    (state.value === 'connected' && !walletIsReady.value)
);

const connectingLabel = computed(() => {
  if (state.value === 'reconnecting') return t('index.connect.reconnecting');
  if (state.value === 'connected') return t('info.initializingWallet');
  return t('index.connect.connecting');
});

const heroHighlights = computed(() => [
  { icon: 'toll', label: t('index.hero.highlights.fungible') },
  { icon: 'art_track', label: t('index.hero.highlights.nft') },
  { icon: 'verified_user', label: t('index.hero.highlights.authguard') },
]);

const showHeroPanel = computed(() => $q.screen.gt.sm);

const featureCards = computed(() => [
  {
    name: 'fungible',
    icon: 'payments',
    title: t('index.createFungible.title'),
    caption: t('index.createFungible.caption'),
    query: { type: 'Fungible' },
  },
  {
    name: 'nft',
    icon: 'art_track',
    title: t('index.createNft.title'),
    caption: t('index.createNft.caption'),
    query: { type: 'NonFungible' },
  },
]);

const onFeatureCardClick = (card: { query: Record<string, string> }) => {
  if (!walletIsReady.value) return;
  router.push({ name: 'create-token', query: card.query });
};

const onConnect = () => {
  if (isConnecting.value || walletIsReady.value) return;
  connect();
};

/** The WalletConnect card is its own button: connect from the card click. */
const onWalletConnect = async () => {
  if (walletConnectState.value === 'connecting' || walletIsReady.value) return;
  try {
    await connectWalletConnect();
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: `${t('index.connect.walletConnect.failed')}: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
};

const onConnectCold = () => {
  if (coldConnecting.value || walletIsReady.value) return;
  coldImportPreview.value = null;
  coldImportPreviewError.value = null;
  coldImportError.value = null;
  coldImportShow.value = true;
};

const onColdImportShow = (show: boolean) => {
  coldImportShow.value = show;
};

const onColdTextChange = (raw: string) => {
  coldImportError.value = null;
  if (!raw.trim()) {
    coldImportPreview.value = null;
    coldImportPreviewError.value = null;
    return;
  }
  const result = coldConnect.inspectInput(raw);
  if (result.success) {
    coldImportPreview.value = result.value;
    coldImportPreviewError.value = null;
  } else {
    coldImportPreview.value = null;
    coldImportPreviewError.value = { code: result.code, detail: result.detail };
  }
};

const confirmMainnetXpubConversion = () =>
  new Promise<boolean>((resolve) => {
    let settled = false;
    const settle = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const message = [
      `<p class="q-mb-sm">${t('coldConnect.import.xpubWarning.body')}</p>`,
      `<p class="q-mb-sm">${t('coldConnect.import.xpubWarning.conversion')}</p>`,
      '<ul class="q-pl-md q-mb-sm">',
      `<li class="q-mb-xs">${t('coldConnect.import.xpubWarning.privacy')}</li>`,
      `<li class="q-mb-xs">${t('coldConnect.import.xpubWarning.signing')}</li>`,
      '</ul>',
      `<p class="q-mb-none text-warning">${t('coldConnect.import.xpubWarning.recommendation')}</p>`,
    ].join('');
    $q.dialog({
      class: 'bg-dark text-grey-2',
      style: 'width: 100%; max-width: min(92vw, 36rem);',
      title: t('coldConnect.import.xpubWarning.title'),
      html: true,
      message,
      persistent: true,
      ok: {
        label: t('coldConnect.import.xpubWarning.confirm'),
        color: 'warning',
        textColor: 'white',
        unelevated: true,
        noCaps: true,
        icon: 'swap_horiz',
      },
      cancel: {
        label: t('coldConnect.import.xpubWarning.cancel'),
        color: 'grey-5',
        flat: true,
        noCaps: true,
      },
    })
      .onOk(() => settle(true))
      .onCancel(() => settle(false))
      .onDismiss(() => settle(false));
  });

const onColdSubmit = async (raw: string) => {
  coldImportError.value = null;
  try {
    const inspection = coldConnect.inspectInput(raw);
    const requiresXpubConversion =
      inspection.success &&
      inspection.value.network === 'chipnet' &&
      inspection.value.convertedFromMainnetXpub === true;
    if (requiresXpubConversion) {
      const confirmed = await confirmMainnetXpubConversion();
      if (!confirmed) return;
    }
    coldImportBusy.value = true;
    await coldConnect.connectFromDescriptor(raw, {
      convertMainnetXpubToTestnet: requiresXpubConversion,
    });
    coldImportShow.value = false;
  } catch (error) {
    if (error instanceof ColdConnectError) {
      coldImportError.value = { code: error.code, detail: error.detail };
    } else {
      coldImportError.value = {
        code: 'unknown_error',
        detail: error instanceof Error ? error.message : String(error)
      };
    }
  } finally {
    coldImportBusy.value = false;
  }
};

const closeQR = () => {
  closeConnectDialog();
};

const onQRUpdateShow = (val: boolean) => {
  if (!val) closeConnectDialog();
};
</script>

<style scoped>
/* -------------------------------------------------------------------------- */
/* Layout                                                                     */
/* -------------------------------------------------------------------------- */

.index-page {
  min-height: 100%;
  overflow-x: hidden;
  background:
    radial-gradient(60% 45% at 50% 0%, rgba(38, 166, 154, 0.16) 0%, transparent 70%),
    radial-gradient(50% 40% at 85% 100%, rgba(49, 142, 235, 0.1) 0%, transparent 70%),
    #0d0f13;
}

/* Stays in the corner of the viewport where the app header would normally sit. */
.index-help-btn {
  position: fixed;
  top: 12px;
  right: 16px;
  z-index: 10;
  background: rgba(13, 15, 19, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.index-shell {
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  max-width: 1120px;
  min-height: 100vh;
  margin: 0 auto;
  padding: 48px 16px;
}

.index-eyebrow-chip {
  letter-spacing: 0.4px;
  background: rgba(38, 166, 154, 0.08);
  border-color: rgba(38, 166, 154, 0.35);
}

.section-eyebrow {
  letter-spacing: 1.6px;
  font-size: 11px;
}

/* -------------------------------------------------------------------------- */
/* Hero panel                                                                 */
/* -------------------------------------------------------------------------- */

.hero-panel {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 560px;
  border-radius: 28px;
  background:
    radial-gradient(120% 90% at 15% 0%, rgba(38, 166, 154, 0.35) 0%, transparent 55%),
    radial-gradient(90% 80% at 100% 100%, rgba(49, 142, 235, 0.28) 0%, transparent 55%),
    linear-gradient(155deg, #161d26 0%, #0d1117 60%, #0a0d12 100%);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}

.hero-texture {
  pointer-events: none;
  background-image:
    radial-gradient(rgba(255, 255, 255, 0.14) 1px, transparent 1.5px),
    repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.035) 0 1px, transparent 1px 16px);
  background-size: 22px 22px, auto;
  mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.9) 0%, rgba(0, 0, 0, 0.35) 60%, transparent 100%);
  -webkit-mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.9) 0%, rgba(0, 0, 0, 0.35) 60%, transparent 100%);
}

.hero-glow {
  position: absolute;
  top: 32%;
  right: -90px;
  width: 280px;
  height: 280px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(38, 166, 154, 0.35), transparent 70%);
  filter: blur(10px);
  pointer-events: none;
}

.hero-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.08);
  pointer-events: none;
}

.hero-ring--one {
  top: -120px;
  right: -100px;
  width: 340px;
  height: 340px;
  box-shadow: inset 0 0 80px rgba(38, 166, 154, 0.15);
}

.hero-ring--two {
  bottom: -80px;
  left: -60px;
  width: 220px;
  height: 220px;
  border-color: rgba(38, 166, 154, 0.18);
}

.hero-content,
.hero-footer {
  z-index: 1;
}

.hero-logo {
  width: 100%;
  max-width: 340px;
  filter:
    drop-shadow(0 0 18px rgba(255, 255, 255, 0.06)) drop-shadow(0 12px 30px rgba(0, 0, 0, 0.3));
}

.hero-headline {
  line-height: 1.2;
  letter-spacing: -0.5px;
}

.hero-description {
  max-width: 420px;
  line-height: 1.6;
}

.hero-highlight-chip {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.12);
}

/* -------------------------------------------------------------------------- */
/* Connect column                                                             */
/* -------------------------------------------------------------------------- */

.connect-column {
  width: 100%;
  max-width: 480px;
  margin-inline: auto;
}

.mobile-logo {
  width: 100%;
  max-width: 260px;
  filter:
    drop-shadow(0 0 18px rgba(255, 255, 255, 0.06)) drop-shadow(0 12px 30px rgba(0, 0, 0, 0.3));
}

.connect-card {
  border-radius: 18px;
  background: linear-gradient(135deg, rgba(35, 40, 51, 0.98), rgba(25, 28, 36, 0.98));
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
  transition:
    border-color 160ms ease,
    box-shadow 160ms ease,
    transform 160ms ease;
  -webkit-tap-highlight-color: transparent;
}

.connect-card--primary {
  border-color: rgba(38, 166, 154, 0.35);
  background:
    linear-gradient(135deg, rgba(38, 166, 154, 0.14), rgba(25, 28, 36, 0.98) 55%);
  box-shadow:
    0 10px 30px rgba(0, 0, 0, 0.3),
    0 0 28px rgba(38, 166, 154, 0.1);
}

.connect-card:not(.connect-card--busy):hover {
  transform: translateY(-2px);
  border-color: rgba(38, 166, 154, 0.55);
  box-shadow:
    0 16px 40px rgba(0, 0, 0, 0.4),
    0 0 32px rgba(38, 166, 154, 0.18);
}

.connect-card:focus-visible {
  outline: 2px solid rgba(38, 166, 154, 0.6);
  outline-offset: 2px;
}

.connect-card--busy {
  cursor: progress;
}

.connect-icon {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: background-color 160ms ease, border-color 160ms ease;
}

.connect-icon--primary {
  background: rgba(38, 166, 154, 0.14);
  border-color: rgba(38, 166, 154, 0.3);
}

.connect-card:not(.connect-card--busy):hover .connect-icon {
  background: rgba(38, 166, 154, 0.18);
  border-color: rgba(38, 166, 154, 0.35);
}

.connect-icon-img {
  width: 34px;
  height: 34px;
  border-radius: 8px;
}

.connect-arrow {
  transition: transform 160ms ease, color 160ms ease;
}

.connect-card:not(.connect-card--busy):hover .connect-arrow {
  color: #fff;
  transform: translateX(3px);
}

.feature-card {
  cursor: pointer;
}

.graphic-fungible {
  color: #81c784;
  background: rgba(129, 199, 132, 0.12);
  border-color: rgba(129, 199, 132, 0.28);
}

.graphic-nft {
  color: #64b5f6;
  background: rgba(100, 181, 246, 0.12);
  border-color: rgba(100, 181, 246, 0.28);
}

.connect-card:not(.connect-card--busy):hover .graphic-fungible {
  background: rgba(129, 199, 132, 0.2);
  border-color: rgba(129, 199, 132, 0.4);
}

.connect-card:not(.connect-card--busy):hover .graphic-nft {
  background: rgba(100, 181, 246, 0.2);
  border-color: rgba(100, 181, 246, 0.4);
}

/* -------------------------------------------------------------------------- */
/* Mobile                                                                     */
/* -------------------------------------------------------------------------- */

@media (max-width: 1023.98px) {
  .index-shell {
    padding: 32px 16px;
  }
}

@media (max-width: 599.98px) {
  .index-help-btn {
    top: 10px;
    right: 12px;
  }

  .mobile-logo {
    max-width: 220px;
  }

  .connect-card {
    border-radius: 16px;
  }

  .connect-icon {
    width: 48px;
    height: 48px;
    border-radius: 14px;
  }

  .connect-icon-img {
    width: 28px;
    height: 28px;
  }
}
</style>
