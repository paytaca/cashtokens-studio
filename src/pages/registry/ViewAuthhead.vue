<template>
    <q-page class="bg-dark-page text-grey-2">
        <div class="row justify-center">
            <div class="col-xs-12 col-sm-10  q-my-lg q-pa-md">
                <q-card v-if="authheadLoading[route.query?.authhead as string] || wallet.initializing"
                    class="dark q-pa-lg rounded-borders">

                    <div class="flex justify-end q-mb-lg">
                        <q-skeleton type="rect" width="120px" height="32px" class="bg-grey-9 border-radius-8" />
                    </div>
                    <div class="row items-center no-wrap q-gutter-x-md q-mb-lg">
                        <div class="col q-gutter-x-xs flex items-center">
                            <q-skeleton type="rect" width="100px" height="22px" class="bg-grey-9 border-radius-4" />
                            <q-skeleton type="rect" width="70px" height="22px" class="bg-grey-9 border-radius-4" />
                        </div>
                        <q-skeleton type="circle" size="32px" class="bg-grey-9" />
                    </div>
                    <div class="q-mb-md">
                        <q-skeleton type="text" width="80px" class="text-caption bg-grey-9 q-mb-xs" />
                        <q-skeleton type="rect" height="40px" class="full-width border-radius-8 bg-grey-9" />
                    </div>
                    <div class="q-mb-md">
                        <q-skeleton type="text" width="140px" class="text-caption bg-grey-9 q-mb-xs" />
                        <q-skeleton type="rect" height="40px" class="full-width border-radius-8 bg-grey-9" />
                    </div>
                    <div class="q-mb-md">
                        <q-skeleton type="text" width="80px" class="text-caption bg-grey-9 q-mb-xs" />
                        <q-skeleton type="rect" width="60px" height="24px" class="bg-grey-9 border-radius-4" />
                    </div>
                    <div class="q-mb-md">
                        <q-skeleton type="text" width="120px" class="text-caption bg-grey-9 q-mb-xs" />
                        <div class="flex justify-between">
                            <q-skeleton type="rect" height="36px" class="full-width border-radius-8 bg-grey-9"
                                style="max-width: 200px" />
                            <q-skeleton type="rect" width="80px" height="36px" class="bg-grey-9 border-radius-8" />
                        </div>
                    </div>
                    <div>
                        <q-skeleton type="text" width="130px" class="text-caption bg-grey-9 q-mb-xs" />
                        <div class="flex justify-between no-wrap">
                            <q-skeleton type="rect" height="36px" class="full-width border-radius-8 bg-grey-9"
                                style="max-width: 200px" />
                            <div class="flex no-wrap q-gutter-sm">
                                <q-skeleton type="rect" width="80px" height="36px" class="bg-grey-9 border-radius-8" />
                                <q-skeleton type="rect" width="80px" height="36px" class="bg-grey-9 border-radius-8" />
                            </div>
                        </div>
                    </div>
                </q-card>
                <q-card v-else class="bg-dark q-pa-lg rounded-borders" flat>
                    <div class="text-right text-caption text-grey-6 text-uppercase">UTXO</div>
                    <div class="flex justify-end ">
                        <q-btn icon="lock" color="secondary"
                            @click="router.push({ name: 'view-authguard', params: { authkeyCategory: activeAuthhead!.authkey!.token!.category }, query: route.query })"
                            dense no-caps flat>View Authguard Vault</q-btn>
                    </div>
                    <FormField>
                        <label class="flex q-gutter-x-sm">
                            <span>Reserve UTXO</span>
                            <q-badge v-if="tokenType === 'mixed'" color="dark" text-color="orange-4"
                                class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                <q-icon name="auto_awesome" size="10px" class="q-mr-xs" />
                                Mixed Token
                            </q-badge>
                            <q-badge v-else-if="tokenType === 'nft'" color="dark" text-color="blue-6"
                                class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                <q-icon name="token" size="10px" class="q-mr-xs" />
                                NFT
                            </q-badge>
                            <q-badge v-else-if="tokenType === 'fungible'" color="dark" text-color="green-4"
                                class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                <q-icon name="money" size="10px" class="q-mr-xs" />
                                Fungible Token
                            </q-badge>
                            <q-badge v-if="activeAuthhead?.token?.nft?.capability === 'minting'" color="dark"
                                text-color="purple-4"
                                class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                <q-icon name="auto_awesome" size="10px" class="q-mr-xs" />
                                Minting
                            </q-badge>
                            <q-badge v-if="activeAuthhead?.token?.nft?.capability === 'mutable'" color="dark"
                                text-color="purple-4"
                                class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                <q-icon name="auto_awesome" size="10px" class="q-mr-xs" />
                                Mutable
                            </q-badge>
                            <q-badge v-if="activeAuthhead?.token?.nft?.capability === 'none'" color="dark"
                                text-color="purple-4"
                                class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                <q-icon name="auto_awesome" size="10px" class="q-mr-xs" />
                                Immutable
                            </q-badge>
                        </label>
                        <q-input :model-value="shortenTokenId(`${activeAuthhead?.txid}:${activeAuthhead?.vout}`)"
                            label="UTXO ID = Txid:Vout" disable outlined>
                            <template v-slot:prepend>
                                <q-btn icon="mdi-bank" flat dense></q-btn>
                            </template>
                            <template v-slot:append>
                                <CopyText
                                    :text="activeAuthhead?.token?.category || localSnapshot.token?.category || ''" />
                            </template>
                        </q-input>
                    </FormField>

                    <FormField v-if="hasNfts">
                        <label class="flex items-center q-gutter-x-sm">
                            <span>NFT Collection Type</span>
                            <q-btn @click="$q.dialog({
                                class: ['q-py-sm', 'text-body1', $q.screen.gt.xs ? 'text-justify' : 'text-left'],
                                style: 'width: 100%; max-width: min(92vw, 36rem);',
                                html: true,
                                message: `<div class='scroll' style='max-height: 70vh'>${t('info.nftCollectionTypeExplainer')}</div>`
                            })" flat no-caps dense text-color="secondary">
                                {{ t('info.whatsThis') }}
                            </q-btn>
                        </label>
                        <q-input :model-value="nftCollectionType" disable outlined>
                            <template v-slot:append>
                                <q-btn v-if="showMint" icon="mdi-pickaxe" color="primary"
                                    :disable="!contractVersionSupported" @click="mintNft" no-wrap>
                                    <span v-if="$q.screen.gt.sm" class="gt-xs q-ml-xs">Mint</span>
                                </q-btn>
                            </template>
                        </q-input>
                        <div v-if="showMint && !contractVersionSupported" class="text-caption text-warning q-mt-xs">
                            <q-icon name="warning" size="14px" class="q-mr-xs" />{{ t('cashpass.version.mintDisabled') }}
                        </div>
                    </FormField>

                    <FormField v-if="showReleaseReserves && activeAuthhead" class="rounded-borders">
                        <label class="flex items-center q-gutter-x-sm">
                            <span>Fungible Reserves</span>
                            <q-btn @click="$q.dialog({
                                class: ['q-py-sm', 'text-body1', $q.screen.gt.xs ? 'text-justify' : 'text-left'],
                                style: 'width: 100%; max-width: min(92vw, 36rem);',
                                html: true,
                                message: `<div class='scroll' style='max-height: 70vh'>${t('info.fungibleReservesExplainer')}</div>`
                            })" flat no-caps dense text-color="secondary">
                                {{ t('info.whatsThis') }}
                            </q-btn>
                        </label>
                        <q-input :model-value="fungibleReserves" disable outlined bottom-slots
                            :type="$q.screen.lt.sm ? 'textarea' : 'text'" :autogrow="$q.screen.lt.sm">
                            <template v-if="!$q.screen.lt.sm" v-slot:append>
                                <div class="flex no-wrap q-gutter-sm">
                                    <q-btn v-if="settings.cauldron.enabled" no-wrap icon="img:/images/cauldron-logo.png"
                                        :aria-label="$t('addLiquidityPage.addLiquidity')" @click="goToAddLiquidity"
                                        text-color="green">
                                        <span v-if="$q.screen.gt.sm" class="gt-xs q-ml-xs">Add Cauldron LP</span>
                                    </q-btn>
                                    <q-btn no-wrap icon="mdi-parachute" color="secondary" @click="goToAirdropIssue">
                                        <span v-if="$q.screen.gt.sm" class="gt-xs q-ml-xs">{{
                                            $t('dashboard.managed.actionAirdrop') }}</span>
                                    </q-btn>
                                    <q-btn no-wrap icon="mdi-fire" color="orange" text-color="dark"
                                        @click="() => releaseReserves('burn')">
                                        <span v-if="$q.screen.gt.sm" class="gt-xs q-ml-xs">Burn</span>
                                    </q-btn>
                                    <q-btn no-wrap icon="mdi-send-circle-outline" color="primary"
                                        @click="() => releaseReserves('issuance')">
                                        <span v-if="$q.screen.gt.sm" class="gt-xs q-ml-xs">Release</span>
                                    </q-btn>
                                </div>
                            </template>
                            <template v-slot:hint>
                                <div v-if="showDecimals" class="flex items-center q-gutter-x-md">
                                    <label>Decimals</label>
                                    <q-badge outline color="grey-7" class="text-weight-bold text-grey-4" size="lg">
                                        {{ localSnapshot.token!.decimals === undefined ? '?' :
                                            localSnapshot.token!.decimals }}
                                    </q-badge>
                                </div>
                            </template>
                        </q-input>
                        <!-- On small screens the actions leave the append slot: the reserves value
                             keeps the full row and the buttons wrap below it. -->
                        <div v-if="$q.screen.lt.sm" class="flex no-wrap justify-end q-gutter-sm q-mt-sm">
                            <q-btn v-if="settings.cauldron.enabled" no-wrap icon="mdi-pool" color="teal"
                                text-color="dark" :aria-label="$t('addLiquidityPage.addLiquidity')"
                                @click="goToAddLiquidity" />
                            <q-btn no-wrap icon="mdi-parachute" color="secondary" @click="goToAirdropIssue" />
                            <q-btn no-wrap icon="mdi-fire" color="orange" text-color="dark"
                                @click="() => releaseReserves('burn')" />
                            <q-btn no-wrap icon="mdi-send-circle-outline" color="primary"
                                @click="() => releaseReserves('issuance')" />
                        </div>

                    </FormField>
                </q-card>

                <q-card v-if="eventMetadata" flat class="bg-dark q-pa-lg rounded-borders q-mt-lg">
                    <div class="row items-start q-gutter-x-md q-mb-md">
                        <div class="col">
                            <div class="text-h6 flex items-center q-gutter-x-sm">
                                <q-icon name="confirmation_number" color="primary" />
                                <span>{{ t('cashpass.tiers.title') }}</span>
                            </div>
                            <div class="text-caption text-grey-5">{{ t('cashpass.tiers.description') }}</div>
                        </div>
                        <q-btn unelevated no-caps color="primary" text-color="dark" icon="add"
                            :label="t('cashpass.tiers.add')" :disable="!canAddTier" :loading="addingTier"
                            @click="openAddTier" />
                    </div>

                    <q-banner v-if="!contractVersionSupported"
                        class="bg-warning text-dark rounded-borders q-mb-md">
                        <q-icon name="warning" class="q-mr-sm" />
                        {{ eventMetadata.contractVersion
                            ? t('cashpass.version.unsupported', { version: eventMetadata.contractVersion })
                            : t('cashpass.version.missing') }}
                    </q-banner>

                    <div class="row q-col-gutter-md q-mb-md">
                        <div class="col-12 col-sm-4">
                            <div class="text-caption text-grey-5">{{ t('cashpass.tiers.capacity') }}</div>
                            <div class="text-body2">{{ eventMetadata.totalCapacity }}</div>
                        </div>
                        <div class="col-12 col-sm-4">
                            <div class="text-caption text-grey-5">{{ t('cashpass.tiers.buffer') }}</div>
                            <div class="text-body2">{{ eventMetadata.bufferCount }}</div>
                        </div>
                        <div class="col-12 col-sm-4">
                            <div class="text-caption text-grey-5">{{ t('cashpass.tiers.seating') }}</div>
                            <div class="text-body2">{{ seatingModeLabel }}</div>
                        </div>
                    </div>

                    <div v-if="eventTiers.length === 0" class="text-caption text-grey-5">
                        {{ t('cashpass.tiers.noTiers') }}
                    </div>
                    <div v-else class="q-gutter-y-sm">
                        <q-card v-for="tier in eventTiers" :key="tier.key" flat
                            class="bg-grey-10 q-pa-md rounded-borders">
                            <div class="row items-center q-gutter-x-sm">
                                <q-badge color="grey-8" text-color="white">{{ tier.type }}</q-badge>
                                <div class="col">
                                    <div class="text-body2">{{ tier.name }}</div>
                                    <div class="text-caption text-grey-5">{{ tier.description }}</div>
                                    <div v-if="tier.zone" class="text-caption text-grey-5">
                                        <q-icon name="place" size="14px" class="q-mr-xs" />
                                        {{ tier.zone.kind === 'gate'
                                            ? t('cashpass.zone.gate', { label: tier.zone.label })
                                            : t('cashpass.zone.section', { label: tier.zone.label }) }}
                                    </div>
                                </div>
                                <div class="text-right">
                                    <div class="text-body2">
                                        {{ tier.priceSats > 0 ? `${tier.priceSats} sats` : t('cashpass.tiers.free') }}
                                    </div>
                                    <div class="text-caption text-grey-5">
                                        {{ t('cashpass.tiers.maxTickets', { count: tier.maxQuantity }) }}
                                    </div>
                                </div>
                            </div>
                        </q-card>
                    </div>

                    <div v-if="eventMetadata.bufferCount < 1" class="text-caption text-grey-5 q-mt-md">
                        {{ t('cashpass.tiers.noCapacity') }}
                    </div>
                </q-card>
            </div>
        </div>
    </q-page>
