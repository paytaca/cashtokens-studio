<template>
    <q-page class="bg-dark-page text-white">
        <div class="row justify-center q-pa-md">
            <div class="col-xs-12 col-sm-10 col-md-8 q-my-lg">
                <div class="q-mb-md q-px-sm">
                    <q-btn flat dense icon="arrow_back" :label="t('cashpass.buy.back')" color="grey-4"
                        @click="goBack" />
                </div>

                <q-card v-if="loading" flat class="bg-dark q-pa-lg rounded-borders">
                    <div class="flex flex-center q-py-xl">
                        <q-spinner color="primary" size="48px" />
                    </div>
                </q-card>

                <q-card v-else-if="error" flat class="bg-dark q-pa-lg rounded-borders">
                    <q-banner class="bg-warning text-dark rounded-borders">
                        <q-icon name="warning" class="q-mr-sm" />
                        {{ error }}
                    </q-banner>
                </q-card>

                <template v-else>
                    <q-card flat class="bg-dark q-pa-lg rounded-borders">
                        <div class="row items-center q-gutter-x-md q-mb-lg">
                            <q-avatar size="72px" class="bg-grey-9 rounded-borders">
                                <q-img v-if="identitySnapshot?.uris?.icon"
                                    :src="ipfsToGatewayUrl(identitySnapshot.uris.icon)!" fit="cover" />
                                <q-icon v-else name="confirmation_number" color="primary" size="32px" />
                            </q-avatar>
                            <div class="col">
                                <div class="text-h6 text-weight-medium">
                                    {{ identitySnapshot?.name || identitySnapshot?.token?.symbol || t('cashpass.buy.eventFallback') }}
                                </div>
                                <div class="text-caption text-grey-5">
                                    {{ t('cashpass.buy.eventCaption', { count: eventMetadata?.totalCapacity ?? 0 }) }}
                                </div>
                            </div>
                            <q-btn flat dense round icon="refresh" color="grey-4" :loading="inventoryLoading"
                                :aria-label="t('cashpass.buy.refresh')" @click="refresh" />
                        </div>

                        <div v-if="identitySnapshot?.description" class="text-body2 text-grey-3 q-mb-md">
                            {{ identitySnapshot.description }}
                        </div>

                        <div v-if="!eventMetadata" class="text-caption text-grey-5">
                            {{ t('cashpass.buy.noMetadata') }}
                        </div>

                        <template v-else>
                            <div class="text-caption text-grey-5 q-mb-sm">
                                {{ t('cashpass.buy.seating', { mode: seatingModeLabel }) }}
                            </div>

                            <div v-if="tiers.length === 0" class="text-caption text-grey-5">
                                {{ t('cashpass.buy.noTiers') }}
                            </div>

                            <div v-else class="q-gutter-y-sm">
                                <q-card v-for="tier in tiers" :key="tier.key" flat
                                    class="bg-grey-10 q-pa-md rounded-borders">
                                    <div class="row items-center q-gutter-x-md">
                                        <div class="col">
                                            <div class="text-body1 text-weight-medium flex items-center q-gutter-x-sm">
                                                <span>{{ tier.name }}</span>
                                                <q-badge v-if="tier.type" color="grey-8" text-color="white">
                                                    {{ t('cashpass.buy.tierBadge', { type: tier.type }) }}
                                                </q-badge>
                                            </div>
                                            <div v-if="tier.description" class="text-caption text-grey-5">
                                                {{ tier.description }}
                                            </div>
                                            <div v-if="tier.zone" class="text-caption text-grey-5">
                                                <q-icon name="place" size="14px" class="q-mr-xs" />
                                                {{ tier.zone.kind === 'gate'
                                                    ? t('cashpass.zone.gate', { label: tier.zone.label })
                                                    : t('cashpass.zone.section', { label: tier.zone.label }) }}
                                            </div>
                                            <div class="text-caption text-grey-5 q-mt-xs">
                                                {{ t('cashpass.buy.available', { count: tier.available }) }}
                                                <span v-if="tier.maxQuantity">
                                                    / {{ tier.maxQuantity }}
                                                </span>
                                            </div>
                                        </div>
                                        <div class="text-right q-gutter-y-xs">
                                            <div class="text-body2">
                                                {{ tier.price > 0n ? `${tier.price.toString()} sats` : t('cashpass.buy.free') }}
                                            </div>
                                            <q-btn unelevated no-caps color="primary" text-color="dark"
                                                :label="t('cashpass.buy.buy')" :disable="!canBuy(tier)"
                                                :loading="buyingTierKey === tier.key"
                                                @click="buy(tier)" />
                                        </div>
                                    </div>
                                </q-card>
                            </div>

                            <div class="text-caption text-grey-6 q-mt-md">
                                {{ t('cashpass.buy.footnote') }}
                            </div>
                        </template>
                    </q-card>
                </template>
            </div>
        </div>
    </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, triggerRef } from 'vue'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { binToHex, cashAddressToLockingBytecode, hexToBin, vmNumberToBigInt } from 'bitauth-libauth-v3'
