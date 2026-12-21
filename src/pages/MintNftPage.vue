<template>
    <q-page class="bg-dark-page text-grey-2">
        <div class="row justify-center q-pa-md">
            <div class="col-xs-12 col-sm-8">
                <q-btn flat icon="arrow_back" label="Back" color="grey-4" @click="router.back()" class="q-mb-md" />

                <q-card v-if="minter" flat class="bg-dark q-pa-lg rounded-borders">
                    <q-card-title class="text-h5 text-weight-bold text-grey-6 flex items-center q-gutter-x-sm q-mb-lg">
                        <span>Mint NFT</span>
                        <q-icon name="mdi-pickaxe" size="lg" />

                    </q-card-title>
                    <div class="row items-center no-wrap q-gutter-x-md q-mb-lg">
                        <q-avatar size="80px" class="bg-grey-9 border-radius-8 shadow-1">
                            <q-img v-if="minter.identitySnapshot?.uris?.icon"
                                :src="ipfsToGatewayUrl(minter.identitySnapshot?.uris?.icon)!" fit="cover" />
                            <q-icon v-else name="token" color="primary" size="32px" />
                        </q-avatar>
                        <div class="col">
                            <div class="flex items-center q-gutter-x-xs q-mb-xs">
                                <span class="text-h6 text-weight-medium text-grey-2">{{
                                    minter.identitySnapshot?.token?.symbol || '?' }}</span>
                            </div>
                            <div class="flex items-center q-gutter-x-xs">
                                <q-badge v-if="minter.token?.nft?.capability === 'minting'" color="dark"
                                    text-color="purple-4"
                                    class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                    <q-icon name="auto_awesome" size="10px" class="q-mr-xs" />
                                    Minting
                                </q-badge>
                                <q-badge v-else-if="minter.token?.nft?.capability === 'mutable'" color="dark"
                                    text-color="teal-4"
                                    class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                    <q-icon name="edit" size="10px" class="q-mr-xs" />
                                    Mutable
                                </q-badge>
                                <q-badge v-else color="dark" text-color="grey-4"
                                    class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                    <q-icon name="mdi-safe-square-outline" size="10px" class="q-mr-xs" />
                                    Immutable
                                </q-badge>
                                <q-badge v-if="isSequentialNftCollection" color="dark" text-color="orange-4"
                                    class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                    <q-icon name="mdi-counter" size="10px" class="q-mr-xs" />
                                    Sequential
                                </q-badge>
                                <q-badge v-else color="dark" text-color="blue-6"
                                    class="text-uppercase text-caption font-8 q-px-xs border-radius-4 styled-capability-badge">
                                    <q-icon name="mdi-hexadecimal" size="10px" class="q-mr-xs" />
                                    Parsable
                                </q-badge>
                            </div>
                        </div>
                    </div>
                    <FormField>
                        <label>Category</label>
                        <div class="text-body2 text-mono text-white bg-grey-9 q-pa-sm border-radius-8 word-break-all">
                            {{ minter.token!.category }}
                            <CopyText :text="minter.token!.category" />
                        </div>
                    </FormField>
                    <FormField v-if="isSequentialNftCollection && lastMintedCommitment !== undefined">
                        <label>Last Minted Sequence #</label>
                        <div class="row items-center bg-dark rounded-borders q-px-md q-py-xs font-mono"
                            style="min-height: 40px;">
                            <q-chip color="accent" text-color="white" class="text-weight-bold">
                                {{ formatCommitmentValue(lastMintedCommitment) }}
                            </q-chip>

                            <div class="row items-center text-caption text-grey-5 q-ml-sm">
                                <span class="icon-badge-hex">
                                    &lt;0x{{ lastMintedCommitment }}&gt;
                                </span>
                                <q-tooltip class="bg-grey-9 text-white">Raw on-chain state value</q-tooltip>
                            </div>
                        </div>

                    </FormField>

                    <q-form>
                        <template v-if="isParsableNftCollection">
                            <q-banner v-if="!contractVersionSupported"
                                class="bg-warning text-dark rounded-borders q-mb-md">
                                <q-icon name="warning" class="q-mr-sm" />
                                {{ eventMetadata?.contractVersion
                                    ? t('cashpass.version.unsupported', { version: eventMetadata.contractVersion })
                                    : t('cashpass.version.missing') }}
                            </q-banner>
                            <FormField>
                                <label>{{ t('mint.tier') }}</label>
                                <q-select v-model="selectedTierKey" :options="tierOptions" outlined dark
                                    emit-value map-options :label="t('mint.tier')">
                                    <template v-slot:option="scope">
                                        <q-item v-bind="scope.itemProps">
                                            <q-item-section>
                                                <q-item-label>{{ scope.opt.label }}</q-item-label>
                                                <q-item-label v-if="scope.opt.description" caption class="text-grey-6">
                                                    {{ scope.opt.description }}
                                                </q-item-label>
                                            </q-item-section>
                                            <q-item-section side>
                                                <span class="text-caption text-mono text-grey-5">0x{{ scope.opt.value }}</span>
                                            </q-item-section>
                                        </q-item>
                                    </template>
                                </q-select>
                            </FormField>

                            <FormField v-if="usesTierMinters">
                                <label>{{ t('mint.price') }}</label>
                                <div class="row items-center q-gutter-sm">
                                    <q-chip dense :color="isPaidTier ? 'primary' : 'grey-8'"
                                        :text-color="isPaidTier ? 'dark' : 'white'">
                                        {{ isPaidTier ? t('mint.priceValue', { price: selectedPriceSats }) : t('mint.free') }}
                                    </q-chip>
                                    <q-chip v-if="tierRemaining !== undefined" dense color="grey-8" text-color="white">
                                        {{ t('mint.remainingValue', { remaining: tierRemaining }) }}
                                    </q-chip>
                                    <q-spinner v-else-if="tierMinterLoading" size="16px" color="primary" />
                                </div>
                                <div v-if="!eventMetadata" class="text-caption text-negative q-mt-xs flex items-center q-gutter-x-xs">
                                    <q-icon name="warning" size="14px" />
                                    <span>{{ t('mint.metadataMissing') }}</span>
                                </div>
                                <div v-else-if="tierRemaining === 0" class="text-caption text-negative q-mt-xs flex items-center q-gutter-x-xs">
                                    <q-icon name="warning" size="14px" />
                                    <span>{{ t('mint.soldOut') }}</span>
                                </div>
                                <div v-else-if="isPaidTier" class="text-caption text-grey-6 q-mt-xs flex items-center q-gutter-x-xs">
                                    <q-icon name="info" size="14px" color="info" />
                                    <span>{{ t('mint.sellerHint') }}</span>
                                </div>
                            </FormField>

                            <div v-if="tierOptions.length === 0"
                                class="text-caption text-negative q-mb-md flex items-center q-gutter-x-xs">
                                <q-icon name="warning" size="14px" />
                                <span>{{ t('mint.noTiers') }}</span>
                            </div>

                            <FormField>
                                <label>{{ t('mint.eventTime') }}</label>
                                <q-input v-if="eventTime !== undefined" :model-value="eventTimeLabel" outlined dark
                                    disable>
                                    <template v-slot:append>
                                        <q-icon name="event" color="grey-6" />
                                    </template>
                                </q-input>
                                <div v-else class="text-caption text-negative flex items-center q-gutter-x-xs">
                                    <q-icon name="warning" size="14px" />
                                    <span>{{ t('mint.eventTimeMissing') }}</span>
                                </div>
                            </FormField>

                            <FormField>
                                <label>{{ t('mint.numberOfNfts') }}</label>
                                <q-input v-model.number="mintQuantity" type="number" :min="1"
                                    :max="usesTierMinters ? tierRemaining ?? undefined : undefined" outlined dark />
                                <div v-if="usesTierMinters && tierRemaining !== undefined && mintQuantity > tierRemaining"
                                    class="text-caption text-negative q-mt-xs flex items-center q-gutter-x-xs">
                                    <q-icon name="warning" size="14px" />
                                    <span>{{ t('mint.quantityExceeds', { remaining: tierRemaining }) }}</span>
                                </div>
                            </FormField>

                            <FormField v-if="venueSeats.length > 0">
                                <label>{{ t('mint.seat') }}</label>
                                <q-select v-model="selectedSeatId" :options="seatOptions" outlined dark clearable
                                    emit-value map-options :placeholder="t('mint.generalAdmission')"
                                    @update:model-value="value => selectedSeatId = String(value ?? '')" />
                                <div class="text-caption text-grey-6 q-mt-xs flex items-center q-gutter-x-xs">
                                    <q-icon name="info" size="14px" color="info" />
                                    <span>{{ t('mint.seatHint') }}</span>
                                </div>
                                <div v-if="seatRangeInvalid" class="text-caption text-negative q-mt-xs flex items-center q-gutter-x-xs">
                                    <q-icon name="warning" size="14px" />
                                    <span>{{ t('mint.notEnoughSeats', { quantity: mintQuantity }) }}</span>
                                </div>
                            </FormField>

                            <div v-if="venueImageUrl && venueSeats.length > 0" class="q-mt-md">
                                <div class="text-caption text-grey-5 q-mb-xs">{{ t('mint.venueMap') }}</div>
                                <VenueMapEditor :image-src="venueImageUrl" :seats="venueSeats" selectable
                                    :selected-seat-id="selectedSeatId" @select="onSelectSeat" />
                            </div>
                        </template>

                        <template v-else>
                            <FormField>
                                <label>Mint Option</label>
                                <q-select v-model="mintStrategy" :options="strategyOptions" outlined dark label="I want to"
                                    stack-label emit-value map-options />
                            </FormField>
                            <FormField>
                                <label>Number of NFTs to mint</label>
                                <q-input v-model.number="mintQuantity" type="number" :min="1" outlined dark />
                            </FormField>
                            <FormField v-if="mintStrategy === MINT_NEXT_SEQUENCE">
                                <label>Sequence #</label>
                                <q-input v-if="mintQuantity === 1" :model-value="`#${mintRange.start}`" outlined dark
                                    disable>
                                    <template v-slot:hint>
                                        <span class="text-grey-6">
                                            {{ $t('label.sequenceNoHint') }}
                                        </span>
                                    </template>
                                </q-input>
                                <q-input v-if="mintQuantity > 1" :model-value="`#${mintRange.start} - #${mintRange.end}`"
                                    outlined disable>
                                    <template v-slot:hint>
                                        <span class="text-grey-6">
                                            {{ $t('label.sequenceNoHint') }}
                                        </span>
                                    </template>
                                </q-input>

                                <div class="text-caption text-grey-5 q-mt-xs flex items-center q-gutter-x-xs">
                                    <q-icon name="info" size="14px" color="info" />
                                    <span>
                                        {{ t('mint.nextSequenceHint', { start: mintRange.start, end: mintRange.end }) }}
                                    </span>
                                </div>
                            </FormField>

                            <template v-else-if="mintStrategy === MINT_A_SEQUENCE_NUMBER">
                                <FormField>
                                    <label>Sequence #</label>
                                    <q-input v-model.number="customSequence" type="number"
                                        placeholder="Enter sequence number" outlined dark>
                                        <template v-slot:hint>
                                            <q-icon name="warning" color="warning" class="q-mr-xs" size="14px" />
                                            <span class="text-grey-6">{{ t('mint.uniquenessWarning') }}</span>
                                        </template>
                                    </q-input>
                                    <div v-if="customSequence !== undefined && customSequence !== null"
                                        class="text-caption text-grey-5 q-mt-xs flex items-center q-gutter-x-xs">
                                        <q-icon name="info" size="14px" color="info" />
                                        <span>
                                            {{ t('mint.particularSequenceHint', {
                                                quantity: mintQuantity, seq: customSequence
                                            }) }}
                                        </span>
                                    </div>
                                </FormField>

                            </template>

                            <template v-else-if="mintStrategy === MINT_ANOTHER_MINTER">
                                <div class="text-caption text-grey-6 q-mb-sm flex items-center q-gutter-x-xs">
                                    <q-icon name="warning" color="warning" size="14px" />
                                    <span>{{ t('mint.mintingCapabilityHint') }}</span>
                                </div>
                            </template>

                            <FormField>
                                <label>Capability</label>
                                <q-input :model-value="resolvedCapability" outlined dark disable>
                                    <template v-slot:append>
                                        <q-icon name="edit_off" color="grey-6" />
                                    </template>
                                </q-input>
                            </FormField>
                        </template>

                        <FormField>
                            <label>{{ isPaidTier ? t('mint.sellerRecipient') : t('mint.recipient') }}</label>
                            <q-input v-model="recipient" outlined dark :placeholder="t('mint.enterTokenAddress')"
                                :disable="isPaidTier" clearable>
                                <template v-slot:append>
                                    <q-btn v-if="!isPaidTier && !recipient" dense flat :label="t('mint.self')"
                                        color="warning" @click="setSelfRecipient" />
                                </template>
                            </q-input>
                            <div v-if="isPaidTier && !sellerAddress"
                                class="text-caption text-negative q-mt-xs flex items-center q-gutter-x-xs">
                                <q-icon name="warning" size="14px" />
                                <span>{{ t('mint.sellerMissing') }}</span>
                            </div>
                        </FormField>
                        <div class="flex justify-end q-gutter-x-sm q-mt-lg">
                            <q-btn :label="t('mint.cancel')" flat text-color="primary" @click="router.back()" />
                            <q-btn color="primary" :label="t('mint.mint')" icon="mdi-pickaxe" :loading="minting"
                                :disable="!canMint" @click="mint" />
                        </div>
                    </q-form>

                </q-card>
                <div v-else class="flex flex-center q-py-xl">
                    <q-spinner color="primary" size="48px" />
                </div>
            </div>
        </div>
    </q-page>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, triggerRef, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { type Output as TransactionOutput } from 'cashscript'