</template>

<script setup lang="ts">
import { ref, computed, watch, triggerRef, inject, defineComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, onBeforeRouteLeave, useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useAuthguardStore } from 'src/stores/authguard'
import { useLiveTxStore } from 'src/stores/live-tx'
import { useAppStore } from 'src/stores/app'
import type { IdentitySnapshot, ParsableNftCollection } from 'src/core/bcmr/bcmr-v2.schema'
import type { DecoratedUtxo, UtxoWithPath } from 'src/core/types'
import { shortenTokenId, getTokenType, formatTokenAmount } from 'src/core/utils'
import { ipfsToGatewayUrl } from 'src/core/ipfs'
import FormField from 'components/FormField.vue'
import CopyText from 'src/components/CopyText.vue'
import TransactionStatusDialog from 'src/components/dialogs/TransactionStatusDialog.vue'
import { useQuasar } from 'quasar'
import { decodeCashAddress, hexToBin, vmNumberToBigInt } from 'bitauth-libauth-v3'
import FungibleTransferDialog from 'src/components/dialogs/FungibleTransferDialog.vue'
import AddTierDialog from 'src/components/dialogs/AddTierDialog.vue'
import { transferFungibleReserves, publishRegistry, createTierMinter } from 'src/core/transaction'
import { Network } from 'cashscript'
import { db, type IdentitySnapshotRecord, type RegistryRecord } from 'src/core/client-db'
import { TASK_BROADCASTING, TASK_INPUTS_CHECK, TASK_PREPARE_TX, TASK_REFRESH_UTXOS, TASK_WAIT_FOR_SIG, TASK_WAITING_PROPAGATION, txTaskList, updateTxTaskLabel } from 'src/utils'
import { isAirdropBeaconConfigured } from 'src/core/airdrop'
import { settings } from 'src/settings'
import { useCancelableLoadingDialog } from 'src/composables/useCancelableLoadingDialog'
import { useRegistryPublishAuthorization } from 'src/composables/useRegistryPublishAuthorization'
import { broadcastTransaction } from 'src/services/transaction'
import { getRegistryWorker } from 'src/workers'
import { getErrorMessage } from 'src/core/utils'
import { createAuthguardContract } from 'src/core/authguard'
import { createTicketMinterContract } from 'src/core/protocols/cashpass/contracts'
import {
    SeatingMode,
    encodeTierMinterCommitment,
    getTicketFields,
    isSupportedContractVersion,
    nextTierType,
    readEventMetadata,
    tierKey,
    type EventMetadata,
    type TicketTier,
} from 'src/core/protocols/cashpass'

