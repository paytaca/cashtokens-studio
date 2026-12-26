import {
  binToHex,
  decodeTransaction,
  encodeTransaction,
  generateSigningSerializationBch,
  hash160,
  hash256,
  hashTransaction,
  readTokenPrefix,
  secp256k1,
  type CompilationContextBch,
  type Output,
  type TransactionCommon
} from 'bitauth-libauth-v3'
import { ColdConnectError } from './errors'
import {
  bytesEqual as bytesEqualMultisig,
  deriveDescriptorAddress,
  derivePublicKey,
  lockingBytecodeToAddress,
  parseMultisigRedeemScript,
  p2pkhLockingBytecode
} from './multisig'
import {
  decodePsbtTransaction,
  getPsbtVersion,
  keyData,
  mapFind,
  mapFindAll,
  parseDerivationEntry,
  parsePsbtBase64,
  PSBT_GLOBAL,
  PSBT_IN,
  PSBT_OUT,
  readUint32LE,
  type ParsedDerivation
} from './psbt-v145'
import type {
  ColdConnectDescriptor,
  InputSignatureStatus,
  PsbtInputSummary,
  PsbtMap,
  PsbtOutputSummary,
  PsbtSummary,
  RawPsbt,
  SignedPsbtValidation,
  TokenChangeSummary,
  TokenSummary
} from './types'

const BCH_SIGHASH_ALL_UTXOS_FORKID = 0x61
const BCH_SIGHASH_ALL_FORKID = 0x41

const tokenFromOutput = (output: Output): TokenSummary | undefined => {
  if (!output.token) return undefined
  const token = output.token
  return {
    category: binToHex(token.category),
    amount: BigInt(token.amount),
    ...(token.nft
      ? {
          nft: {
            capability: String(token.nft.capability),
            commitment: binToHex(token.nft.commitment)
          }
        }
      : {})
  }
}

const tokenFromMap = (map: PsbtMap): TokenSummary | undefined => {
  const entry = mapFind(map, PSBT_OUT.cashToken)
  if (!entry) return undefined
  try {
    const result = readTokenPrefix({ bin: entry.value, index: 0 })
    if (typeof result === 'string') return undefined
    const token = result.result.token
    if (!token) return undefined
    return {
      category: binToHex(token.category),
      amount: BigInt(token.amount),
      ...(token.nft
        ? {
            nft: {
              capability: String(token.nft.capability),
              commitment: binToHex(token.nft.commitment)
            }
          }
        : {})
    }
  } catch {
    return undefined
  }
}

const tokensEqual = (left: TokenSummary, right: TokenSummary): boolean => {
  if (left.category !== right.category || left.amount !== right.amount) return false
  if (!left.nft && !right.nft) return true
  if (!left.nft || !right.nft) return false
  return (
    String(left.nft.capability) === String(right.nft.capability) &&
    left.nft.commitment === right.nft.commitment
  )
}

const readUint64LEValue = (bytes: Uint8Array): bigint | null => {
  if (bytes.length < 8) return null
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(0, true)
}

const scriptInfo = (
  bytecode: Uint8Array,
  descriptor: ColdConnectDescriptor
): Pick<PsbtOutputSummary, 'address' | 'scriptType'> => {
  const isP2pkh =
    bytecode.length === 25 &&
    bytecode[0] === 0x76 &&
    bytecode[1] === 0xa9 &&
    bytecode[2] === 0x14 &&
    bytecode[23] === 0x88 &&
    bytecode[24] === 0xac
  const isP2sh = bytecode.length === 23 && bytecode[0] === 0xa9 && bytecode[1] === 0x14 && bytecode[22] === 0x87
  if (isP2pkh) return { address: lockingBytecodeToAddress(bytecode, descriptor.network), scriptType: 'p2pkh' }
  if (isP2sh) return { address: lockingBytecodeToAddress(bytecode, descriptor.network), scriptType: 'p2sh' }
  return { address: null, scriptType: 'nonstandard' }
}