import { useAuthguardStore } from 'src/stores/authguard'
import { useLiveTxStore } from 'src/stores/live-tx'
import { storeToRefs } from 'pinia'
import { ipfsToGatewayUrl } from 'src/core/ipfs'
import CopyText from 'components/CopyText.vue'
import { DecoratedUtxo, UtxoWithAuthKey, UtxoWithPath } from 'src/core/types'
import { mintNextNftSequence, mintNftSequence, mintNftMinters, mintNfts, mintCashpassTickets, isBroadcastSuccess, type CashpassTierMinterUtxo } from 'src/core/transaction'
import { broadcast } from 'src/core/transaction/broadcast'
import { decodeCashAddress, vmNumberToBigInt } from 'bitauth-libauth-v3'
import { delay, hexToBin } from 'mainnet-js'
import TransactionStatusDialog from 'src/components/dialogs/TransactionStatusDialog.vue'
import { NftType, ParsableNftCollection } from 'src/core/bcmr/bcmr-v2.schema'
import { decodeTierMinterCommitment, encodeTicketCommitment, isSupportedContractVersion, readEventMetadata, readEventTime, readVenueSchematics, seatToLocation, seatToSeatMode, SeatMode, zoneToSeat, type EventMetadata, type VenueMap, type VenueSeat } from 'src/core/protocols/cashpass'
import { createTicketMinterContract } from 'src/core/protocols/cashpass/contracts'
import { createAuthguardContract } from 'src/core/authguard'
import VenueMapEditor from 'src/components/cashpass/VenueMapEditor.vue'
import { type SignTransactionRequest } from '@wizardconnect/core'
import FormField from 'components/FormField.vue'
import { useAppStore } from 'src/stores/app'
import { db } from 'src/core/client-db'
import { broadcastTransaction } from 'src/services/transaction'
import { waitForAuthheadVisible } from 'src/services/electrum'
import { useCancelableLoadingDialog } from 'src/composables/useCancelableLoadingDialog'
import { TASK_BROADCASTING, TASK_INPUTS_CHECK, TASK_PREPARE_TX, TASK_REFRESH_UTXOS, TASK_WAIT_FOR_SIG, TASK_WAITING_PROPAGATION, txTaskList, updateTxTaskLabel } from 'src/utils'
import { mintNftMutables } from 'src/core/transaction/mint-nft-mutables'
import { getRegistryWorker } from 'src/workers'
const MINT_NEXT_SEQUENCE = 'Mint next sequence'
const MINT_A_SEQUENCE_NUMBER = 'Mint a particular NFT type'
const MINT_ANOTHER_MINTER = 'Mint another minter'
const MINT_MUTABLES = 'Mint mutable NFTs'

