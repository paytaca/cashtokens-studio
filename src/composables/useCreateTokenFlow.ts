import { computed, ref, triggerRef, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Utxo } from 'mainnet-js'
import type { TokenDetails } from 'cashscript'
import { importMetadataRegistry } from 'bitauth-libauth-v3'
import type { IdentitySnapshot, Registry } from 'src/core/bcmr/bcmr-v2.schema'
import type { CreateBcmrOptions } from 'src/core/bcmr/registry-helpers'
import { createAuthguardContract, filterAuthKeys, getAuthguardContractAddress, getLockedAuthheadUtxos } from 'src/core/authguard'
import type { AuthheadId } from 'src/core/authguard'
import { filterGenesisInputs } from 'src/core/wallet'
import { createGenesisInput, createToken, createTierMinters } from 'src/core/transaction'
import { db } from 'src/core/client-db'
import { DEFAULT_TOKEN_VALUE } from 'src/core/constants'
import { uploadFile } from 'src/core/ipfs/upload-file'
import { shortenCashAddress } from 'src/core/utils'
import { broadcastTransaction } from 'src/services/transaction'
import { waitForAuthheadVisible } from 'src/services/electrum'
import { subscribe } from 'src/services/watchtower'
import { useAuthguardStore } from 'src/stores/authguard'
import { useLiveTxStore } from 'src/stores/live-tx'
import { useWalletSigner } from './useWalletSigner'
import { useCancelableLoadingDialog } from './useCancelableLoadingDialog'
import TransactionStatusDialog from 'src/components/dialogs/TransactionStatusDialog.vue'
import type { UtxoWithPath } from 'src/core/types'
import {
    TASK_BROADCASTING,
    TASK_INPUTS_CHECK,
    TASK_PREPARE_TX,
    TASK_REFRESH_UTXOS,
    TASK_WAIT_FOR_SIG,
    TASK_WAITING_PROPAGATION,
    txTaskList,
} from 'src/utils'

const TASK_CREATE_REGISTRY = 'create-registry'
const TASK_UPLOAD_REGISTRY = 'upload-registry'
const TASK_CREATE_TIERS = 'create-tiers'

export type CreateTokenFlowRegistryBuilder = (options: CreateBcmrOptions) => {
    registry: Registry
    contentHash: string
}

export type CreateTokenFlowSubmitOptions = {
    identitySnapshot: IdentitySnapshot
    tokenSpec: Omit<TokenDetails, 'category'>
    registryBuilder: CreateTokenFlowRegistryBuilder
    /** Optional per-tier minting NFTs created alongside the genesis authhead. */
    tierMinters?: {
        address: string
        commitment: string
    }[]
    successMessage: string
    /** Short label recorded in the local activity feed; defaults to `successMessage`. */
    activityMessage?: string
    /** Defaults to the managed-tokens dashboard. */
    onSuccess?: (txid: string) => void
}

/**
 * Shared genesis → AuthGuard → registry → token transaction pipeline.
 *
 * `CreateTokenPage` and the CashPass event page both use the exact same flow; only the identity
 * snapshot and the registry builder differ. The page owns its form state, this composable owns
 * the on-chain steps.
 */