interface ResolvedInputContext {
  map: PsbtMap
  sourceOutput: Output
  derivations: ParsedDerivation[]
  txid: string
  vout: number
  address: string | null
  token?: TokenSummary
  path: string | null
  owned: boolean
  requiredSignatures: number
  sighashType: number
  redeemScript?: Uint8Array
  multisig?: { m: number; n: number; publicKeys: Uint8Array[] }
  finalScriptSig?: Uint8Array
}

const matchesDescriptorSigner = (
  descriptor: ColdConnectDescriptor,
  derivation: ParsedDerivation
): boolean => {
  for (const signer of descriptor.signers) {
    if (signer.masterFingerprint !== '00000000' && derivation.fingerprint.toLowerCase() !== signer.masterFingerprint) {
      continue
    }
    const base = `${signer.path}/`
    if (!derivation.path.startsWith(base)) continue
    const relativePath = derivation.path.slice(base.length)
    try {
      const publicKey = derivePublicKey(signer.xpub, relativePath)
      if (bytesEqualMultisig(publicKey, derivation.pubkey)) return true
    } catch {
      // ignore malformed relative path
    }
  }
  return false
}

const relativeAddressPathFromDerivations = (
  descriptor: ColdConnectDescriptor,
  derivations: ParsedDerivation[]
): { branch: 0 | 1; index: number } | null => {
  for (const derivation of derivations) {
    if (!matchesDescriptorSigner(descriptor, derivation)) continue
    for (const signer of descriptor.signers) {
      const base = `${signer.path}/`
      if (!derivation.path.startsWith(base)) continue
      const relative = derivation.path.slice(base.length)
      const match = relative.match(/^([01])\/(\d+)$/)
      if (match) return { branch: Number(match[1]) as 0 | 1, index: Number(match[2]) }
    }
  }
  return null
}

const findDescriptorPathForScript = (
  descriptor: ColdConnectDescriptor,
  lockingBytecode: Uint8Array
): { branch: 0 | 1; index: number; path: string } | null => {
  const target = binToHex(lockingBytecode)
  for (const branch of [0, 1] as const) {
    for (let index = 0; index < 40; index++) {
      const derived = deriveDescriptorAddress(descriptor, branch, index)
      if (binToHex(derived.lockingBytecode) === target) {
        return { branch, index, path: `${descriptor.signers[0]!.path}/${branch}/${index}` }
      }
    }
  }
  return null
}

const resolveSourceOutput = (
  map: PsbtMap,
  txid: string,
  vout: number
): Output => {
  const prevEntry = mapFind(map, PSBT_IN.nonWitnessUtxo)
  if (!prevEntry) throw new ColdConnectError('missing_prev_tx', `Input ${txid}:${vout} has no previous transaction`)
  const decoded = decodeTransaction(prevEntry.value)
  if (typeof decoded === 'string') throw new ColdConnectError('missing_prev_tx', decoded)
  if (hashTransaction(prevEntry.value).toLowerCase() !== txid.toLowerCase()) {
    throw new ColdConnectError('missing_prev_tx', `Previous transaction does not match ${txid}`)
  }
  const output = decoded.outputs[vout]
  if (!output) throw new ColdConnectError('missing_prev_tx', `Previous transaction has no output ${vout}`)
  return output
}