const $q = useQuasar()
const router = useRouter()
const { t } = useI18n()
const { startLoader, updateStep, stopLoader, getSignal } = useCancelableLoadingDialog()


const authguardStore = useAuthguardStore()
const liveTxStore = useLiveTxStore()
const { loadAuthkeys, updateActiveAuthhead } = authguardStore
const appStore = useAppStore()
const { activeMinter } = storeToRefs(appStore)

const { wallet, signTransaction } = inject('walletSigner') as any

const minter = computed<DecoratedUtxo | undefined>(() => activeMinter.value)

const isSequentialNftCollection = computed(() =>
    !(minter.value?.identitySnapshot?.token?.nfts?.parse as ParsableNftCollection)?.bytecode
)

const isParsableNftCollection = computed(() =>
    (minter.value?.identitySnapshot?.token?.nfts?.parse as ParsableNftCollection)?.bytecode?.length >= 2
)

const parsableCollection = computed(() =>
    minter.value?.identitySnapshot?.token?.nfts?.parse as ParsableNftCollection | undefined
)

/** Registry `parse.types` keyed by the tier's canonical VM number hex — the NFT type. */
const registryTypes = ref<Record<string, NftType>>({})

// The registry worker strips `parse.types` from the cached identity snapshot, so the tier
// metadata is read back from the NFT type records (or the raw registry) on demand.
const ticketTypes = computed<Record<string, NftType>>(() => {
    const inline = parsableCollection.value?.types ?? {}
    return Object.keys(inline).length > 0 ? inline : registryTypes.value
})

