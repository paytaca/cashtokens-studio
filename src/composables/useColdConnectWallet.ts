import { computed, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SignTransactionRequest } from '@wizardconnect/core'
import {
  ColdConnectError,
  PsbtUrCollector,
  decodePsbtPayload,
  decodeUrToBytes,
  mergePartialPsbts,
  parseColdConnectDescriptor,
  type ColdConnectDescriptor,
  type ColdConnectErrorCode,
  type CoreResult,
  type PsbtSummary,
  type SignedPsbtValidation
} from 'src/core/cold-connect'
import { ColdConnectExternalWallet } from 'src/core/wallet/cold-connect'
import { prepareColdConnectPsbt, validateColdConnectSignedPsbt } from 'src/services/cold-connect'
import { toProvisionalTxid } from 'src/core/activity'
import { db } from 'src/core/client-db'
import { useAuthguardStore } from 'src/stores/authguard'
import { useWalletStore } from 'src/stores/wallet'

export type ColdConnectState = 'idle' | 'connecting' | 'restoring' | 'connected'
export type ColdConnectDialogPhase = 'preparing' | 'display' | 'scanning' | 'validating' | 'partial' | 'error'

export interface ColdConnectUiError {
  code: ColdConnectErrorCode
  detail?: string
}

export interface ColdConnectScanProgress {
  seenParts: number
  totalParts: number
  percent: number
}

type SignResult = { signedTransaction: string; txid?: string }

interface PendingSigning {
  resolve: (result: SignResult) => void
  reject: (error: unknown) => void
  descriptor: ColdConnectDescriptor
  request: SignTransactionRequest
  psbtBase64: string
  activityId?: number
  cleanupAbort?: () => void
}

const network = (import.meta.env.VITE_BCH_NETWORK as 'chipnet' | 'mainnet' | 'testnet') || 'mainnet'

const createAbortError = (): Error => {
  const error = new Error('Signing was cancelled')
  error.name = 'AbortError'
  return error
}

const wallet = shallowRef<ColdConnectExternalWallet>()
const state = ref<ColdConnectState>('idle')

const dialogShow = ref(false)
const dialogPhase = ref<ColdConnectDialogPhase>('display')
const activePsbtBase64 = ref<string | null>(null)
const activeSummary = ref<PsbtSummary | null>(null)
const partialPsbtBase64 = ref<string | null>(null)
const partialInfo = ref<SignedPsbtValidation | null>(null)
const errorInfo = ref<ColdConnectUiError | null>(null)
const scanProgress = ref<ColdConnectScanProgress>({ seenParts: 0, totalParts: 0, percent: 0 })
const completedTxid = ref<string | null>(null)

let pendingSigning: PendingSigning | null = null
let collector: PsbtUrCollector | null = null

const resetDialogState = () => {
  dialogPhase.value = 'display'
  activePsbtBase64.value = null
  activeSummary.value = null
  partialPsbtBase64.value = null
  partialInfo.value = null
  errorInfo.value = null
  scanProgress.value = { seenParts: 0, totalParts: 0, percent: 0 }
  completedTxid.value = null
  collector = null
}

const resetWallet = () => {
  wallet.value = undefined
  state.value = 'idle'
  triggerRef(wallet)
}

const rejectPending = (error: unknown) => {
  if (!pendingSigning) return
  const pending = pendingSigning
  pendingSigning = null
  pending.cleanupAbort?.()
  pending.reject(error)
}

interface DescriptorInputOptions {
  convertMainnetXpubToTestnet?: boolean
}

const decodeDescriptorInput = (
  raw: string,
  expectedNetwork = network,
  options: DescriptorInputOptions = {}
): CoreResult<ColdConnectDescriptor> => {
  try {
    let text = raw.trim()
    if (/^ur:/i.test(text)) {
      const decoded = decodeUrToBytes(text)
      text = new TextDecoder().decode(decoded.bytes)
    }
    return parseColdConnectDescriptor(text, {
      expectedNetwork,
      convertMainnetXpubToTestnet: options.convertMainnetXpubToTestnet === true
    })
  } catch (error) {
    if (error instanceof ColdConnectError) {
      return { success: false, code: error.code, detail: error.detail }
    }
    return {
      success: false,
      code: 'invalid_bsms',
      detail: error instanceof Error ? error.message : String(error)
    }
  }
}