const props = defineProps<{
    authkey: string,
    authhead: string,
    authbase: string,
    registryIdentity?: string
}>()

const $q = useQuasar()
const { t } = useI18n()
const router = useRouter()
const route = useRoute()
const authguardStore = useAuthguardStore()
const liveTxStore = useLiveTxStore()
const { loadAuthkeys, updateActiveAuthhead, authheadLoading } = authguardStore
const { startLoader, updateStep, stopLoader, getSignal } = useCancelableLoadingDialog()
const { ensureAuthorized } = useRegistryPublishAuthorization()
const appStore = useAppStore()
const { activeAuthhead } = storeToRefs(authguardStore)
const { wallet, signTransaction } = inject('walletSigner') as any

/** Build-time static: the airdrop actions are parked while no beacon category is configured. */
const airdropBeaconConfigured = isAirdropBeaconConfigured()


const category = computed(() => activeAuthhead.value?.token?.category || '')
const fungibleReserves = computed(() => {
    return formatTokenAmount(
        activeAuthhead.value?.token?.amount ?? 0,
        localSnapshot.value?.token!.symbol || '?',
        localSnapshot.value?.token!.decimals,
        'none'
    )
})

function cloneSnapshot(source?: IdentitySnapshot): IdentitySnapshot {
    if (source) {
        return JSON.parse(JSON.stringify(source))
    }

    const identitySnapshot: IdentitySnapshot = {
        name: '',
        description: '',
        token: {
            category: '',
            symbol: '',
            decimals: 0,
        },
        uris: {
            icon: '',
        },
    }

    if (activeAuthhead.value?.token?.nft) {
        identitySnapshot.token!.nfts = {
            description: '',
            parse: {
                types: {}
            }
        }
    }

    return identitySnapshot
}

