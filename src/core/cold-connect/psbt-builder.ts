import {
  binToHex,
  decodeHdPublicKey,
  decodeTransaction,
  encodeHdPublicKeyPayload,
  encodeTokenPrefix,
  hashTransaction,
  hexToBin,
  type Output,
  type TransactionCommon
} from 'bitauth-libauth-v3'
import { ColdConnectError } from './errors'
import { deriveDescriptorAddress } from './multisig'
import {
  concatBytes,
  encodeBip32DerivationValue,
  encodeDerivationPath,
  makeKey,
  makeProprietaryKey,
  mapSet,
  PSBT_GLOBAL,
  PSBT_IN,
  PSBT_OUT,
  serializePsbtBase64,
  writeCompactSize,
  writeUint32LE,
  writeUint64LE
} from './psbt-v145'
import type { ColdConnectDescriptor, PsbtEntry, PsbtMap, RawPsbt } from './types'

export interface BuildPsbtV145Params {
  descriptor: ColdConnectDescriptor
  transactionHex: string
  previousTransactions: Record<string, string>
  inputPaths?: Array<[number, string, number]>
  origin?: string
  purpose?: string
}

const utf8 = (value: string) => new TextEncoder().encode(value)

const addProprietaryField = (
  map: PsbtMap,
  identifier: string,
  subtype: number,
  subKeyData: string,
  value: string
) => {
  mapSet(
    map,
    makeProprietaryKey(identifier, subtype, subKeyData),
    utf8(value)
  )
}

const addressPathFromInput = (
  descriptor: ColdConnectDescriptor,
  inputIndex: number,
  sourceLockingBytecode: Uint8Array,
  inputPaths?: Array<[number, string, number]>
): { branch: 0 | 1; index: number } => {
  const explicit = inputPaths?.find((entry) => entry[0] === inputIndex)
  if (explicit) {
    const pathName = explicit[1]
    const branch = pathName === 'receive' ? 0 : pathName === 'change' ? 1 : undefined
    if (branch !== undefined && Number.isInteger(explicit[2]) && explicit[2] >= 0) {
      try {
        const derived = deriveDescriptorAddress(descriptor, branch as 0 | 1, explicit[2])
        if (binToHex(derived.lockingBytecode) === binToHex(sourceLockingBytecode)) {
          return { branch: branch as 0 | 1, index: explicit[2] }
        }
      } catch {
        // Fall through to address matching.
      }
    }
  }

  for (const branch of [0, 1] as const) {
    for (let index = 0; index < 40; index++) {
      try {
        const derived = deriveDescriptorAddress(descriptor, branch, index)
        if (binToHex(derived.lockingBytecode) === binToHex(sourceLockingBytecode)) {
          return { branch, index }
        }
      } catch {
        // Unsupported index derivation: ignore and continue.
      }
    }
  }

  throw new ColdConnectError('unsupported_input', `Input #${inputIndex + 1} does not belong to this descriptor`)
}

const addBip32Derivations = (
  map: PsbtMap,
  mapType: number,
  descriptor: ColdConnectDescriptor,
  branch: 0 | 1,
  index: number
) => {
  for (const signer of descriptor.signers) {
    const derived = deriveDescriptorAddress(descriptor, branch, index)
    const signerIndex = descriptor.signers.indexOf(signer)
    const publicKey = derived.publicKeys[signerIndex]!
    const fullPath = `${signer.path}/${branch}/${index}`
    mapSet(
      map,
      makeKey(mapType, publicKey),
      encodeBip32DerivationValue(signer.masterFingerprint, fullPath)
    )
  }
}

const findChangePath = (
  descriptor: ColdConnectDescriptor,
  outputLockingBytecode: Uint8Array
): { branch: 0 | 1; index: number } | null => {
  const target = binToHex(outputLockingBytecode)
  for (const branch of [0, 1] as const) {
    for (let index = 0; index < 40; index++) {
      const derived = deriveDescriptorAddress(descriptor, branch, index)
      if (binToHex(derived.lockingBytecode) === target) return { branch, index }
    }
  }
  return null
}

const buildGlobalMap = (
  descriptor: ColdConnectDescriptor,
  tx: TransactionCommon,
  transactionHex: string,
  origin?: string,
  purpose?: string
): PsbtMap => {
  const map: PsbtMap = { entries: [] }
  mapSet(map, makeKey(PSBT_GLOBAL.unsignedTx), hexToBin(transactionHex))
  mapSet(map, makeKey(PSBT_GLOBAL.txVersion), writeUint32LE(tx.version))
  mapSet(map, makeKey(PSBT_GLOBAL.fallbackLocktime), writeUint32LE(tx.locktime))
  mapSet(map, makeKey(PSBT_GLOBAL.inputCount), writeCompactSize(tx.inputs.length))
  mapSet(map, makeKey(PSBT_GLOBAL.outputCount), writeCompactSize(tx.outputs.length))
  mapSet(map, makeKey(PSBT_GLOBAL.version), writeUint32LE(145))

  for (const signer of descriptor.signers) {
    const decoded = decodeHdPublicKey(signer.xpub)
    if (typeof decoded === 'string') throw new ColdConnectError('invalid_xpub', decoded)
    const payload = encodeHdPublicKeyPayload(decoded)
    const value = concatBytes(
      hexToBin(signer.masterFingerprint.padStart(8, '0')),
      encodeDerivationPath(signer.path)
    )
    mapSet(map, makeKey(PSBT_GLOBAL.xpub, payload), value)
  }

  addProprietaryField(map, 'paytaca', 1, 'origin', origin ?? 'CashTokens Studio')
  addProprietaryField(map, 'paytaca', 2, 'purpose', purpose ?? 'cold-connect')
  addProprietaryField(map, 'paytaca', 3, 'network', descriptor.network)
  addProprietaryField(map, 'paytaca', 4, 'creator', 'CashTokens Studio')
  addProprietaryField(map, 'metadata', 1, 'origin', origin ?? 'CashTokens Studio')
  addProprietaryField(map, 'metadata', 2, 'purpose', purpose ?? 'cold-connect')
  addProprietaryField(map, 'metadata', 3, 'network', descriptor.network)
  addProprietaryField(map, 'metadata', 4, 'creator', 'CashTokens Studio')
  return map
}