const inspectPsbt = (psbt: RawPsbt, descriptor: ColdConnectDescriptor) => {
  const tx = decodePsbtTransaction(psbt)
  if (psbt.inputs.length !== tx.inputs.length || psbt.outputs.length !== tx.outputs.length) {
    throw new ColdConnectError('invalid_psbt', 'PSBT map counts do not match the unsigned transaction')
  }

  const resolvedInputs: ResolvedInputContext[] = tx.inputs.map((input, index) => {
    const map = psbt.inputs[index]!
    const txid = binToHex(input.outpointTransactionHash)
    const vout = input.outpointIndex
    const sourceOutput = resolveSourceOutput(map, txid, vout)
    const derivations = mapFindAll(map, PSBT_IN.bip32Derivation).map(parseDerivationEntry)
    const info = scriptInfo(sourceOutput.lockingBytecode, descriptor)
    const finalScriptEntry = mapFind(map, PSBT_IN.finalScriptSig)
    const finalScriptSig =
      finalScriptEntry && finalScriptEntry.value.length > 0 ? finalScriptEntry.value : undefined

    const matchedDescriptor = findDescriptorPathForScript(descriptor, sourceOutput.lockingBytecode)
    const path =
      derivations.find((derivation) => matchesDescriptorSigner(descriptor, derivation))?.path ??
      matchedDescriptor?.path ??
      null
    const owned =
      Boolean(path) &&
      (matchedDescriptor !== null || derivations.some((d) => matchesDescriptorSigner(descriptor, d)))

    let redeemScript: Uint8Array | undefined
    let multisig: { m: number; n: number; publicKeys: Uint8Array[] } | undefined
    if (info.scriptType === 'p2sh') {
      redeemScript = mapFind(map, PSBT_IN.redeemScript)?.value
      if (redeemScript) {
        const parsed = parseMultisigRedeemScript(redeemScript)
        if (parsed) multisig = parsed
      }
    }

    const requiredSignatures = owned
      ? info.scriptType === 'p2sh' && multisig
        ? multisig.m
        : info.scriptType === 'p2pkh'
          ? 1
          : descriptor.threshold
      : 0

    return {
      map,
      sourceOutput,
      derivations,
      txid,
      vout,
      address: info.address,
      token: tokenFromOutput(sourceOutput),
      path,
      owned,
      requiredSignatures,
      sighashType: info.scriptType === 'p2sh' ? BCH_SIGHASH_ALL_FORKID : BCH_SIGHASH_ALL_UTXOS_FORKID,
      redeemScript,
      multisig,
      finalScriptSig
    }
  })

  const inputSummaries: PsbtInputSummary[] = resolvedInputs.map((input, index) => ({
    index,
    txid: input.txid,
    vout: input.vout,
    valueSatoshis: input.sourceOutput.valueSatoshis,
    address: input.address,
    token: input.token,
    path: input.path,
    owned: input.owned,
    signatureCount: mapFindAll(input.map, PSBT_IN.partialSig).length,
    requiredSignatures: input.requiredSignatures
  }))

  const outputSummaries: PsbtOutputSummary[] = tx.outputs.map((output, index) => {
    const map = psbt.outputs[index]!
    const info = scriptInfo(output.lockingBytecode, descriptor)
    const derivations = mapFindAll(map, PSBT_OUT.bip32Derivation).map(parseDerivationEntry)
    const matchedPath = findDescriptorPathForScript(descriptor, output.lockingBytecode)
    const matchingDerivation = derivations.find((d) => matchesDescriptorSigner(descriptor, d))
    const isChange = Boolean(matchedPath) || Boolean(matchingDerivation)

    const amountEntry = mapFind(map, PSBT_OUT.amount)
    if (amountEntry) {
      const declaredAmount = readUint64LEValue(amountEntry.value)
      if (declaredAmount === null || declaredAmount !== output.valueSatoshis) {
        throw new ColdConnectError(
          'invalid_psbt',
          `Output #${index + 1} amount in the PSBT map does not match the transaction`
        )
      }
    }
    const scriptEntry = mapFind(map, PSBT_OUT.script)
    if (scriptEntry && binToHex(scriptEntry.value) !== binToHex(output.lockingBytecode)) {
      throw new ColdConnectError(
        'invalid_psbt',
        `Output #${index + 1} script in the PSBT map does not match the transaction`
      )
    }

    const outputToken = tokenFromOutput(output)
    const mapTokenEntry = mapFind(map, PSBT_OUT.cashToken)
    const mapToken = tokenFromMap(map)
    if (mapTokenEntry && !mapToken) {
      throw new ColdConnectError(
        'token_mismatch',
        `Output #${index + 1} has malformed CashTokens data in the PSBT map`
      )
    }
    if (mapToken && (!outputToken || !tokensEqual(mapToken, outputToken))) {
      throw new ColdConnectError(
        'token_mismatch',
        `Output #${index + 1} CashTokens data in the PSBT map does not match the transaction`
      )
    }
    const token = outputToken ?? mapToken
    return {
      index,
      address: info.address,
      scriptType: info.scriptType,
      lockingBytecode: binToHex(output.lockingBytecode),
      valueSatoshis: output.valueSatoshis,
      token,
      isChange,
      path: matchedPath?.path ?? matchingDerivation?.path
    }
  })

  const totalInputSatoshis = resolvedInputs.reduce((sum, input) => sum + input.sourceOutput.valueSatoshis, 0n)
  const totalOutputSatoshis = tx.outputs.reduce((sum, output) => sum + output.valueSatoshis, 0n)
  const feeSatoshis = totalInputSatoshis - totalOutputSatoshis

  const tokenMap = new Map<
    string,
    { inputAmount: bigint; outputAmount: bigint; nftInputs: number; nftOutputs: number }
  >()
  const ensure = (category: string) => {
    if (!tokenMap.has(category)) {
      tokenMap.set(category, { inputAmount: 0n, outputAmount: 0n, nftInputs: 0, nftOutputs: 0 })
    }
    return tokenMap.get(category)!
  }
  for (const input of resolvedInputs) {
    if (!input.token) continue
    const item = ensure(input.token.category)
    item.inputAmount += input.token.amount
    if (input.token.nft) item.nftInputs += 1
  }
  for (const output of outputSummaries) {
    if (!output.token) continue
    const item = ensure(output.token.category)
    item.outputAmount += output.token.amount
    if (output.token.nft) item.nftOutputs += 1
  }
  const tokenChanges: TokenChangeSummary[] = [...tokenMap.entries()].map(
    ([category, item]) => ({
      category,
      inputAmount: item.inputAmount,
      outputAmount: item.outputAmount,
      delta: item.outputAmount - item.inputAmount,
      nftInputs: item.nftInputs,
      nftOutputs: item.nftOutputs
    })
  )

  const versionEntry = mapFind(psbt.global, PSBT_GLOBAL.version)
  const psbtVersion = versionEntry ? getPsbtVersion(psbt) : null
  const summary: PsbtSummary = {
    psbtVersion,
    txVersion: tx.version,
    locktime: tx.locktime,
    inputs: inputSummaries,
    outputs: outputSummaries,
    totalInputSatoshis,
    totalOutputSatoshis,
    feeSatoshis,
    tokenChanges
  }

  return { parsed: psbt, tx, resolvedInputs, summary }
}