const localSnapshot = ref<IdentitySnapshot>(cloneSnapshot(activeAuthhead.value?.identitySnapshot))

const tokenType = computed(() => {
    if (!activeAuthhead.value) return 'Unknown'
    return getTokenType(activeAuthhead.value)
})


const hasNfts = computed(() => !!localSnapshot.value?.token?.nfts || activeAuthhead.value?.token?.nft?.capability === 'minting')

const nftCollectionType = computed(() => {
    const bytecode = (localSnapshot.value?.token?.nfts?.parse as ParsableNftCollection)?.bytecode
    return bytecode && bytecode.length > 2 ? 'Parsable Collection' : 'Sequential Collection'
})


const showDecimals = computed(() => {
    if (!activeAuthhead.value) return false
    const type = getTokenType(activeAuthhead.value)
    return type === 'fungible' || type === 'mixed'
})

const showMint = computed(() => activeAuthhead.value?.token?.nft?.capability === 'minting')

const showReleaseReserves = computed(() => {
    const amount = activeAuthhead.value?.token?.amount
    return amount != null && BigInt(amount) > 0n
})

// --- CashPass ticket tiers -------------------------------------------------

const TASK_CREATE_TIER = 'create-tier'
const TASK_VERIFY_AUTHHEAD = 'verify-authhead'
const TASK_UPLOAD_REGISTRY = 'upload-registry'
const TASK_PUBLISH_REGISTRY = 'publish-registry'

