<template>
  <div class="q-pa-md q-gutter-sm">
    <div class="text-center">
      <q-chip v-if="route.name !== 'dashboard'" color="grey-9" text-color="warning" dense icon="lan">
        <span class="text-caption text-italic">{{ network }}</span>
      </q-chip>
    </div>
    <q-tree :nodes="menu" node-key="key" no-connectors default-expand-all v-model:selected="selected">
      <template v-slot:default-header="prop">
        <div class="row items-center sidebar-link" :class="{ 'sidebar-selected': selected === prop.node.key }">
          <img v-if="prop.node.img" :src="prop.node.img" class="sidebar-logo q-mr-sm" alt="" />
          <q-icon v-else :name="prop.node.icon || 'share'" :color="prop.node.iconColor" size="28px" class="q-mr-sm" />
          <div>

            {{ prop.node.label }}<q-icon v-if="prop.node.releaseTag === 'experimental'" name="science" color="yellow-8"
              dense></q-icon>
            <q-badge v-if="prop.node.soon" color="warning" text-color="dark" class="q-ml-xs" floating>
              {{ t('badge.soon') }}
            </q-badge>
          </div>

        </div>
      </template>
    </q-tree>
  </div>
</template>

<script setup lang="ts">

import { useRouter, useRoute } from 'vue-router'
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { WIZARDCONNECT_LOGO } from 'wizardconnect-vue'
import { useWalletSigner } from 'src/composables/useWalletSigner';
import { isAirdropBeaconConfigured } from 'src/core/airdrop';
import { settings } from 'src/settings';
import ReleaseTagBadge from 'src/components/ReleaseTagBadge.vue';
const network = computed(() => import.meta.env.VITE_BCH_NETWORK);

const { walletIsReady, wallet, activeProvider } = useWalletSigner();

const linksDisabled = computed(() => !walletIsReady.value);
const isColdWallet = computed(() => activeProvider.value === 'coldconnect');

/** Build-time static: the airdrop beacon entry points are parked while no category is configured. */
const airdropBeaconSoon = !isAirdropBeaconConfigured();

const receiveAddress = computed(() => {
  try {
    return wallet.value?.getDepositAddress?.(0)
  } catch (e) {
    return undefined
  }
})

defineOptions({ name: 'SidebarMenu' })
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const hrefs = {
  dashboard: '/dashboard',
  managedTokens: '/dashboard/managed-tokens',
  collectedTokens: '/dashboard/collected-tokens',
  activities: '/dashboard/activities',
  loadTransaction: '/dashboard/load-transaction',
  cauldronDexPools: '/cauldron/liquidity',
  createNewToken: '/token/create',
  createAuthKey: '/authguard/authkeys/create',
  importAuthhead: '/authguard/authheads/import',
  authguards: '/authguard/authguards',
  authguardKeys: '/authguard/authkeys',
  requests: '/wizard-connect/requests',
  airdropSelection: '/airdrop/select',
  airdropOptIn: '/airdrop/opt-in',
  help: '/help/introduction'
}

const selected = ref<string | null>(hrefs.dashboard)

/**
 * Disabled and "soon" state must reach nested entries too, not just the top level. Every node also
 * gets a unique key: group headers have no `href`, and two of them sharing `undefined` would make
 * QTree treat them as the same node (one expansion state, one meta entry).
 */
const withDisabled = (nodes: any[]): any[] =>
  nodes.map((node) => ({
    ...node,
    key: node.key ?? node.href ?? node.label,
    disabled: linksDisabled.value || Boolean(node.soon),
    ...(node.children ? { children: withDisabled(node.children) } : {}),
  }))