const loadTicketTypes = async () => {
    const identifier = minter.value?.identitySnapshotIdentifier
    if (!identifier) return

    try {
        const result = await getRegistryWorker().getNftTypes({
            contentHash: identifier.contentHash,
            authbase: identifier.identity.authbase,
            timestamp: identifier.identity.timestamp,
            offset: 0,
            limit: 255,
            order: 'asc',
        })
        if (!result) return
        registryTypes.value = Object.fromEntries(result.items.map((record) => [record.type, record.nft]))
    } catch (error) {
        console.error(error)
    }
}

const tierOptions = computed(() => Object.entries(ticketTypes.value).map(([key, type]) => ({
    label: type.name || key,
    value: key,
    description: type.description ?? '',
})))

const selectedTier = computed(() => ticketTypes.value[selectedTierKey.value])

/** Event time published by the issuer in the identity extensions (`extensions.eventTime`). */
const eventTime = computed(() => readEventTime(minter.value?.identitySnapshot))

const eventTimeLabel = computed(() => {
    if (eventTime.value === undefined) return ''
    return new Date(Number(eventTime.value) * 1000).toLocaleString()
})

/** Tier number decoded from its canonical VM number key, e.g. `01` → 1, `8000` → 128. */
const tierNumber = computed(() => {
    if (!selectedTierKey.value) return undefined
    try {
        return Number(vmNumberToBigInt(hexToBin(selectedTierKey.value)))
    } catch {
        return undefined
    }
})

// CashPass events mint the maximum fungible supply at genesis, while older parsable collections
// created NFT-only authheads. A non-zero authhead amount therefore marks the tier-minter flow.
const usesTierMinters = computed(() => (minter.value?.token?.amount ?? 0n) > 0n)

const eventMetadata = ref<EventMetadata>()
const tierMinterUtxo = ref<CashpassTierMinterUtxo>()
const tierRemaining = ref<number>()
const tierMinterLoading = ref(false)

/** AuthGuard + tier-minter contracts derived from the authhead's authkey category. */
const tierContracts = computed(() => {
    const authhead = minter.value
    const category = authhead?.token?.category
    const authkeyCategory = authhead?.authkey?.token?.category
    if (!category || !authkeyCategory) return undefined

    const network = import.meta.env.VITE_BCH_NETWORK as any
    const authguard = createAuthguardContract({ authkeyTokenId: authkeyCategory, network })
    const tierMinter = createTicketMinterContract({
        ticketCategory: category,
        authkeyCategory,
        authguardLockingBytecode: authguard.bytecode,
        network,
    })

    return { authguard, tierMinter, network }
})