import type { Network } from 'cashscript'
import type { IdentitySnapshot } from 'src/core/bcmr/bcmr-v2.schema'
import { db } from 'src/core/client-db'
import { ipfsToGatewayUrl } from 'src/core/ipfs'
import { getRegistryWorker } from 'src/workers'
import { useWalletSigner } from 'src/composables/useWalletSigner'
import { useLiveTxStore } from 'src/stores/live-tx'
import { useCancelableLoadingDialog } from 'src/composables/useCancelableLoadingDialog'
import { buyCashpassTicket } from 'src/core/transaction'
import { createTicketSellerContract } from 'src/core/protocols/cashpass/contracts'
import {
    SeatingMode,
    readEventMetadata,
    type EventMetadata,
    type TicketTierZone,
} from 'src/core/protocols/cashpass'
import {
    TASK_BROADCASTING,
    TASK_INPUTS_CHECK,
    TASK_PREPARE_TX,
    TASK_REFRESH_UTXOS,
    TASK_WAIT_FOR_SIG,
    TASK_WAITING_PROPAGATION,
    txTaskList,
    updateTxTaskLabel,
} from 'src/utils'
import { broadcastTransaction } from 'src/services/transaction'
import type { UtxoWithPath } from 'src/core/types'
import { getErrorMessage } from 'src/core/utils'

type SellerTicket = UtxoWithPath

type TierListing = {
    key: string
    type: number
    name: string
    description: string
    price: bigint
    available: number
    maxQuantity: number
    /** Open-seating zone or gate published for this tier, when the event has one. */
    zone?: TicketTierZone
    tickets: SellerTicket[]
}

const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { wallet, signTransaction } = useWalletSigner()
const liveTxStore = useLiveTxStore()
const { startLoader, updateStep, stopLoader, getSignal } = useCancelableLoadingDialog()

const category = computed(() => String(route.params.category ?? '').trim().toLowerCase())
const loading = ref(true)
const inventoryLoading = ref(false)
const error = ref('')
const identitySnapshot = ref<IdentitySnapshot>()
const eventMetadata = ref<EventMetadata>()
const sellerTickets = ref<SellerTicket[]>([])
const buyingTierKey = ref<string>()

const seatingModeLabel = computed(() =>
    eventMetadata.value?.seatingMode === SeatingMode.Assigned
        ? t('cashpass.createEvent.config.seatingAssigned')
        : t('cashpass.createEvent.config.seatingOpen')
)

const tiers = computed<TierListing[]>(() => {
    const types = (identitySnapshot.value?.token?.nfts?.parse as { types?: Record<string, { name?: string, description?: string }> } | undefined)?.types ?? {}
    const metadata = eventMetadata.value
    return Object.entries(types)
        .map(([key, nftType]) => {
            const type = Number(vmNumberToBigInt(hexToBin(key)))
            const tierHex = type.toString(16).padStart(2, '0')
            const tickets = sellerTickets.value.filter((utxo) =>
                utxo.token?.nft?.commitment.startsWith(tierHex)
            )
            const price = tickets[0]?.token?.amount !== undefined
                ? BigInt(tickets[0].token.amount)
                : BigInt(metadata?.priceSats[key] ?? 0)
            return {
                key,
                type,
                name: nftType.name || t('cashpass.buy.tierFallback', { type }),
                description: nftType.description ?? '',
                price,
                available: tickets.length,
                maxQuantity: metadata?.maxQuantity[key] ?? 0,
                zone: metadata?.zone[key],
                tickets,
            }
        })
        .sort((a, b) => a.type - b.type)
})

const canBuy = (tier: TierListing) =>
    Boolean(wallet.value) &&
    tier.available > 0 &&
    tier.price > 0n &&
    buyingTierKey.value === undefined

const buildSellerContract = () => {
    const metadata = eventMetadata.value
    if (!metadata?.ownerPkh || !metadata.cashierAddress) {
        throw new Error(t('cashpass.buy.missingContracts'))
    }

    const cashierLocking = cashAddressToLockingBytecode(metadata.cashierAddress)
    if (typeof cashierLocking === 'string') throw new Error(t('cashpass.buy.missingContracts'))

    const seller = createTicketSellerContract({
        ticketCategory: category.value,
        ownerPkh: metadata.ownerPkh,
        cashierLockingBytecode: cashierLocking.bytecode,
        network: import.meta.env.VITE_BCH_NETWORK as Network,
    })

    if (metadata.sellerAddress) {
        const expected = cashAddressToLockingBytecode(metadata.sellerAddress)
        if (
            typeof expected === 'string' ||
            binToHex(expected.bytecode).toLowerCase() !== seller.bytecode.toLowerCase()
        ) {
            throw new Error(t('cashpass.buy.sellerMismatch'))
        }
    }

    return seller
}