export const summarizePsbtBase64 = (psbtBase64: string, descriptor: ColdConnectDescriptor): PsbtSummary => {
  try {
    const parsed = parsePsbtBase64(psbtBase64)
    return inspectPsbt(parsed, descriptor).summary
  } catch (error) {
    if (error instanceof ColdConnectError) throw error
    throw new ColdConnectError('invalid_psbt', error instanceof Error ? error.message : String(error))
  }
}

const readScriptPushes = (
  script: Uint8Array
): Array<{ data: Uint8Array; opcode: number }> | null => {
  const pushes: Array<{ data: Uint8Array; opcode: number }> = []
  let cursor = 0
  while (cursor < script.length) {
    const opcode = script[cursor++]!
    if (opcode === 0) {
      pushes.push({ data: new Uint8Array(), opcode })
      continue
    }
    if (opcode >= 1 && opcode <= 0x4b) {
      if (cursor + opcode > script.length) return null
      pushes.push({ data: script.slice(cursor, cursor + opcode), opcode })
      cursor += opcode
      continue
    }
    if (opcode === 0x4c || opcode === 0x4d || opcode === 0x4e) {
      const lengthSize = opcode === 0x4c ? 1 : opcode === 0x4d ? 2 : 4
      if (cursor + lengthSize > script.length) return null
      let length = 0
      for (let i = 0; i < lengthSize; i++) {
        length |= script[cursor + i]! << (8 * i)
      }
      cursor += lengthSize
      if (cursor + length > script.length) return null
      pushes.push({ data: script.slice(cursor, cursor + length), opcode })
      cursor += length
      continue
    }
    return null
  }
  return pushes
}

