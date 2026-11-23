<template>
  <q-page class="bg-dark-page text-grey-1 q-pb-xl page-root">
    <div class="q-px-md q-px-md-xl content-container q-mt-xl q-gutter-y-lg">
      <ExplainerBanner class="q-my-md" icon="mdi-parachute" :title="$t('airdropSelectionPage.pageTitle')"
        :description="$t('airdropSelectionPage.pageSubtitle')" />

      <q-card class="q-pa-lg rounded-borders">
        <template v-if="firstLoadPending">
          <div v-for="i in 3" :key="i" class="row items-center q-gutter-x-md q-pa-md bg-dark q-mb-sm rounded-borders">
            <q-skeleton type="rect" size="36px" class="rounded-borders" />
            <div class="column q-gutter-y-xs" style="flex: 1">
              <q-skeleton type="rect" height="14px" width="40%" class="rounded-borders" />
              <q-skeleton type="rect" height="12px" width="25%" class="rounded-borders" />
            </div>
            <q-skeleton type="rect" height="14px" width="80px" class="rounded-borders" />
          </div>
        </template>

        <template v-else-if="eligibleAuthheads.length > 0">
          <div class="row q-mb-md">
            <q-input v-model="searchQuery" dark dense outlined
              :placeholder="$t('airdropSelectionPage.searchPlaceholder')" class="bg-grey-10"
              style="border-radius: 0.75rem; min-width: 220px">
              <template v-slot:prepend>
                <q-icon name="search" color="grey-6" />
              </template>
              <template v-slot:append v-if="searchQuery">
                <q-icon name="close" color="grey-6" class="cursor-pointer" @click="searchQuery = ''" />
              </template>
            </q-input>
          </div>

          <q-table :rows="filteredAuthheads" :columns="columns" :row-key="rowId" flat
            class="border-radius-12 token-reserves-table" @row-click.stop="onRowClick">
            <template v-slot:body-cell-token="props">
              <q-td :props="props">
                <div class="flex items-center no-wrap q-gutter-x-md">
                  <div class="flex column items-center">
                    <q-avatar size="36px" class="bg-grey-9 border-radius-8 shadow-1">
                      <q-img v-if="props.row.identitySnapshot?.uris?.icon"
                        :src="ipfsToGatewayUrl(props.row.identitySnapshot?.uris?.icon)!" fit="cover"></q-img>
                      <q-img v-else
                        :src="`https://api.dicebear.com/10.x/identicon/svg?seed=${props.row.token?.commitment}`"
                        fit="cover">
                        <q-tooltip class="bg-grey-9 text-caption text-grey-4">{{ $t('dashboard.managed.noIconTooltip') }}
                        </q-tooltip>
                      </q-img>
                    </q-avatar>
                    <span v-if="!props.row.identitySnapshot?.uris?.icon" class="text-grey-6 font-8 q-mt-xs"
                      style="line-height: 1">{{ $t('dashboard.managed.noIcon') }}</span>
                  </div>
                  <div>
                    <div class="flex items-center q-gutter-x-xs">
                      <span class="text-caption token-symbol">
                        {{
                          props.row.identitySnapshot?.token?.symbol ||
                          $t('dashboard.managed.symbolUnknown')
                        }}
                      </span>
                      <span class="text-grey-7">-</span>
                      <span class="flex items-center text-caption text-grey-5 text-mono">
                        {{ shortenTokenId(props.row.token!.category) }}
                        <CopyText :text="props.row.token!.category" />
                      </span>
                    </div>
                    <div class="flex items-center q-gutter-x-xs q-mt-xs">
                      <q-badge v-if="getTokenType(props.row) === 'mixed'" color="dark" text-color="orange-4"
                        class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                        <q-icon name="auto_awesome" size="10px" class="q-mr-xs" />
                        {{ $t('dashboard.managed.badgeMixed') }}
                      </q-badge>
                      <q-badge v-else color="dark" text-color="green-4"
                        class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                        <q-icon name="money" size="10px" class="q-mr-xs" />
                        {{ $t('dashboard.managed.badgeFungible') }}
                      </q-badge>
                    </div>
                  </div>
                </div>
              </q-td>
            </template>

            <template v-slot:body-cell-fungibleReserves="props">
              <q-td :props="props" class="text-right">
                <div class="text-subtitle1 text-weight-bold text-mono text-white">
                  {{
                    formatTokenAmount(
                      props.value,
                      props.row.identitySnapshot?.token?.symbol || '',
                      props.row.identitySnapshot?.token?.decimals,
                      'none'
                    )
                  }}
                </div>
                <div class="text-caption text-grey-5 flex justify-end items-center q-gutter-x-xs">
                  <span>{{ $t('dashboard.managed.decimals') }}</span>
                  <q-badge outline color="grey-7" class="text-weight-bold text-mono font-10 text-grey-4">
                    {{
                      props.row.identitySnapshot?.token?.decimals === undefined
                        ? $t('dashboard.managed.decimalsUnknown')
                        : props.row.identitySnapshot?.token?.decimals
                    }}
                  </q-badge>
                </div>
              </q-td>
            </template>

            <template v-slot:body-cell-actions="props">
              <q-td :props="props">
                <q-btn color="primary" icon="mdi-parachute" :label="$t('airdropSelectionPage.sendAction')"
                  no-caps rounded @click.stop="selectAuthhead(props.row)" />
              </q-td>
            </template>

            <template v-slot:no-data>
              <div class="full-width row flex-center text-grey-6 q-pa-lg">
                {{ $t('airdropSelectionPage.noSearchResults') }}
              </div>
            </template>
          </q-table>
        </template>

        <template v-else>
          <div class="bg-dark q-pa-lg rounded-borders">
            <div class="flex flex-center column q-py-lg">
              <q-icon name="mdi-parachute-outline" size="64px" color="grey-6" class="q-mb-lg" />
              <div class="text-grey-5 text-h6 q-mb-sm">{{ $t('airdropSelectionPage.emptyTitle') }}</div>
              <div class="text-grey-6 text-body2 text-center" style="max-width: 28rem">
                {{ $t('airdropSelectionPage.emptyDescription') }}
              </div>
            </div>
          </div>
        </template>
      </q-card>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { QTableColumn } from 'quasar'