const loadSellerInventory = async () => {
    if (!eventMetadata.value?.sellerAddress) {
        sellerTickets.value = []
        return
    }
    inventoryLoading.value = true
    try {
        const seller = buildSellerContract()
        const utxos = await seller.getUtxos()
        sellerTickets.value = (utxos as UtxoWithPath[])
            .filter((utxo) => utxo.token?.category === category.value && utxo.token.nft)
            .map((utxo) => ({ ...utxo, address: seller.address }))
    } catch (cause) {
        sellerTickets.value = []
        $q.notify({ type: 'warning', message: getErrorMessage(cause) })
    } finally {
        inventoryLoading.value = false
    }
}

const loadEvent = async () => {
    const authbase = category.value
    if (!authbase) {
        error.value = t('cashpass.buy.missingCategory')
        return
    }

    loading.value = true
    error.value = ''
    try {
        const record = await getRegistryWorker().loadRegistry({ authbase })
        if (!record?.registry) throw new Error(t('cashpass.buy.registryUnavailable'))

        eventMetadata.value = readEventMetadata(record.registry.extensions?.cashtokensStudio)
        if (!eventMetadata.value) {
            throw new Error(t('cashpass.buy.noMetadata'))
        }

        const identities = record.registry.identities as
            | Record<string, string[] | Record<string, unknown>>
            | undefined
        const identityEntry = identities?.[authbase]
        const latestTimestamp = Array.isArray(identityEntry)
            ? [...identityEntry].sort((a, b) => b.localeCompare(a))[0]
            : identityEntry
                ? Object.keys(identityEntry).sort((a, b) => b.localeCompare(a))[0]
                : undefined

        if (latestTimestamp) {
            const snapshot = await getRegistryWorker().getIdentitySnapshot({
                contentHash: record.contentHash,
                identity: { authbase, timestamp: latestTimestamp },
            })
            identitySnapshot.value = snapshot?.identitySnapshot
        }

        await loadSellerInventory()
    } catch (cause) {
        error.value = getErrorMessage(cause)
    } finally {
        loading.value = false
    }
}

const refresh = async () => {
    await loadSellerInventory()
}

const buy = async (tier: TierListing) => {
    const fundingWallet = wallet.value
    if (!fundingWallet) {
        $q.notify({ type: 'warning', message: t('cashpass.buy.walletRequired') })
        return
    }
    if (tier.tickets.length === 0) {
        $q.notify({ type: 'warning', message: t('cashpass.buy.soldOut') })
        return
    }

    buyingTierKey.value = tier.key
    startLoader(txTaskList, () => {
        $q.notify({ type: 'warning', message: t('cashpass.buy.cancelled') })
    })

    try {
        await fundingWallet.sync()
        triggerRef(wallet)

        updateStep(TASK_INPUTS_CHECK, 'done')
        updateStep(TASK_PREPARE_TX, 'running')

        const seller = buildSellerContract()
        const ticket = tier.tickets[0]!
        const request = buyCashpassTicket({
            seller,
            ticketUtxo: ticket,
            cashierAddress: eventMetadata.value!.cashierAddress!,
            recipientAddress: fundingWallet.getTokenDepositAddress(0),
            funderUtxos: (fundingWallet.utxos || []) as UtxoWithPath[],
            changeRecipientAddress: fundingWallet.getDepositAddress(0),
            network: import.meta.env.VITE_BCH_NETWORK as Network,
            userPrompt: t('cashpass.buy.prompt'),
        })

        updateStep(TASK_PREPARE_TX, 'done')
        updateStep(TASK_WAIT_FOR_SIG, 'running')

        const response = await signTransaction(request, { signal: getSignal() })

        updateStep(TASK_WAIT_FOR_SIG, 'done')
        updateStep(TASK_BROADCASTING, 'running')

        const [broadcastError, txid] = await broadcastTransaction({
            transactionHex: response.signedTransaction,
            network: import.meta.env.VITE_BCH_NETWORK,
            onProgress: (progress: string) => {
                const newLabel = updateTxTaskLabel({
                    txTaskList,
                    taskId: TASK_BROADCASTING,
                    newTaskLabel: progress,
                })
                updateStep(TASK_BROADCASTING, 'running', newLabel)
            },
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
        await fundingWallet.sync()
        triggerRef(wallet)
        await loadSellerInventory()
        updateStep(TASK_REFRESH_UTXOS, 'done')

        await db.saveActivity({
            event: t('cashpass.buy.activity', { name: tier.name }),
            txid,
            status: 'success',
        })

        stopLoader(1000)
        $q.notify({ type: 'positive', message: t('cashpass.buy.success', { name: tier.name }) })
    } catch (cause) {
        stopLoader(3000)
        if ((cause as Error)?.name === 'AbortError') return
        $q.notify({ type: 'negative', message: getErrorMessage(cause) })
    } finally {
        buyingTierKey.value = undefined
    }
}

const goBack = () => router.back()

onMounted(async () => {
    await loadEvent()
})
</script>
