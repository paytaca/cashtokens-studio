import { binToHex, encodeTransaction } from 'bitauth-libauth-v3'
import { ColdConnectError } from './errors'
import {
  decodePsbtTransaction,
  mapFind,
  parsePsbtBase64,
  PSBT_IN,
  serializePsbtBase64
} from './psbt-v145'
import type { PsbtMap } from './types'

interface MergeEntryResult {
  addedPartialSignatures: number
}

const bytesEqual = (left: Uint8Array, right: Uint8Array): boolean =>
  left.length === right.length && left.every((byte, index) => byte === right[index])

const unsignedTxFingerprint = (psbtBase64: string): string => {
  try {
    return binToHex(encodeTransaction(decodePsbtTransaction(parsePsbtBase64(psbtBase64))))
  } catch (error) {
    throw new ColdConnectError(
      'invalid_psbt',
      error instanceof Error ? error.message : String(error)
    )
  }
}

const mergeInputMap = (base: PsbtMap, incoming: PsbtMap, inputIndex: number): MergeEntryResult => {
  let addedPartialSignatures = 0

  const incomingFinal = mapFind(incoming, PSBT_IN.finalScriptSig)?.value
  if (incomingFinal && incomingFinal.length > 0) {
    const existingFinal = mapFind(base, PSBT_IN.finalScriptSig)?.value
    if (existingFinal && existingFinal.length > 0) {
      if (!bytesEqual(existingFinal, incomingFinal)) {
        throw new ColdConnectError(
          'invalid_psbt',
          `Input #${inputIndex + 1} has conflicting final script signatures`
        )
      }
    } else {
      base.entries = base.entries.filter((entry) => entry.key[0] !== PSBT_IN.finalScriptSig)
      base.entries.push({ key: Uint8Array.from([PSBT_IN.finalScriptSig]), value: incomingFinal.slice() })
      // A final scriptSig supersedes partial signatures for this input.
      base.entries = base.entries.filter((entry) => entry.key[0] !== PSBT_IN.partialSig)
    }
  }

  const baseHasFinal = (mapFind(base, PSBT_IN.finalScriptSig)?.value.length ?? 0) > 0
  const incomingPartialEntries = incoming.entries.filter((entry) => entry.key[0] === PSBT_IN.partialSig)
  if (baseHasFinal) return { addedPartialSignatures }

  for (const entry of incomingPartialEntries) {
    const keyHex = binToHex(entry.key)
    const existing = base.entries.find((candidate) => binToHex(candidate.key) === keyHex)
    if (existing) {
      if (!bytesEqual(existing.value, entry.value)) {
        throw new ColdConnectError(
          'invalid_signature',
          `Input #${inputIndex + 1} has conflicting partial signatures for the same public key`
        )
      }
      continue
    }
    base.entries.push({ key: entry.key.slice(), value: entry.value.slice() })
    addedPartialSignatures++
  }

  return { addedPartialSignatures }
}

export interface MergePartialPsbtsParams {
  basePsbtBase64: string
  incomingPsbtBase64: string
}

export interface MergePartialPsbtsResult {
  psbtBase64: string
  addedPartialSignatures: number
}

/**
 * Combines partial signatures and finalized inputs from two PSBTs for the same unsigned
 * transaction. Conflicting signatures from the same key are rejected rather than overwritten.
 */
export const mergePartialPsbts = (params: MergePartialPsbtsParams): MergePartialPsbtsResult => {
  const baseFingerprint = unsignedTxFingerprint(params.basePsbtBase64)
  const incomingFingerprint = unsignedTxFingerprint(params.incomingPsbtBase64)
  if (baseFingerprint !== incomingFingerprint) {
    throw new ColdConnectError(
      'invalid_psbt',
      'The scanned PSBT does not match the transaction being signed'
    )
  }

  let base
  let incoming
  try {
    base = parsePsbtBase64(params.basePsbtBase64)
    incoming = parsePsbtBase64(params.incomingPsbtBase64)
  } catch (error) {
    throw new ColdConnectError(
      'invalid_psbt',
      error instanceof Error ? error.message : String(error)
    )
  }

  if (base.inputs.length !== incoming.inputs.length) {
    throw new ColdConnectError('invalid_psbt', 'The PSBTs have different input counts')
  }

  let addedPartialSignatures = 0
  base.inputs.forEach((baseInput, index) => {
    const merged = mergeInputMap(baseInput, incoming.inputs[index]!, index)
    addedPartialSignatures += merged.addedPartialSignatures
  })

  return {
    psbtBase64: serializePsbtBase64(base),
    addedPartialSignatures
  }
}