const encodePush = (data: Uint8Array): Uint8Array => {
  if (data.length === 0) return Uint8Array.from([0x00])
  if (data.length < 0x4c) return Uint8Array.from([data.length, ...data])
  if (data.length <= 0xff) return Uint8Array.from([0x4c, data.length, ...data])
  if (data.length <= 0xffff) {
    return Uint8Array.from([0x4d, data.length & 0xff, (data.length >> 8) & 0xff, ...data])
  }
  return Uint8Array.from([
    0x4e,
    data.length & 0xff,
    (data.length >> 8) & 0xff,
    (data.length >> 16) & 0xff,
    (data.length >>> 24) & 0xff,
    ...data
  ])
}

const verifySignatureBytes = (params: {
  signature: Uint8Array
  publicKey: Uint8Array
  coveredBytecode: Uint8Array
  context: CompilationContextBch
  requiredSighash: number
  algorithm: 'ecdsa' | 'schnorr'
}): { valid: boolean; error?: string; code?: 'unsupported_sighash' | 'invalid_signature' } => {
  const { signature, publicKey, coveredBytecode, context, requiredSighash, algorithm } = params
  if (signature.length < 2) return { valid: false, code: 'invalid_signature', error: 'Signature is too short' }
  const sighashFlag = signature[signature.length - 1]!
  if (sighashFlag !== requiredSighash) {
    return {
      valid: false,
      code: 'unsupported_sighash',
      error: `Unsupported sighash type 0x${sighashFlag.toString(16)}`
    }
  }
  const signaturePayload = signature.slice(0, -1)
  let signingSerialization: Uint8Array
  try {
    signingSerialization = generateSigningSerializationBch(context, {
      coveredBytecode,
      signingSerializationType: Uint8Array.from([sighashFlag])
    })
  } catch (error) {
    return { valid: false, code: 'invalid_signature', error: error instanceof Error ? error.message : String(error) }
  }
  const sighash = hash256(signingSerialization)
  let valid = false
  if (algorithm === 'schnorr') {
    valid =
      signaturePayload.length === 64 &&
      secp256k1.verifySignatureSchnorr(signaturePayload, publicKey, sighash)
  } else {
    valid =
      signaturePayload.length > 0 &&
      secp256k1.verifySignatureDERLowS(signaturePayload, publicKey, sighash)
  }
  return valid
    ? { valid: true }
    : { valid: false, code: 'invalid_signature', error: 'Signature verification failed' }
}

const expectedP2pkhPublicKey = (
  descriptor: ColdConnectDescriptor,
  input: ResolvedInputContext
): Uint8Array | null => {
  for (const derivation of input.derivations) {
    if (!matchesDescriptorSigner(descriptor, derivation)) continue
    if (bytesEqualMultisig(p2pkhLockingBytecode(derivation.pubkey), input.sourceOutput.lockingBytecode)) {
      return derivation.pubkey
    }
  }
  const matchedPath = findDescriptorPathForScript(descriptor, input.sourceOutput.lockingBytecode)
  if (!matchedPath) return null
  return deriveDescriptorAddress(descriptor, matchedPath.branch, matchedPath.index).publicKeys[0] ?? null
}