const addTierTaskList = [
    { id: TASK_CREATE_TIER, label: t('cashpass.tiers.taskCreate') },
    { id: TASK_VERIFY_AUTHHEAD, label: t('info.verifyingAuthhead') },
    { id: TASK_UPLOAD_REGISTRY, label: t('info.uploadingRegistryToIpfs') },
    { id: TASK_PUBLISH_REGISTRY, label: t('cashpass.tiers.taskPublish') },
]

const eventMetadata = ref<EventMetadata>()
const addingTier = ref(false)

/** Tiers published on the identity snapshot, enriched with the registry extension maps. */
const eventTiers = computed(() => {
    const types = (localSnapshot.value.token?.nfts?.parse as ParsableNftCollection | undefined)?.types ?? {}
    return Object.entries(types)
        .map(([key, nftType]) => ({
            key,
            type: Number(vmNumberToBigInt(hexToBin(key))),
            name: nftType.name ?? '',
            description: nftType.description ?? '',
            priceSats: eventMetadata.value?.priceSats[key] ?? 0,
            maxQuantity: eventMetadata.value?.maxQuantity[key] ?? 0,
            zone: eventMetadata.value?.zone[key],
        }))
        .sort((a, b) => a.type - b.type)
})

const nextTier = computed(() =>
    nextTierType(eventTiers.value.map((tier) => ({ type: tier.type } as TicketTier)))
)

/**
 * CashPass tickets mint only when the event records a contract version this build supports.
 * Generic collections carry no CashPass metadata, so they are never gated.
 */
const contractVersionSupported = computed(
    () => !eventMetadata.value || isSupportedContractVersion(eventMetadata.value.contractVersion)
)

const canAddTier = computed(() =>
    Boolean(activeAuthhead.value?.authkey) &&
    Boolean(eventMetadata.value) &&
    contractVersionSupported.value &&
    (eventMetadata.value?.bufferCount ?? 0) > 0 &&
    nextTier.value !== undefined &&
    !addingTier.value
)

const seatingModeLabel = computed(() =>
    eventMetadata.value?.seatingMode === SeatingMode.Assigned
        ? t('cashpass.createEvent.config.seatingAssigned')
        : t('cashpass.createEvent.config.seatingOpen')
)

/**
 * Loads the CashPass extension from the registry record that matches the selected authhead.
 * Only tier events carry `cashtokensStudio` metadata, so its presence gates the tiers card.
 */
const loadCashpassMetadata = async () => {
    const authhead = activeAuthhead.value
    const authbase = authhead?.token?.category
    if (!authhead || !authbase) {
        eventMetadata.value = undefined
        return
    }

    const identifier = authhead.identitySnapshotIdentifier
    const byHash = identifier?.contentHash
        ? await db.registry.where('contentHash').equals(identifier.contentHash).first()
        : undefined
    const record = byHash ?? await db.registry.where('authbase').equals(authbase).first()
    eventMetadata.value = readEventMetadata(record?.registry.extensions?.cashtokensStudio)
}

const openAddTier = () => {
    const metadata = eventMetadata.value
    if (!metadata || !canAddTier.value) return

    $q.dialog({
        component: AddTierDialog,
        componentProps: {
            availableBuffer: metadata.bufferCount,
            nextType: nextTier.value,
        },
    }).onOk((input: { name: string, description: string, priceSats: number, maxQuantity: number }) => {
        void addTier(input)
    })
}

/**
 * Adds a tier in two on-chain steps: first a new tier minter is created from the authhead's
 * minting NFT, then the registry is bumped and republished with the new tier metadata.
 */