const selectedPriceSats = computed(() => {
    if (!usesTierMinters.value) return 0
    return eventMetadata.value?.priceSats[selectedTierKey.value] ?? 0
})

const isPaidTier = computed(() => selectedPriceSats.value > 0)
const sellerAddress = computed(() => eventMetadata.value?.sellerAddress ?? '')

const loadEventMetadata = async () => {
    const identifier = minter.value?.identitySnapshotIdentifier
    if (!identifier) return

    const byHash = await db.registry.where('contentHash').equals(identifier.contentHash).first()
    const record = byHash
        ?? await db.registry.where('authbase').equals(identifier.identity.authbase).first()
    eventMetadata.value = readEventMetadata(record?.registry.extensions?.cashtokensStudio)
}

/**
 * CashPass tickets mint only when the registry records a contract version this build supports.
 * Generic collections carry no CashPass metadata, so they are never gated.
 */
const contractVersionSupported = computed(
    () => !eventMetadata.value || isSupportedContractVersion(eventMetadata.value.contractVersion)
)

/** Fetches the tier-minter UTXO and reads its remaining-ticket counter. */
const loadTierMinterState = async () => {
    tierMinterUtxo.value = undefined
    tierRemaining.value = undefined

    if (!usesTierMinters.value || tierNumber.value === undefined) return
    const contracts = tierContracts.value
    if (!contracts) return

    tierMinterLoading.value = true
    try {
        const utxos = await contracts.tierMinter.getUtxos()
        const candidate = utxos.find((utxo) => {
            const counter = decodeTierMinterCommitment(utxo.token?.nft?.commitment ?? '')
            return counter?.tier === tierNumber.value
        })
        if (!candidate) return

        const counter = decodeTierMinterCommitment(candidate.token?.nft?.commitment ?? '')
        tierMinterUtxo.value = { ...candidate, address: contracts.tierMinter.address }
        tierRemaining.value = counter?.remaining
    } catch (error) {
        console.error(error)
    } finally {
        tierMinterLoading.value = false
    }
}

/** Keeps the recipient aligned with the tier: paid tiers always mint to the seller. */
const syncRecipient = () => {
    if (!usesTierMinters.value) return
    if (isPaidTier.value) {
        recipient.value = sellerAddress.value
        return
    }
    recipient.value = wallet.value?.getTokenDepositAddress(0) ?? ''
}

/** Commitment for a ticket: tier + event time, plus the tier's zone/gate when the event publishes
 * one and no seat is assigned. */
const baseTicketCommitment = computed(() => {
    if (tierNumber.value === undefined || eventTime.value === undefined) return undefined

    const zone = eventMetadata.value?.zone[selectedTierKey.value]
    const location = zone ? zoneToSeat(zone) : { seatMode: SeatMode.None, seat: '' }

    try {
        return encodeTicketCommitment({
            tier: tierNumber.value,
            eventTime: eventTime.value,
            seatMode: location.seatMode,
            seat: location.seat,
        })
    } catch {
        return undefined
    }
})

// Venue map saved by the issuer when the event was created (local copy of seats + schematics).
const venueMap = ref<VenueMap>()
const selectedSeatId = ref('')

const venueSeats = computed(() => venueMap.value?.seats ?? [])

const venueImageUri = computed(() =>
    readVenueSchematics(minter.value?.identitySnapshot) ?? venueMap.value?.imageUri ?? ''
)

const venueImageUrl = computed(() => (venueImageUri.value ? ipfsToGatewayUrl(venueImageUri.value) : ''))

const seatOptions = computed(() => venueSeats.value.map((seat) => ({
    label: seatToLocation(seat),
    value: seat.id,
})))

const selectedSeatIndex = computed(() =>
    venueSeats.value.findIndex((seat) => seat.id === selectedSeatId.value)
)

/**
 * One commitment per ticket when a seat is selected: the chosen seat plus the following seats in
 * venue order, so a batch never reuses the same location.
 */
const seatCommitments = computed<string[] | undefined>(() => {
    const start = selectedSeatIndex.value
    if (start < 0 || tierNumber.value === undefined || eventTime.value === undefined) return undefined

    const seats = venueSeats.value.slice(start, start + mintQuantity.value)
    if (seats.length < mintQuantity.value) return undefined

    try {
        return seats.map((seat) => encodeTicketCommitment({
            tier: tierNumber.value!,
            eventTime: eventTime.value!,
            seatMode: seatToSeatMode(seat),
            seat: seatToLocation(seat),
        }))
    } catch {
        return undefined
    }
})

/** True when the issuer picked a seat but the venue has fewer seats left for the batch size. */
const seatRangeInvalid = computed(() =>
    Boolean(selectedSeatId.value) && seatCommitments.value === undefined
)

const onSelectSeat = (seat: VenueSeat) => {
    selectedSeatId.value = seat.id
}

const lastMintedCommitment = computed(() => {
    return minter.value?.token?.nft?.commitment
})

const formatCommitmentValue = (commitment: string) => {
    const num = parseInt(commitment, 16)
    if (!isNaN(num)) return `${num}`
    return commitment
}