export const inspectColdConnectInput = (raw: string, expectedNetwork = network) =>
  decodeDescriptorInput(raw, expectedNetwork, {
    convertMainnetXpubToTestnet: expectedNetwork === 'chipnet'
  })

export const useColdConnectWallet = () => {
  const { t } = useI18n()
  const walletStore = useWalletStore()
  const authguardStore = useAuthguardStore()

  const walletName = computed(() => t('coldConnect.walletName'))
  const isConnecting = computed(() => state.value === 'connecting' || state.value === 'restoring')
  const walletIsReady = computed(() => Boolean(wallet.value?.ready))
  const activeDescriptor = computed<ColdConnectDescriptor | null>(
    () => wallet.value?.getDescriptor() ?? null
  )

  const parseDescriptorOrThrow = (
    raw: string,
    options: DescriptorInputOptions = {}
  ): ColdConnectDescriptor => {
    const result = decodeDescriptorInput(raw, network, options)
    if (!result.success) throw new ColdConnectError(result.code, result.detail)
    return result.value
  }

  const connectFromDescriptor = async (
    input: string | ColdConnectDescriptor,
    options: DescriptorInputOptions = {}
  ) => {
    const descriptor = typeof input === 'string' ? parseDescriptorOrThrow(input, options) : input
    state.value = 'connecting'
    try {
      const nextWallet = new ColdConnectExternalWallet({ descriptor })
      nextWallet.initializing = true
      wallet.value = nextWallet
      triggerRef(wallet)
      await nextWallet.initialize()
      nextWallet.initializing = false
      wallet.value = nextWallet
      state.value = 'connected'
      triggerRef(wallet)
      authguardStore.resetWalletScopedState()
      walletStore.setColdConnectDescriptor(descriptor)
      return descriptor
    } catch (error) {
      resetWallet()
      throw error
    }
  }

  const restore = async () => {
    walletStore.hydrate()
    if (walletStore.connectionType !== 'coldconnect' || state.value === 'connected') return
    const stored = walletStore.coldConnectDescriptor
    if (!stored) {
      walletStore.clearConnection()
      return
    }
    state.value = 'restoring'
    try {
      const raw = stored.raw ?? stored.descriptor
      const parsed = parseDescriptorOrThrow(raw)
      const descriptor: ColdConnectDescriptor = stored.convertedFromMainnetXpub
        ? { ...parsed, convertedFromMainnetXpub: true }
        : parsed
      const nextWallet = new ColdConnectExternalWallet({ descriptor })
      nextWallet.initializing = true
      wallet.value = nextWallet
      triggerRef(wallet)
      await nextWallet.initialize()
      nextWallet.initializing = false
      wallet.value = nextWallet
      state.value = 'connected'
      triggerRef(wallet)
      authguardStore.resetWalletScopedState()
      walletStore.setColdConnectDescriptor(descriptor)
    } catch (error) {
      resetWallet()
      walletStore.clearConnection()
      throw error
    }
  }

  const disconnect = async () => {
    if (pendingSigning) {
      cancelSigning()
    }
    resetWallet()
    authguardStore.resetWalletScopedState()
    walletStore.clearConnection()
  }

  const cancelSigning = () => {
    if (pendingSigning) {
      rejectPending(createAbortError())
    }
    resetDialogState()
    dialogShow.value = false
    triggerRef(wallet)
  }

  const beginScanning = () => {
    if (!pendingSigning) return
    collector = new PsbtUrCollector()
    errorInfo.value = null
    // Keep any accumulated partial PSBT so co-signers can continue adding signatures.
    scanProgress.value = { seenParts: 0, totalParts: 0, percent: 0 }
    dialogPhase.value = 'scanning'
    triggerRef(wallet)
  }

  const backToQr = () => {
    if (!pendingSigning) return
    collector = null
    errorInfo.value = null
    partialInfo.value = null
    partialPsbtBase64.value = null
    scanProgress.value = { seenParts: 0, totalParts: 0, percent: 0 }
    dialogPhase.value = 'display'
    triggerRef(wallet)
  }

  const persistPendingActivity = async (pending: PendingSigning, psbtBase64: string, unsignedTxid: string) => {
    const userPrompt = (
      pending.request.transaction as unknown as { userPrompt?: string } | undefined
    )?.userPrompt?.trim()
    try {
      pending.activityId = await db.saveActivity({
        event: userPrompt || t('coldConnect.signing.unsignedActivityEvent'),
        txid: toProvisionalTxid(unsignedTxid),
        status: 'pending',
        psbtBase64,
        descriptor: pending.descriptor
      })
    } catch (error) {
      console.error('Failed to save pending PSBT activity:', error)
    }
  }

  const persistSignedActivity = async (
    pending: PendingSigning,
    psbtBase64: string,
    signedTransactionHex: string,
    finalTxid: string | undefined
  ) => {
    if (pending.activityId === undefined) return
    try {
      await db.updateActivity(pending.activityId, {
        psbtBase64,
        signedTransactionHex,
        ...(finalTxid ? { finalTxid } : {}),
        status: 'pending'
      })
    } catch (error) {
      console.error('Failed to save signed PSBT activity:', error)
    }
  }

  const persistPartialActivity = async (pending: PendingSigning, psbtBase64: string) => {
    if (pending.activityId === undefined) return
    try {
      await db.updateActivity(pending.activityId, { psbtBase64, status: 'pending' })
    } catch (error) {
      console.error('Failed to save partial PSBT activity:', error)
    }
  }

  const handleScannedPsbt = async (psbtBase64: string) => {
    const pending = pendingSigning
    if (!pending) return
    dialogPhase.value = 'validating'
    errorInfo.value = null
    triggerRef(wallet)
    try {
      let effectivePsbtBase64 = psbtBase64
      let validation = validateColdConnectSignedPsbt({ psbtBase64, descriptor: pending.descriptor })

      if (!validation.complete && partialPsbtBase64.value && partialPsbtBase64.value !== psbtBase64) {
        const merged = mergePartialPsbts({
          basePsbtBase64: partialPsbtBase64.value,
          incomingPsbtBase64: psbtBase64
        })
        effectivePsbtBase64 = merged.psbtBase64
        validation = validateColdConnectSignedPsbt({
          psbtBase64: merged.psbtBase64,
          descriptor: pending.descriptor
        })
      }

      activeSummary.value = validation.summary
      if (validation.complete && validation.rawTransactionHex) {
        await persistSignedActivity(
          pending,
          effectivePsbtBase64,
          validation.rawTransactionHex,
          validation.txid
        )
        if (pendingSigning !== pending) return
        pendingSigning = null
        pending.cleanupAbort?.()
        dialogShow.value = false
        resetDialogState()
        completedTxid.value = validation.txid ?? null
        pending.resolve({
          signedTransaction: validation.rawTransactionHex,
          txid: validation.txid
        })
        triggerRef(wallet)
        return
      }
      partialInfo.value = validation
      partialPsbtBase64.value = validation.partiallySignedPsbtBase64 ?? effectivePsbtBase64
      await persistPartialActivity(pending, partialPsbtBase64.value)
      if (pendingSigning !== pending) return
      dialogPhase.value = 'partial'
      triggerRef(wallet)
    } catch (error) {
      if (pendingSigning !== pending) return
      if (error instanceof ColdConnectError) {
        errorInfo.value = { code: error.code, detail: error.detail }
      } else {
        errorInfo.value = {
          code: 'unknown_error',
          detail: error instanceof Error ? error.message : String(error)
        }
      }
      dialogPhase.value = 'error'
      triggerRef(wallet)
    }
  }

  const handleScanFrame = (raw: string) => {
    if (dialogPhase.value !== 'scanning' || !collector) return
    const result = collector.receive(raw)
    scanProgress.value = {
      seenParts: result.seenParts,
      totalParts: result.totalParts,
      percent: result.percent
    }
    if (result.error) {
      errorInfo.value = { code: 'invalid_payload', detail: result.error }
      dialogPhase.value = 'error'
      triggerRef(wallet)
      return
    }
    triggerRef(wallet)
    if (result.complete) {
      try {
        const psbtBase64 = collector.resultPsbtBase64()
        collector = null
        void handleScannedPsbt(psbtBase64)
      } catch (error) {
        errorInfo.value = {
          code: error instanceof ColdConnectError ? error.code : 'invalid_psbt',
          detail: error instanceof Error ? error.message : String(error)
        }
        dialogPhase.value = 'error'
        triggerRef(wallet)
      }
    }
  }

  const handlePastedPayload = (raw: string) => {
    if (!pendingSigning) return
    try {
      const decoded = decodePsbtPayload(raw)
      collector = null
      void handleScannedPsbt(decoded.psbtBase64)
    } catch (error) {
      errorInfo.value = {
        code: error instanceof ColdConnectError ? error.code : 'invalid_payload',
        detail: error instanceof Error ? error.message : String(error)
      }
      dialogPhase.value = 'error'
      triggerRef(wallet)
    }
  }

  const preparePending = (pending: PendingSigning) => {
    pending.psbtBase64 = ''
    activePsbtBase64.value = null
    activeSummary.value = null
    partialPsbtBase64.value = null
    partialInfo.value = null
    errorInfo.value = null
    scanProgress.value = { seenParts: 0, totalParts: 0, percent: 0 }
    collector = null
    dialogPhase.value = 'preparing'
    dialogShow.value = true
    triggerRef(wallet)

    prepareColdConnectPsbt({ request: pending.request, descriptor: pending.descriptor })
      .then(async ({ psbtBase64, summary, unsignedTxid }) => {
        if (pendingSigning !== pending) return
        pending.psbtBase64 = psbtBase64
        activePsbtBase64.value = psbtBase64
        activeSummary.value = summary
        await persistPendingActivity(pending, psbtBase64, unsignedTxid)
        if (pendingSigning !== pending) return
        dialogPhase.value = 'display'
        triggerRef(wallet)
      })
      .catch((error) => {
        if (pendingSigning !== pending) return
        errorInfo.value =
          error instanceof ColdConnectError
            ? { code: error.code, detail: error.detail }
            : {
                code: 'unknown_error',
                detail: error instanceof Error ? error.message : String(error)
              }
        dialogPhase.value = 'error'
        triggerRef(wallet)
      })
  }

  const retryScan = () => {
    if (!pendingSigning) return
    if (!pendingSigning.psbtBase64) {
      preparePending(pendingSigning)
      return
    }
    beginScanning()
  }

  const signTransaction = (
    request: SignTransactionRequest,
    options?: { signal?: AbortSignal }
  ): Promise<SignResult> => {
    if (!wallet.value?.ready || state.value !== 'connected') {
      return Promise.reject(new ColdConnectError('unknown_error', 'Cold Connect wallet is not ready'))
    }
    if (pendingSigning) {
      rejectPending(new ColdConnectError('unknown_error', 'A previous signing request was replaced'))
      resetDialogState()
    }
    if (options?.signal?.aborted) {
      return Promise.reject(createAbortError())
    }

    const descriptor = wallet.value.getDescriptor()
    return new Promise<SignResult>((resolve, reject) => {
      const pending: PendingSigning = {
        resolve,
        reject,
        descriptor,
        request,
        psbtBase64: ''
      }
      if (options?.signal) {
        const onAbort = () => cancelSigning()
        options.signal.addEventListener('abort', onAbort, { once: true })
        pending.cleanupAbort = () => options.signal?.removeEventListener('abort', onAbort)
      }
      pendingSigning = pending
      resetDialogState()
      preparePending(pending)
    })
  }

  const closeSigningDialog = () => {
    if (dialogPhase.value === 'partial') return
    cancelSigning()
  }

  return {
    wallet,
    state,
    walletIsReady,
    isConnecting,
    walletName,
    activeDescriptor,
    dialogShow,
    dialogPhase,
    activePsbtBase64,
    activeSummary,
    partialPsbtBase64,
    partialInfo,
    errorInfo,
    scanProgress,
    completedTxid,
    inspectInput: inspectColdConnectInput,
    connectFromDescriptor,
    restore,
    disconnect,
    signTransaction,
    beginScanning,
    backToQr,
    handleScanFrame,
    handlePastedPayload,
    retryScan,
    closeSigningDialog,
    cancelSigning
  }
}

// Keeps the helper exported for tests and non-component callers.
export { decodeDescriptorInput as decodeColdConnectDescriptorInput }