const addTier = async (input: {
    name: string
    description: string
    priceSats: number
    maxQuantity: number
}) => {
    const authhead = activeAuthhead.value as UtxoWithAuthKey | undefined
    const authkey = authhead?.authkey
    const metadata = eventMetadata.value
    const tier = nextTier.value

    if (!authhead || !authkey?.token?.category) {
        $q.notify({ type: 'negative', message: t('cashpass.tiers.missingAuthkey') })
        return
    }
    if (!metadata) {
        $q.notify({ type: 'negative', message: t('cashpass.tiers.missingRegistry') })
        return
    }
    if (tier === undefined) {
        $q.notify({ type: 'negative', message: t('cashpass.tiers.noCapacity') })
        return
    }
    if (input.maxQuantity < 1 || input.maxQuantity > metadata.bufferCount) {
        $q.notify({
            type: 'negative',
            message: t('cashpass.tiers.maxQuantityRule', { available: metadata.bufferCount }),
        })
        return
    }

    addingTier.value = true
    startLoader(addTierTaskList, () => {
        $q.notify({ type: 'warning', message: t('cashpass.tiers.cancelled') })
    })

    try {
        const network = import.meta.env.VITE_BCH_NETWORK as Network
        const authkeyCategory = authkey.token.category
        const authguard = createAuthguardContract({ authkeyTokenId: authkeyCategory, network })
        const minter = createTicketMinterContract({
            ticketCategory: category.value,
            authkeyCategory,
            authguardLockingBytecode: authguard.bytecode,
            network,
        })

        const key = tierKey(tier)
        const commitment = encodeTierMinterCommitment({ tier, remaining: input.maxQuantity })

        updateStep(TASK_CREATE_TIER, 'running')
        await wallet.value.sync()
        triggerRef(wallet)

        const addTierRequest = createTierMinter({
            authhead,
            tierMinterAddress: minter.tokenAddress,
            tierCommitment: commitment,
            funderUtxos: (wallet.value.utxos || []) as UtxoWithPath[],
            changeRecipientAddress: wallet.value.getDepositAddress(0),
            network,
            userPrompt: t('cashpass.tiers.addPrompt'),
        })

        const addTierResponse = await signTransaction(addTierRequest, { signal: getSignal() })
        const [addTierError, addTierTxid] = await broadcastTransaction({
            transactionHex: addTierResponse.signedTransaction,
            network: import.meta.env.VITE_BCH_NETWORK,
            onProgress: (progress: string) => {
                const newLabel = updateTxTaskLabel({
                    txTaskList: addTierTaskList,
                    taskId: TASK_CREATE_TIER,
                    newTaskLabel: progress,
                })
                updateStep(TASK_CREATE_TIER, 'running', newLabel)
            },
        })
        if (addTierError) {
            updateStep(TASK_CREATE_TIER, 'failed')
            throw addTierError
        }

        await liveTxStore.waitForTransactionWithFallback(addTierTxid)
        await updateActiveAuthhead({ authheadTxid: addTierTxid, bumpedRegistry: false })
        await loadAuthkeys(wallet.value, true)
        triggerRef(wallet)
        updateStep(TASK_CREATE_TIER, 'done')

        const refreshed = activeAuthhead.value
        const identifier = refreshed?.identitySnapshotIdentifier
        if (!refreshed || !identifier) throw new Error(t('cashpass.tiers.missingRegistry'))

        // The refreshed authhead must still be the one the authchain tracks for this registry.
        updateStep(TASK_VERIFY_AUTHHEAD, 'running')
        const authorized = await ensureAuthorized({
            authheadTxid: refreshed.txid,
            registryIdentity: identifier.identity.authbase,
        })
        updateStep(TASK_VERIFY_AUTHHEAD, authorized ? 'done' : 'failed')
        if (!authorized) {
            stopLoader(0)
            return
        }

        updateStep(TASK_UPLOAD_REGISTRY, 'running')

        const snapshot = JSON.parse(
            JSON.stringify(refreshed.identitySnapshot ?? localSnapshot.value)
        ) as IdentitySnapshot
        const parse = snapshot.token!.nfts!.parse as ParsableNftCollection
        parse.types = {
            ...(parse.types ?? {}),
            [key]: {
                name: input.name,
                description: input.description,
                fields: getTicketFields(),
            },
        }

        const snapshotRecord = await db.identitySnapshot
            .where('[contentHash+authbase+timestamp]')
            .equals([identifier.contentHash, identifier.identity.authbase, identifier.timestamp])
            .first()
        if (!snapshotRecord) throw new Error(t('cashpass.tiers.missingRegistry'))

        await db.identitySnapshot
            .where('id')
            .equals(snapshotRecord.id)
            .modify({
                identitySnapshot: JSON.parse(JSON.stringify(snapshot)),
                status: 'modified',
            })

        const registryRecord = await db.registry
            .where('contentHash')
            .equals(identifier.contentHash)
            .first()
        if (!registryRecord?.id) throw new Error(t('cashpass.tiers.missingRegistry'))

        const compactRegistry = JSON.parse(JSON.stringify(registryRecord.registry)) as RegistryRecord['registry']
        const studio = compactRegistry.extensions?.cashtokensStudio as Record<string, unknown> | undefined
        if (!studio) throw new Error(t('cashpass.tiers.missingRegistry'))

        studio.maxQuantity = {
            ...((studio.maxQuantity as Record<string, string>) ?? {}),
            [key]: String(input.maxQuantity),
        }
        studio.priceSats = {
            ...((studio.priceSats as Record<string, string>) ?? {}),
            [key]: String(input.priceSats),
        }
        studio.bufferCount = String(
            Math.max(0, (Number(studio.bufferCount) || 0) - input.maxQuantity)
        )

        await db.registry.update(registryRecord.id, {
            registry: compactRegistry,
            status: 'modified',
        })

        const bumpArtifact = await getRegistryWorker().bumpRegistry({
            originalContentHash: identifier.contentHash,
            bumpType: 'patch',
            targetIdentity: {
                authbase: identifier.identity.authbase,
                timestamp: identifier.timestamp,
            },
        })
        if (!bumpArtifact) throw new Error(t('cashpass.tiers.missingRegistry'))

        updateStep(TASK_UPLOAD_REGISTRY, 'done')
        updateStep(TASK_PUBLISH_REGISTRY, 'running')

        await wallet.value.sync()
        triggerRef(wallet)

        const publishRequest = publishRegistry({
            authhead: refreshed as UtxoWithAuthKey,
            funderUtxos: (wallet.value.utxos || []) as UtxoWithPath[],
            network,
            registryPublicationData: {
                contentHash: bumpArtifact.contentHash,
                uris: bumpArtifact.uris,
            },
        })

        const publishResponse = await signTransaction(publishRequest, { signal: getSignal() })
        const [publishError, publishTxid] = await broadcastTransaction({
            transactionHex: publishResponse.signedTransaction,
            network: import.meta.env.VITE_BCH_NETWORK,
            onProgress: (progress: string) => {
                const newLabel = updateTxTaskLabel({
                    txTaskList: addTierTaskList,
                    taskId: TASK_PUBLISH_REGISTRY,
                    newTaskLabel: progress,
                })
                updateStep(TASK_PUBLISH_REGISTRY, 'running', newLabel)
            },
        })
        if (publishError) {
            updateStep(TASK_PUBLISH_REGISTRY, 'failed')
            throw publishError
        }

        await getRegistryWorker().commitBumpRegistry(identifier.contentHash, `${publishTxid}:0`)
        await liveTxStore.waitForTransactionWithFallback(publishTxid)
        await updateActiveAuthhead()
        await loadAuthkeys(wallet.value, true)
        triggerRef(wallet)

        if (bumpArtifact.contentHash !== route.query.contentHash) {
            router.replace({ query: { ...route.query, contentHash: bumpArtifact.contentHash } })
        }

        updateStep(TASK_PUBLISH_REGISTRY, 'done')

        localSnapshot.value = JSON.parse(JSON.stringify(snapshot))
        originalSnapshotJson.value = JSON.stringify(localSnapshot.value)
        await loadCashpassMetadata()

        await db.saveActivity({
            event: t('cashpass.tiers.activityEvent', { name: input.name }),
            txid: publishTxid,
            status: 'success',
        })

        stopLoader(1000)
        $q.notify({ type: 'positive', message: t('cashpass.tiers.addSuccess', { name: input.name }) })
    } catch (error) {
        stopLoader(3000)
        if ((error as Error)?.name === 'AbortError') return
        $q.notify({ type: 'negative', message: getErrorMessage(error) })
    } finally {
        addingTier.value = false
    }
}