const strategyOptions = computed(() => {
    if (isSequentialNftCollection.value) {
        return [
            { value: MINT_NEXT_SEQUENCE, label: MINT_NEXT_SEQUENCE },
            { value: MINT_A_SEQUENCE_NUMBER, label: 'Mint a particular sequence #' },
            { value: MINT_ANOTHER_MINTER, label: MINT_ANOTHER_MINTER },
        ]
    }
    return [
        { value: MINT_ANOTHER_MINTER, label: MINT_ANOTHER_MINTER },
        { value: MINT_MUTABLES, label: MINT_MUTABLES },

    ]
})

const mintStrategy = ref(MINT_NEXT_SEQUENCE)
const mintQuantity = ref(1)
const customSequence = ref<number>()
const selectedTierKey = ref('')
const recipient = ref('')
const minting = ref(false)

const canMint = computed(() => {
    if (minting.value) return false
    if (!isParsableNftCollection.value) return true
    if (!contractVersionSupported.value) return false
    if (!baseTicketCommitment.value || mintQuantity.value < 1) return false

    if (usesTierMinters.value) {
        if (!eventMetadata.value) return false
        if (isPaidTier.value && !sellerAddress.value) return false
        if (tierMinterLoading.value || !tierMinterUtxo.value || tierRemaining.value === undefined) return false
        if (mintQuantity.value > tierRemaining.value) return false
    }

    if (selectedSeatId.value) return seatCommitments.value !== undefined
    return true
})

// Preselect the first tier when the collection loads, and drop a stale selection if it disappears.
watch(tierOptions, (options) => {
    if (options.length === 0) {
        selectedTierKey.value = ''
        return
    }
    if (options.some((option) => option.value === selectedTierKey.value)) return
    selectedTierKey.value = options[0]!.value
}, { immediate: true })

watch(selectedTierKey, () => {
    void loadTierMinterState()
    syncRecipient()
})

const nextSequence = computed(() => {
    if (!isSequentialNftCollection.value) return 0
    const lastCommit = lastMintedCommitment.value
    if (!lastCommit) return 1
    const num = parseInt(lastCommit, 16)
    if (isNaN(num)) return 1
    return num + 1
})

const mintRange = computed(() => {
    const start = nextSequence.value
    const end = start + mintQuantity.value - 1
    return { start, end }
})

const resolvedCapability = computed(() => {
    if (mintStrategy.value === MINT_ANOTHER_MINTER) return 'minting'
    return 'none'
})

const setSelfRecipient = () => {
    if (wallet.value) {
        recipient.value = wallet.value.receive!.getTokenDepositAddress(0)
    }
}

const mintSequence = async (): Promise<SignTransactionRequest & { mintOutputs: TransactionOutput[] }> => {
    return mintNftSequence({
        minterUtxo: minter.value!,
        authkeyUtxo: minter.value?.authkey,
        sequenceNo: customSequence.value || 0,
        mintQuantity: mintQuantity.value,
        recipient: recipient.value,
        capability: 'none',
        network: import.meta.env.VITE_BCH_NETWORK as any,
        funderUtxos: (wallet.value?.utxos || []) as UtxoWithPath[],
    })
}

const mintNextSequence = async (): Promise<SignTransactionRequest & { mintOutputs: TransactionOutput[] }> => {
    return mintNextNftSequence({
        minterUtxo: minter.value!,
        authkeyUtxo: minter.value?.authkey,
        mintQuantity: mintQuantity.value,
        recipient: recipient.value,
        capability: 'none',
        network: import.meta.env.VITE_BCH_NETWORK as any,
        funderUtxos: (wallet.value?.utxos || []) as UtxoWithPath[],
    })
}

const mintMinter = async (): Promise<SignTransactionRequest & { mintOutputs: TransactionOutput[] }> => {
    return mintNftMinters({
        minterUtxo: minter.value!,
        authkeyUtxo: minter.value?.authkey,
        mintQuantity: mintQuantity.value,
        recipient: recipient.value,
        network: import.meta.env.VITE_BCH_NETWORK as any,
        funderUtxos: (wallet.value?.utxos || []) as UtxoWithPath[],
    })
}

const mintMutables = async (): Promise<SignTransactionRequest & { mintOutputs: TransactionOutput[] }> => {
    return mintNftMutables({
        minterUtxo: minter.value!,
        authkeyUtxo: minter.value?.authkey,
        mintQuantity: mintQuantity.value,
        recipient: recipient.value,
        network: import.meta.env.VITE_BCH_NETWORK as any,
        funderUtxos: (wallet.value?.utxos || []) as UtxoWithPath[],
        // Add individual commitments
    })
}

/**
 * Mints from a tier-minter event: the authhead authorizes the mint, the tier minter decrements
 * its counter, and tickets carry `priceSats` fungible units. Paid batches go to the seller,
 * free batches to the chosen recipient.
 */