const verifyFinalScriptSig = (
  input: ResolvedInputContext,
  context: CompilationContextBch,
  descriptor: ColdConnectDescriptor
): { valid: boolean; error?: string; code?: string } => {
  const script = input.finalScriptSig
  if (!script) return { valid: false, error: 'Empty final scriptSig' }
  const pushes = readScriptPushes(script)
  if (!pushes) return { valid: false, error: 'Malformed final scriptSig' }
  const sourceInfo = scriptInfo(input.sourceOutput.lockingBytecode, descriptor)

  if (sourceInfo.scriptType === 'p2pkh') {
    if (pushes.length !== 2) return { valid: false, error: 'P2PKH final scriptSig must contain signature and public key' }
    const [signature, publicKey] = pushes.map((push) => push.data) as [Uint8Array, Uint8Array]
    if (!bytesEqualMultisig(p2pkhLockingBytecode(publicKey), input.sourceOutput.lockingBytecode)) {
      return { valid: false, error: 'Final scriptSig public key does not match the locking script' }
    }
    const expectedPublicKey = expectedP2pkhPublicKey(descriptor, input)
    if (!expectedPublicKey) {
      return { valid: false, error: 'Final scriptSig input is not owned by this descriptor' }
    }
    if (!bytesEqualMultisig(publicKey, expectedPublicKey)) {
      return { valid: false, error: 'Final scriptSig public key does not match the descriptor derivation' }
    }
    const check = verifySignatureBytes({
      signature,
      publicKey,
      coveredBytecode: input.sourceOutput.lockingBytecode,
      context,
      requiredSighash: BCH_SIGHASH_ALL_UTXOS_FORKID,
      algorithm: 'ecdsa'
    })
    return check.valid ? { valid: true } : { valid: false, error: check.error, code: check.code }
  }

  if (sourceInfo.scriptType === 'p2sh') {
    if (!input.redeemScript || !input.multisig) return { valid: false, error: 'Missing multisig redeem script' }
    if (!bytesEqualMultisig(hash160(input.redeemScript), input.sourceOutput.lockingBytecode.slice(2, 22))) {
      return { valid: false, error: 'Final scriptSig redeem script does not match the locking script' }
    }
    if (pushes.length < 2) return { valid: false, error: 'Multisig final scriptSig is incomplete' }
    if (pushes[0]!.opcode !== 0) return { valid: false, error: 'Multisig final scriptSig must begin with OP_0' }
    const redeemPush = pushes[pushes.length - 1]!.data
    if (!bytesEqualMultisig(redeemPush, input.redeemScript)) {
      return { valid: false, error: 'Final scriptSig redeem script does not match PSBT' }
    }
    const signatures = pushes.slice(1, -1).map((push) => push.data)
    if (signatures.length !== input.multisig.m) {
      return { valid: false, error: 'Multisig final scriptSig must contain exactly the required number of signatures' }
    }
    let pubkeyCursor = 0
    for (const signature of signatures) {
      let matched = false
      while (pubkeyCursor < input.multisig.publicKeys.length) {
        const publicKey = input.multisig.publicKeys[pubkeyCursor++]!
        const check = verifySignatureBytes({
          signature,
          publicKey,
          coveredBytecode: input.redeemScript,
          context,
          requiredSighash: BCH_SIGHASH_ALL_FORKID,
          algorithm: 'schnorr'
        })
        if (check.valid) {
          matched = true
          break
        }
      }
      if (!matched) return { valid: false, error: 'Multisig final signature could not be verified' }
    }
    return { valid: true }
  }

  return { valid: false, error: 'Unsupported final script type' }
}