const originalSnapshotJson = ref('')

const snapshotModified = ref(false)

watch(localSnapshot, () => {
    const current = JSON.stringify(localSnapshot.value)
    snapshotModified.value = current !== originalSnapshotJson.value
}, { deep: true })

const mintNft = () => {
    if (activeAuthhead.value) {
        appStore.setActiveMinter(activeAuthhead.value as DecoratedUtxo)
    }
    router.push({
        name: 'authhead-mint-nft',
        params: { category: category.value },
        query: route.query
    })
}

const goToAirdropIssue = () => {
    router.push({ name: 'airdrop-issue', query: route.query })
}

/**
 * Liquidity is created from the selected authhead's fungible reserves, so the page reads
 * `activeAuthhead` from the store rather than any route parameter.
 */
const goToAddLiquidity = () => {
    const tokenCategory = activeAuthhead.value?.token?.category
    if (!tokenCategory) return

    router.push({
        name: 'cauldron-add-liquidity',
        params: { category: tokenCategory },
    })
}

const releaseReserves = (action: 'issuance' | 'burn') => {
    if (!wallet.value?.utxos || wallet.value.utxos.length === 0) {
        return $q.notify({
            type: 'Error',
            message: 'Insufficient BCH balance'
        })
    }

    const componentProps: Record<string, any> = {
        transferType: action,
        tokenCategory: activeAuthhead.value!.token!.category,
        balance: BigInt(activeAuthhead.value!.token!.amount),
        decimals: activeAuthhead.value!.identitySnapshot?.token?.decimals ?? 0,
        identitySnapshot: activeAuthhead.value!.identitySnapshot,
    }
    if (action === 'issuance') {
        componentProps.selfAddress = wallet.value.getTokenDepositAddress(0)
    } else if (action === 'burn') {
        componentProps.burnAddress = import.meta.env.VITE_BURN_ADDRESS
    }

    $q.dialog({
        component: FungibleTransferDialog,
        componentProps,
        focus: 'none'
    }).onOk(async (userInputs: { tokenAmount: bigint, recipient: string }) => {

        startLoader(txTaskList, () => {
            $q.notify({ type: 'warning', message: 'Cancelled by user' })
        })

        updateStep(TASK_INPUTS_CHECK, 'done')
        updateStep(TASK_PREPARE_TX, 'running')
        // const loadingGroup = $q.loading.show({
        //     group: 'issue-fungible-reserves-loading-group',
        //     message: 'Preparing. Checking wallet for inputs...'
        // })

        const issuerTokenUtxo = activeAuthhead.value as DecoratedUtxo
        try {
            let recipientAddress = userInputs.recipient
            if (action === 'burn') {
                recipientAddress = componentProps.burnAddress
            }
            const signRequest = transferFungibleReserves({
                issuerTokenUtxo,
                authkeyUtxo: issuerTokenUtxo.authkey as DecoratedUtxo,
                recipientAddress: recipientAddress,
                transferTokenAmount: userInputs.tokenAmount,
                network: import.meta.env.VITE_BCH_NETWORK as Network,
                funderUtxos: (wallet.value.utxos || []) as UtxoWithPath[],
                transferType: action,
                feeRateSatsPerKb: BigInt(import.meta.env.VITE_TX_FEE_RATE_SATS_PER_KB)
            })
            updateStep(TASK_PREPARE_TX, 'done')
            updateStep(TASK_WAIT_FOR_SIG, 'running')
            const response = await signTransaction(signRequest, { signal: getSignal() });

            updateStep(TASK_WAIT_FOR_SIG, 'done')

            updateStep(TASK_BROADCASTING, 'running')


            const [broadcastError, txid] = await broadcastTransaction({
                transactionHex: response.signedTransaction,
                network: import.meta.env.VITE_BCH_NETWORK,
                onProgress: (progress: string) => {
                    const newLabel = updateTxTaskLabel({ txTaskList: txTaskList, taskId: TASK_BROADCASTING, newTaskLabel: progress })
                    updateStep(TASK_BROADCASTING, 'running', newLabel)
                }
            })

            if (broadcastError) {
                updateStep(TASK_BROADCASTING, 'failed')
                throw broadcastError
            }


            updateStep(TASK_BROADCASTING, 'done')
            updateStep(TASK_WAITING_PROPAGATION, 'running')

            await liveTxStore.waitForTransactionWithFallback(txid)

            updateStep(TASK_WAITING_PROPAGATION, 'done')
            updateStep(TASK_REFRESH_UTXOS, 'running')


            await db.saveActivity({
                event: `Released ${activeAuthhead.value!.identitySnapshot?.token!.symbol || activeAuthhead.value?.token?.category} Tokens from reserves`,
                txid,
                status: 'success'
            })

            await updateActiveAuthhead({ authheadTxid: txid, bumpedRegistry: false })

            loadAuthkeys(wallet.value, true).then(() => {
                triggerRef(wallet)
            })

            updateStep(TASK_REFRESH_UTXOS, 'done')

            stopLoader(1000)

            $q.dialog({
                component: TransactionStatusDialog,
                componentProps: {
                    statusType: 'success',
                    statusText: `Released ${activeAuthhead.value!.identitySnapshot?.token!.symbol || activeAuthhead.value?.token?.category} Tokens from reserves`,
                    txid
                }
            }).onOk(() => {
                // router.push('/dashboard#collected')
            })

        } catch (error: any) {
            stopLoader(3000)
            if (error?.name === 'AbortError') return
            $q.notify({
                type: 'Error',
                message: error.message
            })
        }
    })
}

watch(() => activeAuthhead.value, (v) => {
    if (v) {
        localSnapshot.value = cloneSnapshot(v.identitySnapshot)
        originalSnapshotJson.value = JSON.stringify(localSnapshot.value)
    }
    void loadCashpassMetadata()
}, { immediate: true })
</script>

<style scoped lang="scss">
.border-radius-8 {
    border-radius: 8px;
}

.text-mono {
    font-family: 'Courier New', Courier, monospace;
}

.styled-capability-badge {
    border: 1px solid rgba(255, 255, 255, 0.15);
}
</style>