const menu = computed<any[]>(() => {
  const tree = [
    {
      label: 'Dashboard',
      href: hrefs.dashboard,
      icon: 'dashboard',
    },
    {
      label: t('createToken.title'),
      href: hrefs.createNewToken,
      icon: 'add',
    },
    {
      label: 'Create New AuthKey',
      href: hrefs.createAuthKey,
      icon: 'add',
    },
    {
      label: t('authguard.importAuthhead.menu'),
      href: hrefs.importAuthhead,
      icon: 'move_to_inbox',
    },

    {
      label: 'Managed Tokens',
      href: hrefs.managedTokens,
      icon: 'copyright',
    },
    {
      label: 'Collected Tokens',
      href: hrefs.collectedTokens,
      icon: 'mdi-rhombus-split',
    },

    {
      label: t('dashboard.authguards.menuGroup'),
      key: 'authguard-group',
      icon: 'mdi-shield-account-outline',
      iconColor: 'orange-9',
      // Expands on click; the children are the entries that navigate.
      selectable: false,
      children: [
        {
          label: t('dashboard.authguards.menu'),
          href: hrefs.authguards,
          icon: 'mdi-safe-square-outline',
          iconColor: 'orange-9',
        },
        {
          label: t('dashboard.authguards.keysMenu'),
          href: hrefs.authguardKeys,
          icon: 'key',
          iconColor: 'orange-9',
        },
      ],
    },

    {
      label: t('airdropSelectionPage.menuGroup'),
      key: 'airdrop-group',
      icon: 'mdi-parachute',
      // Expands on click; the children are the entries that navigate.
      selectable: false,
      children: [
        {
          label: t('airdropSelectionPage.menuLabel'),
          href: hrefs.airdropSelection,
          icon: 'mdi-send',
          soon: airdropBeaconSoon,
        },
        {
          label: t('airdropBeaconOptInPage.pageTitle'),
          href: hrefs.airdropOptIn,
          img: '/images/airdrop-beacon-icon.png',
          soon: airdropBeaconSoon,
        },
      ],
    },
    ...(isColdWallet.value
      ? [{
        label: t('coldConnect.loadPsbt.menuLabel'),
        href: hrefs.loadTransaction,
        icon: 'upload_file',
      }]
      : []),
    ...(settings.cauldron.enabled
      ? [{
        label: t('liquidityPoolsPage.menuLabel'),
        href: hrefs.cauldronDexPools,
        img: '/images/cauldron-logo.png',
        releaseTag: settings.cauldron.releaseTag,
      }]
      : []),
    {
      label: 'Activities',
      href: hrefs.activities,
      icon: 'history',
    },
    {
      label: 'Requests',
      href: hrefs.requests,
      img: WIZARDCONNECT_LOGO,
    },

  ]

  const mapped = withDisabled(tree)

  // Documentation stays reachable before a wallet is connected, so it is added outside the
  // wallet-readiness guard that `withDisabled` applies to every other entry.
  mapped.push({
    label: t('help.menuLabel'),
    key: '/help',
    href: hrefs.help,
    icon: 'help_outline',
    disabled: false,
  })

  if (import.meta.env.VITE_CTS_ADMIN_ADDRESS && import.meta.env.VITE_CTS_ADMIN_ADDRESS === receiveAddress.value) {
    mapped.push({
      label: 'Admin',
      key: '/admin',
      href: '/admin',
      icon: 'mdi-security',
      iconColor: 'accent',
      disabled: false
    })
  }
  return mapped
})

const flattenHrefs = (nodes: any[]): string[] =>
  nodes.flatMap((node) => [
    ...(node.href ? [node.href] : []),
    ...(node.children ? flattenHrefs(node.children) : []),
  ])

const menuHrefs = computed(() => flattenHrefs(menu.value))

watch(() => selected.value, (currentlySelected) => {
  // Navigate only on a real selection change. The route watcher below also updates `selected` when
  // the user navigates by other means — e.g. a programmatic redirect that carries a query string —
  // and replacing with the bare path there would silently drop that query.
  if (currentlySelected && currentlySelected !== route.path) {
    router.replace(currentlySelected)
  }
})

watch(() => route.path, (currentPath) => {
  selected.value = menuHrefs.value.includes(currentPath) ? currentPath : null
}, { immediate: true })

</script>

<style lang="scss">
/* q-tree__node-header relative-position row no-wrap items-center q-tree__node--link q-hoverable q-focusable q-tree__node--selected {} */
.q-tree__node--selected {
  color: rgb(254, 254, 254);
  background: linear-gradient(90deg, rgba(39, 48, 68, 0.978) 0%, rgba(24, 27, 36, 0.98), 42%, rgb(26, 41, 62) 77%, rgb(42, 70, 91) 100%);
  border-radius: 25px
}

.sidebar-logo {
  width: 28px;
  height: 28px;
  object-fit: contain;
  border-radius: 6px;
  flex-shrink: 0;
}

.sidebar-link {
  letter-spacing: 2px;
}

.sidebar-link:not(.sidebar-selected) {
  color: rgba(255, 255, 255, 0.55);
  transition: color 0.2s ease, background-color 0.2s ease;
}

.sidebar-link:not(.sidebar-selected):hover {
  color: rgba(255, 255, 255, 0.85);
}

.sidebar-selected {
  color: #fff;
}

/* Inert while the wallet is initializing. QTree marks the node disabled, which already blocks its
   pointer events; cancel its extra dimming so the label stays readable, then set the muted colour. */
.q-tree__node--disabled>div {
  opacity: 1 !important;
}

.q-tree__node--disabled .sidebar-link,
.q-tree__node--disabled .sidebar-link:hover {
  color: rgba(255, 255, 255, 0.35);
  cursor: not-allowed;
}
</style>