import { useWalletSigner } from 'src/composables/useWalletSigner'
import { useAuthguardStore } from 'src/stores/authguard'
import { getTokenType, formatTokenAmount, shortenTokenId } from 'src/core/utils'
import { ipfsToGatewayUrl } from 'src/core/ipfs'
import CopyText from 'components/CopyText.vue'
import ExplainerBanner from 'src/components/ExplainerBanner.vue'

const router = useRouter()
const { t } = useI18n()
const { wallet, walletIsReady } = useWalletSigner()

const authguardStore = useAuthguardStore()
const { loadAuthkeys, setActiveAuthhead } = authguardStore
const { authheads, authheadsLastSync, authkeysLoading, authheadsLoading } = storeToRefs(authguardStore)

const searchQuery = ref('')

/**
 * Fungible and mixed authheads both hold a spendable fungible amount, and the row must carry the
 * AuthKey the transaction spends, otherwise the picker would offer a token the issue page cannot use.
 */
const eligibleAuthheads = computed(() =>
  authheads.value.filter(
    (row) =>
      ['fungible', 'mixed'].includes(getTokenType(row)) && Boolean(row.authkey?.token?.category)
  )
)

const filteredAuthheads = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  if (!query) return eligibleAuthheads.value
  return eligibleAuthheads.value.filter((row) => {
    const symbol = row.identitySnapshot?.token?.symbol?.toLowerCase() || ''
    const category = row.token?.category?.toLowerCase() || ''
    return symbol.includes(query) || category.includes(query)
  })
})

/**
 * True while the first authhead load has not landed yet: an empty list then means "not known yet",
 * never "the user has no airdroppable tokens".
 */
const firstLoadPending = computed(
  () =>
    (authheads.value.length === 0 &&
      (Boolean(authkeysLoading.value) || Boolean(authheadsLoading.value))) ||
    (!authheadsLastSync.value &&
      (walletIsReady.value || Boolean(wallet.value?.initializing)))
)

const columns: QTableColumn[] = [
  {
    name: 'token',
    label: t('airdropSelectionPage.columnToken'),
    field: (row) => row.identitySnapshot?.token?.symbol || row.identitySnapshot?.name,
    align: 'left',
    sortable: true,
  },
  {
    name: 'fungibleReserves',
    label: t('airdropSelectionPage.columnFungibleReserves'),
    field: (row) => row.token?.amount,
    align: 'right',
    sortable: true,
  },
  {
    name: 'actions',
    label: '',
    field: 'actions',
    align: 'right',
  },
]

const rowId = (row: any) => `${row.txid}:${row.vout}`

/** The issue page reads `activeAuthhead` from the store, so selecting is just setting it. */
const selectAuthhead = (row: any) => {
  setActiveAuthhead(row)
  router.push({ name: 'airdrop-issue' })
}

const onRowClick = (_evt: Event, row: any) => {
  selectAuthhead(row)
}

watch(
  walletIsReady,
  async (isReady) => {
    if (isReady) await loadAuthkeys(wallet.value)
  },
  { immediate: true }
)
</script>

<style scoped>
.page-root {
  max-width: 100vw;
  overflow-x: hidden;
}

.content-container {
  max-width: 80rem;
  margin-left: auto;
  margin-right: auto;
  width: 100%;
  box-sizing: border-box;
}

.border-radius-8 {
  border-radius: 8px;
}

.border-radius-12 {
  border-radius: 12px;
}

.token-reserves-table {
  border-color: #2c2c2c !important;
}

.token-reserves-table :deep(.q-table__card) {
  box-shadow: none;
}

.token-reserves-table :deep(thead tr th) {
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  font-size: 10px;
  color: #888888;
  background-color: #1e1e1e;
  border-bottom: 1px solid #2c2c2c;
}

.token-reserves-table :deep(tbody tr:hover) {
  background-color: #1e1e1e !important;
}

.text-mono {
  font-family: 'Courier New', Courier, monospace;
}

.font-8 {
  font-size: 0.75em;
}

.font-10 {
  font-size: 10px;
}

.styled-capability-badge {
  border: 1px solid rgba(255, 255, 255, 0.15);
}
</style>