export function useCreateTokenFlow() {
    const $q = useQuasar()
    const { t } = useI18n()
    const router = useRouter()

    const { wallet, signTransaction, utxosVersion } = useWalletSigner()
    const { startLoader, updateStep, stopLoader, getSignal } = useCancelableLoadingDialog()
    const authguardStore = useAuthguardStore()
    const liveTxStore = useLiveTxStore()
    const { loadAuthkeys } = authguardStore

    const authguardState = ref<'new' | 'existing'>('new')
    const authkeys = ref<UtxoWithPath[]>([])
    const genesisInputs = ref<UtxoWithPath[]>([])
    const authKeySelected = ref<Utxo>()

    // The genesis input's txid is the category the token will be created with.
    const tokenCategory = computed(() => genesisInputs.value[0]?.txid ?? '')

    // Mirrors the authkey resolution in `onSubmit`: a fresh key uses the second genesis input,
    // an existing vault uses the selected AuthKey NFT.
    const authKeyNftCategory = computed(() => {
        const authKey = authguardState.value === 'new' ? genesisInputs.value[1] : authKeySelected.value
        return authKey?.token?.category || authKey?.txid || ''
    })

    const existingVaultOptions = computed(() =>
        authkeys.value.map((utxo) => ({
            label: shortenCashAddress(getAuthguardContractAddress({
                authkeyTokenId: utxo.token!.category as string,
                network: import.meta.env.VITE_BCH_NETWORK as any,
            })),
            value: utxo,
        }))
    )

    const isAuthguardStepDone = computed(() =>
        authguardState.value === 'new'
            ? genesisInputs.value.length >= 2
            : Boolean(authKeySelected.value)
    )

    const refreshFromWallet = () => {
        authkeys.value = filterAuthKeys(wallet.value?.utxos || []) as UtxoWithPath[]
        genesisInputs.value = filterGenesisInputs(wallet.value?.utxos || [])
    }

    const syncWallet = async () => {
        await wallet.value?.sync()
        triggerRef(wallet)
        refreshFromWallet()
    }

    const initializeDefaultAuthKey = () => {
        authKeySelected.value = existingVaultOptions.value?.[0]?.value as Utxo
    }

    const onGenerateGenesisInput = async () => {
        startLoader(txTaskList, () => {
            $q.notify({ type: 'warning', message: t('createTokenFlow.cancelled') })
        })

        try {
            updateStep(TASK_INPUTS_CHECK, 'running')

            const genesisInputCandidates = new Set()
            genesisInputs.value.forEach((utxo) => {
                genesisInputCandidates.add(`${utxo.txid}:0`)
            })

            const funderUtxos = ((wallet.value?.utxos || []) as UtxoWithPath[]).filter((utxo) => {
                return !genesisInputCandidates.has(`${utxo.txid}:0`) || utxo.satoshis > DEFAULT_TOKEN_VALUE
            })

            if (funderUtxos.length === 0) {
                stopLoader()
                $q.notify({ type: 'Error', message: t('createTokenFlow.insufficientBalance') })
                return
            }

            updateStep(TASK_INPUTS_CHECK, 'done')
            updateStep(TASK_PREPARE_TX, 'running')

            const signRequest = createGenesisInput({
                recipientAddress: wallet.value!.getDepositAddress(0),
                funderUtxos,
                network: import.meta.env.VITE_BCH_NETWORK as any,
                feeRateSatsPerKb: BigInt(import.meta.env.VITE_TX_FEE_RATE_SATS_PER_KB),
            })

            updateStep(TASK_PREPARE_TX, 'done')
            updateStep(TASK_WAIT_FOR_SIG, 'running')

            const response = await signTransaction(signRequest, { signal: getSignal() })

            updateStep(TASK_WAIT_FOR_SIG, 'done')
            updateStep(TASK_BROADCASTING, 'running')

            const [broadcastError, txid] = await broadcastTransaction({
                transactionHex: response.signedTransaction,
                network: import.meta.env.VITE_BCH_NETWORK,
                onProgress: (progress: string) => {
                    const task = txTaskList.find((item) => item.id === TASK_BROADCASTING)
                    const newLabel = task!.label?.replace(/\s*\(.*?\)/g, `(${progress})`)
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

            await db.saveActivity({
                event: t('createTokenFlow.genesisActivity'),
                txid,
                status: 'success',
            })

            updateStep(TASK_REFRESH_UTXOS, 'done')
            await wallet.value!.sync()
            triggerRef(wallet)
            refreshFromWallet()

            $q.dialog({
                component: TransactionStatusDialog,
                componentProps: {
                    statusType: 'success',
                    statusText: t('createTokenFlow.genesisCreated'),
                    txid,
                },
            })
        } catch (error: any) {
            if (error?.name === 'AbortError') return
            $q.notify({
                type: 'Error',
                message: t('createTokenFlow.genericError', { error: error?.message ?? error }),
            })
            stopLoader(2000)
        } finally {
            stopLoader(1000)
        }
    }

    const onSubmit = async (options: CreateTokenFlowSubmitOptions) => {
        const genesisTaskList = [
            { id: TASK_CREATE_REGISTRY, label: t('createTokenFlow.creatingRegistry') },
            { id: TASK_UPLOAD_REGISTRY, label: t('createTokenFlow.uploadingRegistry') },
            ...txTaskList,
            ...(options.tierMinters?.length
                ? [{ id: TASK_CREATE_TIERS, label: t('createTokenFlow.creatingTiers') }]
                : []),
        ]

        startLoader(genesisTaskList, () => {
            $q.notify({ type: 'warning', message: t('createTokenFlow.cancelled') })
        })

        let contentHash: string | undefined
        let genesisBroadcast = false

        try {
            if (!wallet?.value?.utxos || wallet.value?.utxos?.length === 0) {
                stopLoader()
                return $q.notify({ type: 'Error', message: t('createTokenFlow.insufficientBalanceLong') })
            }

            const genesisInput = genesisInputs.value[0]
            const authKeyInput = authguardState.value === 'new'
                ? genesisInputs.value[1]
                : authKeySelected.value

            if (!genesisInput) {
                stopLoader()
                return $q.notify({ type: 'Error', message: t('createTokenFlow.missingGenesisInput') })
            }
            if (!authKeyInput) {
                stopLoader()
                return $q.notify({ type: 'Error', message: t('createTokenFlow.missingAuthkey') })
            }

            const authkeyTokenId = authKeyInput.token?.category || authKeyInput.txid
            const authguard = createAuthguardContract({
                authkeyTokenId,
                network: import.meta.env.VITE_BCH_NETWORK,
            })

            // Best-effort watchtower subscription.
            subscribe(authguard.address).catch()

            const authbase = genesisInput.txid
            const identitySnapshot = JSON.parse(JSON.stringify(options.identitySnapshot)) as IdentitySnapshot

            updateStep(TASK_INPUTS_CHECK, 'done')
            updateStep(TASK_CREATE_REGISTRY, 'running')

            if (!identitySnapshot.token) {
                throw new Error('Identity snapshot is missing its token category')
            }
            identitySnapshot.token.category = authbase

            const { contentHash: ch, registry } = options.registryBuilder({
                authbase,
                identitySnapshot,
                authKeyNftCategory: authkeyTokenId,
            })

            const validatedRegistryOrError = importMetadataRegistry(registry)
            if (typeof validatedRegistryOrError === 'string') throw new Error(validatedRegistryOrError)

            contentHash = ch

            const savedRegistry = await db.registry
                .where('contentHash')
                .equals(contentHash)
                .first()

            let uris: string[] = savedRegistry?.publicationUris || []
            const registryJson = JSON.stringify(registry)

            updateStep(TASK_CREATE_REGISTRY, 'done')

            if (uris?.length === 0) {
                updateStep(TASK_UPLOAD_REGISTRY, 'running')
                try {
                    const registryBlob = new Blob([registryJson], { type: 'application/json' })
                    const uploadResult = await uploadFile(registryBlob, 'bitcoin-cash-metadata-registry.json')
                    if (!uploadResult.cid) {
                        throw new Error(t('createTokenFlow.uploadRegistryMissing'))
                    }
                    uris = [`ipfs://${uploadResult.cid}`]
                    updateStep(TASK_UPLOAD_REGISTRY, 'done')
                } catch (error) {
                    updateStep(TASK_UPLOAD_REGISTRY, 'failed')
                    stopLoader(5000)
                    return $q.notify({ type: 'Error', message: t('createTokenFlow.uploadRegistryFailed') })
                }
            }

            updateStep(TASK_UPLOAD_REGISTRY, 'done')

            if (!savedRegistry) {
                await db.createNewRegistry({
                    publicationUris: uris,
                    contentHash,
                    rawRegistry: new Blob([JSON.stringify(registry)], { type: 'application/json' }),
                    authbase,
                })
            }

            updateStep(TASK_PREPARE_TX, 'running')

            if (uris.length === 0) throw new Error(t('createTokenFlow.uploadRegistryMissing'))

            const createTokenArgs = {
                genesisInputUtxoId: `${genesisInput.txid}:${genesisInput.vout}` as `${string}:${number}`,
                authkeyUtxoId: `${authKeyInput.txid}:${authKeyInput.vout}` as `${string}:${number}`,
                authkeyRecipientAddress: wallet.value.getTokenDepositAddress(0) as string,
                tokenSpec: options.tokenSpec,
                sourceUtxos: wallet.value.utxos,
                registryPublicationData: {
                    contentHash,
                    uris,
                },
                feeRateSatsPerKb: BigInt(import.meta.env.VITE_TX_FEE_RATE_SATS_PER_KB),
            }

            updateStep(TASK_PREPARE_TX, 'done')
            updateStep(TASK_WAIT_FOR_SIG, 'running')

            const createTokenSignRequest = createToken(createTokenArgs)
            const response = await signTransaction(createTokenSignRequest, { signal: getSignal() })

            updateStep(TASK_WAIT_FOR_SIG, 'done')
            updateStep(TASK_BROADCASTING, 'running')

            const [broadcastError, txid] = await broadcastTransaction({
                transactionHex: response.signedTransaction,
                network: import.meta.env.VITE_BCH_NETWORK,
                onProgress: (progress: string) => {
                    const task = genesisTaskList.find((item) => item.id === TASK_BROADCASTING)
                    const newLabel = task!.label?.replace(/\s*\(.*?\)/g, `(${progress})`)
                    updateStep(TASK_BROADCASTING, 'running', newLabel)
                },
            })

            if (broadcastError) {
                updateStep(TASK_BROADCASTING, 'failed')
                throw broadcastError
            }

            genesisBroadcast = true
            updateStep(TASK_BROADCASTING, 'done')
            await db.setRegistryPublished(authbase, contentHash)

            updateStep(TASK_WAITING_PROPAGATION, 'running')
            await liveTxStore.waitForTransactionWithFallback(txid)

            // The new authhead sits in the AuthGuard contract at output 0. Wait on the electrum host
            // the authhead scan reads from, otherwise the refresh below races the output.
            await waitForAuthheadVisible({
                authkeyCategory: authkeyTokenId,
                authheadId: `${txid}:0`,
                network: import.meta.env.VITE_BCH_NETWORK,
            })

            updateStep(TASK_WAITING_PROPAGATION, 'done')
            updateStep(TASK_REFRESH_UTXOS, 'done')

            await db.saveActivity({
                event: options.activityMessage ?? options.successMessage,
                txid,
                status: 'success',
            })

            await loadAuthkeys(wallet.value, true)
            triggerRef(wallet)

            if (options.tierMinters?.length) {
                updateStep(TASK_CREATE_TIERS, 'running')

                // The genesis authkey sits at output 1; use the freshly scanned wallet row so the
                // signer knows its derivation path.
                const authkey = (authkeys.value as UtxoWithPath[]).find((utxo) =>
                    utxo.txid === txid &&
                    utxo.vout === 1 &&
                    utxo.token?.category === authkeyTokenId &&
                    utxo.token.nft?.commitment === '00'
                )
                if (!authkey) throw new Error(t('createTokenFlow.missingTierAuthkey'))

                const authhead = (await getLockedAuthheadUtxos([authkey], `${txid}:0` as AuthheadId))[0]
                if (!authhead) throw new Error(t('createTokenFlow.missingTierAuthhead'))

                await wallet.value.sync()
                triggerRef(wallet)

                const tierRequest = createTierMinters({
                    authhead,
                    tierMinters: options.tierMinters,
                    funderUtxos: (wallet.value.utxos || []) as UtxoWithPath[],
                    changeRecipientAddress: wallet.value.getDepositAddress(0),
                    network: import.meta.env.VITE_BCH_NETWORK as any,
                    userPrompt: t('createTokenFlow.createTiersPrompt'),
                })

                const tierResponse = await signTransaction(tierRequest, { signal: getSignal() })
                const [tierError, tierTxid] = await broadcastTransaction({
                    transactionHex: tierResponse.signedTransaction,
                    network: import.meta.env.VITE_BCH_NETWORK,
                })
                if (tierError) throw tierError

                await liveTxStore.waitForTransactionWithFallback(tierTxid)
                await waitForAuthheadVisible({
                    authkeyCategory: authkeyTokenId,
                    authheadId: `${tierTxid}:0`,
                    network: import.meta.env.VITE_BCH_NETWORK,
                })
                await loadAuthkeys(wallet.value, true)
                triggerRef(wallet)

                await db.saveActivity({
                    event: t('createTokenFlow.tiersActivity'),
                    txid: tierTxid,
                    status: 'success',
                })

                updateStep(TASK_CREATE_TIERS, 'done')
            }

            stopLoader(1000)

            $q.dialog({
                component: TransactionStatusDialog,
                componentProps: {
                    statusType: 'success',
                    statusText: options.successMessage,
                    txid,
                },
            }).onOk(() => {
                if (options.onSuccess) {
                    options.onSuccess(txid)
                    return
                }
                router.push({ name: 'managed-tokens' })
            })
        } catch (error: any) {
            if (error?.name === 'AbortError') {
                stopLoader(4000)
                return
            }

            stopLoader(4000)

            if (contentHash && !genesisBroadcast) {
                await db.registry.where('contentHash').equals(contentHash).delete()
            }

            $q.notify({
                type: 'Error',
                message: genesisBroadcast
                    ? t('createTokenFlow.tierTransactionError', { error: error?.message ?? error })
                    : t('createTokenFlow.transactionError', { error: error?.message ?? error }),
            })
        }
    }

    // Keep the local UTXO lists in step with the wallet, mirroring the previous page-level watchers.
    watch(() => wallet.value?.ready, (ready, previous) => {
        if (ready !== previous) refreshFromWallet()
    })

    // Background syncs publish without poking the wallet ref, so re-read on this tick as well.
    watch(utxosVersion, refreshFromWallet)

    watch(existingVaultOptions, (options) => {
        if (options.length === 0) return

        const selected = authKeySelected.value
        const match = options.find((option) => {
            const utxo = option.value as Utxo
            return utxo.txid === selected?.txid && utxo.vout === selected?.vout
        })

        if (match) {
            // Refresh the reference so the select keeps showing the choice after a wallet sync.
            authKeySelected.value = match.value as Utxo
            return
        }

        initializeDefaultAuthKey()
    })

    return {
        authguardState,
        authkeys,
        genesisInputs,
        authKeySelected,
        tokenCategory,
        authKeyNftCategory,
        existingVaultOptions,
        isAuthguardStepDone,
        syncWallet,
        onGenerateGenesisInput,
        onSubmit,
    }
}