export const validateSignedPsbt = (params: {
  psbtBase64: string
  descriptor: ColdConnectDescriptor
}): SignedPsbtValidation => {
  let parsed: RawPsbt
  try {
    parsed = parsePsbtBase64(params.psbtBase64)
  } catch (error) {
    throw new ColdConnectError('invalid_psbt', error instanceof Error ? error.message : String(error))
  }
  let inspected: ReturnType<typeof inspectPsbt>
  try {
    inspected = inspectPsbt(parsed, params.descriptor)
  } catch (error) {
    if (error instanceof ColdConnectError) throw error
    throw new ColdConnectError('invalid_psbt', error instanceof Error ? error.message : String(error))
  }
  const { tx, resolvedInputs, summary } = inspected

  if (resolvedInputs.length > 0 && !resolvedInputs.some((input) => input.owned)) {
    throw new ColdConnectError('fingerprint_mismatch', 'This transaction has no inputs owned by this descriptor')
  }

  const versionEntry = mapFind(parsed.global, PSBT_GLOBAL.version)
  if (versionEntry) {
    const version = getPsbtVersion(parsed)
    if (version !== 0 && version !== 145) {
      throw new ColdConnectError('unsupported_psbt_version', `Unsupported PSBT version ${version}`)
    }
  }

  const sourceOutputs = resolvedInputs.map((input) => input.sourceOutput)
  const inputStatuses: InputSignatureStatus[] = []
  const unlockingBytecodes: Uint8Array[] = []

  resolvedInputs.forEach((input, index) => {
    const context: CompilationContextBch = {
      inputIndex: index,
      sourceOutputs,
      transaction: tx
    }

    if (!input.owned) {
      const txInput = tx.inputs[index]
      inputStatuses.push({ index, valid: true, collected: 0, required: 0 })
      unlockingBytecodes.push(
        input.finalScriptSig ??
          (txInput?.unlockingBytecode.length ? txInput.unlockingBytecode : new Uint8Array())
      )
      return
    }

    const info = scriptInfo(input.sourceOutput.lockingBytecode, params.descriptor)
    const partialSigs = mapFindAll(input.map, PSBT_IN.partialSig).map((entry) => ({
      publicKey: keyData(entry),
      signature: entry.value
    }))

    if (info.scriptType !== 'p2pkh' && info.scriptType !== 'p2sh') {
      throw new ColdConnectError(
        'unsupported_input',
        `Input #${index + 1} is not a supported P2PKH or P2SH multisig output`
      )
    }

    const requiredSighash = info.scriptType === 'p2sh' ? BCH_SIGHASH_ALL_FORKID : BCH_SIGHASH_ALL_UTXOS_FORKID
    const sighashEntry = mapFind(input.map, PSBT_IN.sighashType)
    if (sighashEntry && sighashEntry.value.length >= 4) {
      const declared = readUint32LE(sighashEntry.value, 0)
      if (declared !== requiredSighash) {
        throw new ColdConnectError(
          'unsupported_sighash',
          `Input #${index + 1} requests unsupported sighash type ${declared}`
        )
      }
    }

    if (info.scriptType === 'p2sh') {
      if (!input.redeemScript || !input.multisig) {
        throw new ColdConnectError(
          'unsupported_input',
          `Input #${index + 1} is a P2SH output without a supported multisig redeem script`
        )
      }
      const expectedHash = input.sourceOutput.lockingBytecode.slice(2, 22)
      if (!bytesEqualMultisig(expectedHash, hash160(input.redeemScript))) {
        throw new ColdConnectError('invalid_signature', `Input #${index + 1} redeem script does not match its locking script`)
      }
      const derivedPath =
        relativeAddressPathFromDerivations(params.descriptor, input.derivations) ??
        findDescriptorPathForScript(params.descriptor, input.sourceOutput.lockingBytecode)
      if (!derivedPath) {
        throw new ColdConnectError('fingerprint_mismatch', `Input #${index + 1} P2SH address does not belong to this descriptor`)
      }
      const derived = deriveDescriptorAddress(params.descriptor, derivedPath.branch, derivedPath.index)
      if (!derived.redeemScript || !bytesEqualMultisig(derived.redeemScript, input.redeemScript)) {
        throw new ColdConnectError('fingerprint_mismatch', `Input #${index + 1} redeem script does not match the descriptor`)
      }
      if (input.multisig.m !== params.descriptor.threshold) {
        throw new ColdConnectError('fingerprint_mismatch', `Input #${index + 1} multisig threshold does not match the descriptor`)
      }
    }

    if (input.finalScriptSig) {
      const check = verifyFinalScriptSig(input, context, params.descriptor)
      if (!check.valid) {
        throw new ColdConnectError(
          check.code === 'unsupported_sighash' ? 'unsupported_sighash' : 'invalid_final_script',
          check.error
        )
      }
      inputStatuses.push({ index, valid: true, collected: input.requiredSignatures, required: input.requiredSignatures })
      unlockingBytecodes.push(input.finalScriptSig)
      return
    }

    if (info.scriptType === 'p2pkh') {
      const expectedPublicKey = expectedP2pkhPublicKey(params.descriptor, input)
      if (!expectedPublicKey) {
        throw new ColdConnectError('invalid_signature', `Input #${index + 1} could not be matched to a descriptor key`)
      }

      const validSignatures: Array<{ publicKey: Uint8Array; signature: Uint8Array }> = []
      for (const partial of partialSigs) {
        if (!bytesEqualMultisig(partial.publicKey, expectedPublicKey)) {
          throw new ColdConnectError(
            'fingerprint_mismatch',
            `Input #${index + 1} contains a signature from an unexpected public key`
          )
        }
        const derivation = input.derivations.find((d) => bytesEqualMultisig(d.pubkey, partial.publicKey))
        if (!derivation || !matchesDescriptorSigner(params.descriptor, derivation)) {
          throw new ColdConnectError(
            'fingerprint_mismatch',
            `Input #${index + 1} signature public key has no matching descriptor derivation`
          )
        }
        const check = verifySignatureBytes({
          signature: partial.signature,
          publicKey: partial.publicKey,
          coveredBytecode: input.sourceOutput.lockingBytecode,
          context,
          requiredSighash,
          algorithm: 'ecdsa'
        })
        if (!check.valid) {
          throw new ColdConnectError(check.code ?? 'invalid_signature', `Input #${index + 1}: ${check.error}`)
        }
        validSignatures.push(partial)
      }

      inputStatuses.push({
        index,
        valid: validSignatures.length >= 1,
        collected: validSignatures.length,
        required: 1
      })
      if (validSignatures.length >= 1) {
        const [{ signature, publicKey }] = validSignatures as [{ signature: Uint8Array; publicKey: Uint8Array }]
        unlockingBytecodes.push(
          new Uint8Array([...encodePush(signature), ...encodePush(publicKey)])
        )
      }
      return
    }

    // P2SH multisig (ownership and redeem-script checks ran above)
    const multisig = input.multisig
    const redeemScript = input.redeemScript
    if (!multisig || !redeemScript) {
      throw new ColdConnectError(
        'unsupported_input',
        `Input #${index + 1} is a P2SH output without a supported multisig redeem script`
      )
    }

    const validSignatures = new Map<string, Uint8Array>()
    for (const partial of partialSigs) {
      const inRedeem = multisig.publicKeys.some((publicKey) =>
        bytesEqualMultisig(publicKey, partial.publicKey)
      )
      if (!inRedeem) {
        throw new ColdConnectError(
          'fingerprint_mismatch',
          `Input #${index + 1} contains a signature from a key outside the redeem script`
        )
      }
      const derivation = input.derivations.find((d) => bytesEqualMultisig(d.pubkey, partial.publicKey))
      if (!derivation || !matchesDescriptorSigner(params.descriptor, derivation)) {
        throw new ColdConnectError(
          'fingerprint_mismatch',
          `Input #${index + 1} signature public key has no matching descriptor derivation`
        )
      }
      const check = verifySignatureBytes({
        signature: partial.signature,
        publicKey: partial.publicKey,
        coveredBytecode: redeemScript,
        context,
        requiredSighash,
        algorithm: 'schnorr'
      })
      if (!check.valid) {
        throw new ColdConnectError(check.code ?? 'invalid_signature', `Input #${index + 1}: ${check.error}`)
      }
      validSignatures.set(binToHex(partial.publicKey), partial.signature)
    }

    const collected = validSignatures.size
    inputStatuses.push({
      index,
      valid: collected >= multisig.m,
      collected,
      required: multisig.m
    })

    if (collected >= multisig.m) {
      const orderedSignatures: Uint8Array[] = []
      for (const publicKey of multisig.publicKeys) {
        const signature = validSignatures.get(binToHex(publicKey))
        if (signature) orderedSignatures.push(signature)
        if (orderedSignatures.length === multisig.m) break
      }
      unlockingBytecodes.push(
        new Uint8Array([
          0x00,
          ...orderedSignatures.flatMap((signature) => [...encodePush(signature)]),
          ...encodePush(redeemScript)
        ])
      )
    }
  })

  const complete = inputStatuses.length > 0 && inputStatuses.every((status) => status.valid)
  if (!complete) {
    return {
      complete: false,
      partial: true,
      inputStatuses,
      summary,
      partiallySignedPsbtBase64: params.psbtBase64
    }
  }

  const signedTx: TransactionCommon = {
    ...tx,
    inputs: tx.inputs.map((input, index) => ({
      ...input,
      unlockingBytecode: unlockingBytecodes[index] ?? input.unlockingBytecode
    }))
  }
  const rawBytes = encodeTransaction(signedTx)
  return {
    complete: true,
    partial: false,
    inputStatuses,
    summary,
    rawTransactionHex: binToHex(rawBytes),
    txid: hashTransaction(rawBytes),
    partiallySignedPsbtBase64: params.psbtBase64
  }
}