const mintTierTickets = async (): Promise<SignTransactionRequest & { mintOutputs: TransactionOutput[] }> => {
    const authhead = minter.value
    const authkey = authhead?.authkey
    const contracts = tierContracts.value
    const metadata = eventMetadata.value
    const tierMinter = tierMinterUtxo.value
    const commitment = baseTicketCommitment.value

    if (!authhead || !authkey) throw new Error(t('mint.authkeyRequired'))
    if (!contracts) throw new Error(t('mint.tierMinterMissing'))
    if (!metadata) throw new Error(t('mint.metadataMissing'))
    if (!tierMinter) throw new Error(t('mint.tierMinterMissing'))
    if (!commitment) throw new Error(t('mint.eventTimeMissing'))

    const recipientAddress = isPaidTier.value ? metadata.sellerAddress : recipient.value
    if (!recipientAddress) {
        throw new Error(isPaidTier.value ? t('mint.sellerMissing') : t('mint.enterTokenAddress'))
    }

    const commitments = seatCommitments.value
        ?? Array.from({ length: mintQuantity.value }, () => commitment)
    const priceSats = BigInt(selectedPriceSats.value)

    return mintCashpassTickets({
        authheadUtxo: authhead,
        authkeyUtxo: authkey,
        tierMinterUtxo: tierMinter,
        authguard: contracts.authguard,
        tierMinter: contracts.tierMinter,
        tickets: commitments.slice(0, mintQuantity.value).map((ticketCommitment) => ({
            commitment: ticketCommitment,
            priceSats,
        })),
        ticketRecipientAddress: recipientAddress,
        changeRecipientAddress: wallet.value?.getDepositAddress(0),
        funderUtxos: (wallet.value?.utxos || []) as UtxoWithPath[],
        network: contracts.network,
    })
}

/**
 * Mints CashPass tickets: the chosen tier and the event time published in the registry become
 * the commitment, so the parse bytecode derives the NFT type from the tier byte. When the issuer
 * picks a seat, each ticket carries its own venue location instead.
 */