export const buildPsbtV145 = (params: BuildPsbtV145Params): { psbt: RawPsbt; psbtBase64: string } => {
  const { descriptor, transactionHex, previousTransactions, inputPaths } = params
  const txBytes = hexToBin(transactionHex.trim())
  const decoded = decodeTransaction(txBytes)
  if (typeof decoded === 'string') throw new ColdConnectError('invalid_psbt', decoded)
  const tx = decoded

  const global = buildGlobalMap(descriptor, tx, transactionHex, params.origin, params.purpose)
  const inputs: PsbtMap[] = []
  const sourceOutputs: Output[] = []

  tx.inputs.forEach((input, index) => {
    const txid = binToHex(input.outpointTransactionHash)
    const prevTxHex = previousTransactions[txid]
    if (!prevTxHex) throw new ColdConnectError('missing_prev_tx', `Missing previous transaction for ${txid}`)
    const prevRaw = hexToBin(prevTxHex.trim())
    if (hashTransaction(prevRaw).toLowerCase() !== txid.toLowerCase()) {
      throw new ColdConnectError('missing_prev_tx', `Previous transaction hash does not match ${txid}`)
    }
    const prevTx = decodeTransaction(prevRaw)
    if (typeof prevTx === 'string') throw new ColdConnectError('missing_prev_tx', prevTx)
    const sourceOutput = prevTx.outputs[input.outpointIndex]
    if (!sourceOutput) throw new ColdConnectError('missing_prev_tx', `Missing previous output ${txid}:${input.outpointIndex}`)
    sourceOutputs.push(sourceOutput)

    const path = addressPathFromInput(descriptor, index, sourceOutput.lockingBytecode, inputPaths)
    const derived = deriveDescriptorAddress(descriptor, path.branch, path.index)
    const inputMap: PsbtMap = { entries: [] }

    mapSet(inputMap, makeKey(PSBT_IN.nonWitnessUtxo), prevRaw)
    mapSet(inputMap, makeKey(PSBT_IN.previousTxid), input.outpointTransactionHash)
    mapSet(inputMap, makeKey(PSBT_IN.outputIndex), writeUint32LE(input.outpointIndex))
    mapSet(inputMap, makeKey(PSBT_IN.sequence), writeUint32LE(input.sequenceNumber))
    const sighash = descriptor.scriptType === 'sh-multisig' ? 0x41 : 0x61
    mapSet(inputMap, makeKey(PSBT_IN.sighashType), writeUint32LE(sighash))
    if (derived.redeemScript) {
      mapSet(inputMap, makeKey(PSBT_IN.redeemScript), derived.redeemScript)
    }
    addBip32Derivations(inputMap, PSBT_IN.bip32Derivation, descriptor, path.branch, path.index)
    inputs.push(inputMap)
  })

  const outputs: PsbtMap[] = []
  tx.outputs.forEach((output) => {
    const outputMap: PsbtMap = { entries: [] }
    mapSet(outputMap, makeKey(PSBT_OUT.amount), writeUint64LE(output.valueSatoshis))
    mapSet(outputMap, makeKey(PSBT_OUT.script), output.lockingBytecode)
    if (output.token) {
      mapSet(outputMap, makeKey(PSBT_OUT.cashToken), encodeTokenPrefix(output.token))
    }

    const changePath = findChangePath(descriptor, output.lockingBytecode)
    if (changePath) {
      const derived = deriveDescriptorAddress(descriptor, changePath.branch, changePath.index)
      if (derived.redeemScript) mapSet(outputMap, makeKey(PSBT_OUT.redeemScript), derived.redeemScript)
      addBip32Derivations(
        outputMap,
        PSBT_OUT.bip32Derivation,
        descriptor,
        changePath.branch,
        changePath.index
      )
    }
    outputs.push(outputMap)
  })

  const psbt: RawPsbt = {
    global,
    inputs,
    outputs,
    // Match paytaca-app's serializer so its parser reads our PSBT without changes.
    inputSectionPadding: true
  }
  return {
    psbt,
    psbtBase64: serializePsbtBase64(psbt)
  }
}