const mintParsableTicket = async (): Promise<SignTransactionRequest & { mintOutputs: TransactionOutput[] }> => {
    if (usesTierMinters.value) return mintTierTickets()

    const commitment = baseTicketCommitment.value
    if (!commitment) throw new Error(t('mint.eventTimeMissing'))

    const authkeyUtxo = minter.value?.authkey
    if (!authkeyUtxo) throw new Error(t('mint.authkeyRequired'))

    return mintNfts({
        minterUtxo: minter.value!,
        authkeyUtxo,
        recipientAddress: recipient.value,
        commitment,
        commitments: seatCommitments.value,
        capability: 'none',
        mintQuantity: mintQuantity.value,
        network: import.meta.env.VITE_BCH_NETWORK as any,
        funderUtxos: (wallet.value?.utxos || []) as UtxoWithPath[],
    })
}
const mint = async () => {
    if (isParsableNftCollection.value && !contractVersionSupported.value) {
        $q.notify({ type: 'negative', message: t('cashpass.version.mintDisabled') })
        return
    }

    startLoader(txTaskList, () => {
        $q.notify({ type: 'warning', message: 'Cancelled by user' })
    })

    updateStep(TASK_INPUTS_CHECK, 'running')

    try {
        const decodedRecipient = decodeCashAddress(recipient.value)
        if (typeof decodedRecipient === 'string') {
            throw new Error('Invalid recipient address')
        }

        updateStep(TASK_INPUTS_CHECK, 'done')
        updateStep(TASK_PREPARE_TX, 'running')

        let signRequest: SignTransactionRequest & { mintOutputs: TransactionOutput[] }

        if (isParsableNftCollection.value) {
            signRequest = await mintParsableTicket()
        } else {
            switch (mintStrategy.value) {
                case MINT_NEXT_SEQUENCE:
                    signRequest = await mintNextSequence()
                    break
                case MINT_A_SEQUENCE_NUMBER:
                    signRequest = await mintSequence()
                    break
                case MINT_ANOTHER_MINTER:
                    signRequest = await mintMinter()
                    break
                case MINT_MUTABLES:
                    signRequest = await mintMutables()
                    break
                default:
                    throw new Error('Invalid mint strategy')
            }
        }

        const { mintOutputs, ...restOfSignRequest } = signRequest

        // Parsable collections are keyed by NFT type (the tier), sequential ones by commitment.
        const mintedTypes: { type: string, nft: NftType }[] = []

        if (isParsableNftCollection.value) {
            mintedTypes.push({
                type: selectedTierKey.value,
                nft: selectedTier.value ?? { name: selectedTierKey.value },
            })
        } else {
            mintOutputs.forEach((output: TransactionOutput) => {
                let nftName = `${minter.value?.identitySnapshot?.token?.symbol || 'Unnamed NFT'}`
                if (output.token?.nft?.commitment) {
                    const sequenceNumber = vmNumberToBigInt(hexToBin(output.token.nft.commitment))
                    nftName = `${nftName} #${Number(sequenceNumber)}`
                }
                mintedTypes.push({
                    type: output.token!.nft!.commitment,
                    nft: { name: nftName },
                })
            })
        }

        const category = minter.value!.token!.category
        const identitySnapshotRecord = await db.identitySnapshot
            .where('category')
            .equals(category)
            .first()

        if (!identitySnapshotRecord) {
            throw new Error('Registry identity snapshot not found')
        }

        const { contentHash, authbase, timestamp } = identitySnapshotRecord

        const types: string[] = []
        for (const { type, nft } of mintedTypes) {
            types.push(type)
            await db.createNftRecord({
                contentHash,
                authbase,
                timestamp,
                category,
                type,
                nft,
                // A parsable ticket reuses a type the registry already publishes, so it must not
                // surface as an unpublished NFT; sequential mints stay pending until published.
                status: isParsableNftCollection.value ? identitySnapshotRecord.status : undefined,
            })
        }

        updateStep(TASK_PREPARE_TX, 'done')
        updateStep(TASK_WAIT_FOR_SIG, 'running')

        const response = await signTransaction(restOfSignRequest, { signal: getSignal() })

        updateStep(TASK_WAIT_FOR_SIG, 'done')
        updateStep(TASK_BROADCASTING, 'running')

        const [broadcastError, txid] = await broadcastTransaction({
            transactionHex: response.signedTransaction,
            network: import.meta.env.VITE_BCH_NETWORK,
            onProgress: (progress: string) => {
                const newLabel = updateTxTaskLabel({ txTaskList, taskId: TASK_BROADCASTING, newTaskLabel: progress })
                updateStep(TASK_BROADCASTING, 'running', newLabel)
            }
        })

        if (broadcastError) {
            updateStep(TASK_BROADCASTING, 'failed')
            throw broadcastError
        }

        // await db.setNftRecordsPublished({
        //     contentHash,
        //     authbase,
        //     timestamp,
        //     types
        // })

        updateStep(TASK_BROADCASTING, 'done')
        updateStep(TASK_WAITING_PROPAGATION, 'running')

        await liveTxStore.waitForTransactionWithFallback(txid)

        // The minted authhead sits in the AuthGuard contract at output 0. Wait for it on the electrum
        // host the authhead scan reads from (`waitForTransaction` watches a different one), so the
        // refresh below adopts it instead of keeping the authhead this transaction just spent.
        const minterAuthkeyCategory = activeMinter.value?.authkey?.token?.category
        if (minterAuthkeyCategory) {
            await waitForAuthheadVisible({
                authkeyCategory: minterAuthkeyCategory,
                authheadId: `${txid}:0`,
                network: import.meta.env.VITE_BCH_NETWORK,
            })
        }

        updateStep(TASK_WAITING_PROPAGATION, 'done')

        await db.saveActivity({
            event: `Mint ${mintQuantity.value} ${activeMinter.value?.identitySnapshot?.token?.symbol || activeMinter.value!.token!.category} NFT ${mintQuantity.value > 1 ? 's' : ''}`,
            txid: txid,
            status: 'success'
        })

        updateStep(TASK_REFRESH_UTXOS, 'running')

        await loadAuthkeys(wallet.value, true).catch((error) => console.error(error))
        triggerRef(wallet)

        await updateActiveAuthhead({ authheadTxid: txid, bumpedRegistry: false })

        updateStep(TASK_REFRESH_UTXOS, 'done')

        stopLoader(1000)

        $q.dialog({
            component: TransactionStatusDialog,
            componentProps: {
                statusType: 'success',
                statusText: `${mintQuantity.value} NFT(s) minted successfully`,
                txid
            }
        }).onDismiss(() => {

            if (activeMinter.value?.isAuthhead) {
                // `activeMinter` is the authhead this mint spent; `updateActiveAuthhead()` above moved
                // the store's selection to the authhead the mint created. Redirect with the fresh one:
                // publishing from the spent one is refused by the authchain guard (or forks the
                // identity), and the mint builder would spend a UTXO that no longer exists.
                const authheadUtxo = (authguardStore.activeAuthhead ?? activeMinter.value) as UtxoWithAuthKey
                const authkey = authheadUtxo.authkey
                return router.push({
                    name: 'edit-identity-snapshot-nfts',
                    query: {
                        authkey: authkey ? `${authkey.txid}:${authkey.vout}` : undefined,
                        authhead: authheadUtxo ? `${authheadUtxo.txid}:${authheadUtxo.vout}` : undefined,
                        authbase,
                        registryIdentity: identitySnapshotRecord.registryIdentity,
                        contentHash,
                        timestamp
                    }
                })
            }

            if (wallet.value.receive!.getTokenDepositAddress(0) === recipient.value) {
                return router.push({
                    name: 'nfts',
                    query: {
                        timestamp,
                        contentHash,
                        authbase
                    }
                })
            }
            router.push('/dashboard')
        })
    } catch (error: any) {
        if (error?.name === 'AbortError') {
            stopLoader(3000)
            return
        }
        $q.notify({ type: 'Error', message: error.message })
        stopLoader(3000)
    } finally {
        minting.value = false
    }
}

onMounted(async () => {
    if (!minter.value) {
        router.back()
        return
    }
    if (wallet.value) {
        recipient.value = wallet.value.getTokenDepositAddress(0)
    }
    if (isParsableNftCollection.value) {
        await loadTicketTypes()
        await loadEventMetadata()
        await loadTierMinterState()
        syncRecipient()
        venueMap.value = await db.getVenueMap(minter.value!.token!.category)
    }
})

onBeforeUnmount(() => {
    appStore.setActiveMinter(undefined)
})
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

.q-form>div {
    width: 100%;
}
</style>
