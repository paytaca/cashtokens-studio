import {
  base64ToBin,
  binToBase64,
  binToHex,
  decodeTransaction,
  hexToBin,
  type TransactionCommon
} from 'bitauth-libauth-v3'
import type { PsbtEntry, PsbtMap, RawPsbt } from './types'

export const PSBT_MAGIC = Uint8Array.from([0x70, 0x73, 0x62, 0x74, 0xff])

export const PSBT_GLOBAL = {
  unsignedTx: 0x00,
  xpub: 0x01,
  txVersion: 0x02,
  fallbackLocktime: 0x03,
  inputCount: 0x04,
  outputCount: 0x05,
  txModifiable: 0x06,
  version: 0xfb,
  proprietary: 0xfc
} as const

export const PSBT_IN = {
  nonWitnessUtxo: 0x00,
  partialSig: 0x02,
  sighashType: 0x03,
  redeemScript: 0x04,
  bip32Derivation: 0x06,
  finalScriptSig: 0x07,
  previousTxid: 0x0e,
  outputIndex: 0x0f,
  sequence: 0x10,
  proprietary: 0xfc
} as const

export const PSBT_OUT = {
  redeemScript: 0x00,
  bip32Derivation: 0x02,
  amount: 0x03,
  script: 0x04,
  cashToken: 0x36,
  proprietary: 0xfc
} as const

export const concatBytes = (...parts: Uint8Array[]): Uint8Array => {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

export const writeCompactSize = (value: number): Uint8Array => {
  if (value < 0xfd) return Uint8Array.from([value])
  if (value <= 0xffff) {
    const out = new Uint8Array(3)
    out[0] = 0xfd
    new DataView(out.buffer).setUint16(1, value, true)
    return out
  }
  if (value <= 0xffffffff) {
    const out = new Uint8Array(5)
    out[0] = 0xfe
    new DataView(out.buffer).setUint32(1, value, true)
    return out
  }
  const out = new Uint8Array(9)
  out[0] = 0xff
  new DataView(out.buffer).setBigUint64(1, BigInt(value), true)
  return out
}

export const readCompactSize = (data: Uint8Array, offset: number): { value: number; next: number } => {
  if (offset >= data.length) throw new Error('Unexpected end of PSBT data')
  const first = data[offset]!
  if (first < 0xfd) return { value: first, next: offset + 1 }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (first === 0xfd) {
    if (offset + 3 > data.length) throw new Error('Truncated PSBT compact size')
    return { value: view.getUint16(offset + 1, true), next: offset + 3 }
  }
  if (first === 0xfe) {
    if (offset + 5 > data.length) throw new Error('Truncated PSBT compact size')
    return { value: view.getUint32(offset + 1, true), next: offset + 5 }
  }
  if (offset + 9 > data.length) throw new Error('Truncated PSBT compact size')
  const big = view.getBigUint64(offset + 1, true)
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('PSBT field is too large')
  return { value: Number(big), next: offset + 9 }
}

export const writeUint32LE = (value: number) => {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, value >>> 0, true)
  return out
}

export const readUint32LE = (data: Uint8Array, offset = 0) => {
  if (offset + 4 > data.length) throw new Error('Truncated uint32')
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(offset, true)
}

export const writeUint64LE = (value: bigint) => {
  const out = new Uint8Array(8)
  new DataView(out.buffer).setBigUint64(0, BigInt(value), true)
  return out
}

export const readUint64LE = (data: Uint8Array, offset = 0) => {
  if (offset + 8 > data.length) throw new Error('Truncated uint64')
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(offset, true)
}

export const makeKey = (type: number, data: Uint8Array = new Uint8Array()): Uint8Array =>
  concatBytes(Uint8Array.from([type]), data)

export const keyType = (entry: PsbtEntry): number => entry.key[0] ?? -1
export const keyData = (entry: PsbtEntry): Uint8Array => entry.key.slice(1)

export const bytesEqual = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export const compareBytes = (a: Uint8Array, b: Uint8Array) => {
  const length = Math.min(a.length, b.length)
  for (let i = 0; i < length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!
  return a.length - b.length
}

export const mapFind = (map: PsbtMap, type: number, data?: Uint8Array): PsbtEntry | undefined =>
  map.entries.find((entry) => keyType(entry) === type && (data === undefined || bytesEqual(keyData(entry), data)))

export const mapFindAll = (map: PsbtMap, type: number): PsbtEntry[] =>
  map.entries.filter((entry) => keyType(entry) === type)

export const mapSet = (map: PsbtMap, key: Uint8Array, value: Uint8Array): void => {
  const existing = map.entries.find((entry) => bytesEqual(entry.key, key))
  if (existing) existing.value = value
  else map.entries.push({ key, value })
}

export const mapDelete = (map: PsbtMap, key: Uint8Array): void => {
  map.entries = map.entries.filter((entry) => !bytesEqual(entry.key, key))
}

const parseMap = (data: Uint8Array, offset: number): { map: PsbtMap; next: number } => {
  const map: PsbtMap = { entries: [] }
  const seen = new Set<string>()
  let cursor = offset
  while (true) {
    const keyLength = readCompactSize(data, cursor)
    cursor = keyLength.next
    if (keyLength.value === 0) return { map, next: cursor }
    if (cursor + keyLength.value > data.length) throw new Error('Truncated PSBT key')
    const key = data.slice(cursor, cursor + keyLength.value)
    cursor += keyLength.value
    const valueLength = readCompactSize(data, cursor)
    cursor = valueLength.next
    if (cursor + valueLength.value > data.length) throw new Error('Truncated PSBT value')
    const value = data.slice(cursor, cursor + valueLength.value)
    cursor += valueLength.value
    if (key.length === 0) throw new Error('Malformed PSBT: empty key')
    const keyHex = binToHex(key)
    if (seen.has(keyHex)) throw new Error('Malformed PSBT: duplicate key in map')
    seen.add(keyHex)
    map.entries.push({ key, value })
  }
}

const serialiseMap = (map: PsbtMap): Uint8Array => {
  const sorted = [...map.entries].sort((a, b) => compareBytes(a.key, b.key))
  const parts: Uint8Array[] = []
  for (const entry of sorted) {
    parts.push(writeCompactSize(entry.key.length), entry.key, writeCompactSize(entry.value.length), entry.value)
  }
  parts.push(Uint8Array.from([0x00]))
  return concatBytes(...parts)
}

const getUnsignedTxBytes = (global: PsbtMap) => mapFind(global, PSBT_GLOBAL.unsignedTx)?.value ?? null

export const decodePsbtTransaction = (psbt: RawPsbt): TransactionCommon => {
  const raw = getUnsignedTxBytes(psbt.global)
  if (!raw) throw new Error('This PSBT does not contain an unsigned transaction (PSBTv2 is not supported)')
  const decoded = decodeTransaction(raw)
  if (typeof decoded === 'string') throw new Error(`Invalid unsigned transaction: ${decoded}`)
  return decoded
}

export const parsePsbt = (psbtBytes: Uint8Array): RawPsbt => {
  if (psbtBytes.length < PSBT_MAGIC.length || !bytesEqual(psbtBytes.slice(0, PSBT_MAGIC.length), PSBT_MAGIC)) {
    throw new Error('Not a PSBT (missing psbt magic bytes)')
  }
  let cursor = PSBT_MAGIC.length
  const globalResult = parseMap(psbtBytes, cursor)
  const global = globalResult.map
  cursor = globalResult.next

  let inputCount: number
  let outputCount: number
  const rawTx = getUnsignedTxBytes(global)
  if (rawTx) {
    const tx = decodeTransaction(rawTx)
    if (typeof tx === 'string') throw new Error(`Invalid unsigned transaction: ${tx}`)
    inputCount = tx.inputs.length
    outputCount = tx.outputs.length
  } else {
    const inCount = mapFind(global, PSBT_GLOBAL.inputCount)
    const outCount = mapFind(global, PSBT_GLOBAL.outputCount)
    if (!inCount || !outCount) throw new Error('PSBT is missing its input/output counts')
    inputCount = readCompactSize(inCount.value, 0).value
    outputCount = readCompactSize(outCount.value, 0).value
  }

  const declaredInputs = mapFind(global, PSBT_GLOBAL.inputCount)
  const declaredOutputs = mapFind(global, PSBT_GLOBAL.outputCount)
  if (declaredInputs && readCompactSize(declaredInputs.value, 0).value !== inputCount) {
    throw new Error('PSBT input count does not match the unsigned transaction')
  }
  if (declaredOutputs && readCompactSize(declaredOutputs.value, 0).value !== outputCount) {
    throw new Error('PSBT output count does not match the unsigned transaction')
  }
  if (inputCount > 10000 || outputCount > 10000) throw new Error('PSBT has an unreasonable number of inputs or outputs')

  const inputs: PsbtMap[] = []
  for (let i = 0; i < inputCount; i++) {
    const parsed = parseMap(psbtBytes, cursor)
    inputs.push(parsed.map)
    cursor = parsed.next
  }

  const parseOutputMaps = (offset: number): { outputs: PsbtMap[]; next: number } => {
    const outputs: PsbtMap[] = []
    let position = offset
    for (let i = 0; i < outputCount; i++) {
      const parsed = parseMap(psbtBytes, position)
      outputs.push(parsed.map)
      position = parsed.next
    }
    return { outputs, next: position }
  }

  let standardOutputs: PsbtMap[] | null = null
  let standardNext = -1
  let standardError: unknown = null
  try {
    const standard = parseOutputMaps(cursor)
    standardOutputs = standard.outputs
    standardNext = standard.next
  } catch (error) {
    standardError = error
  }

  if (standardOutputs && standardNext === psbtBytes.length) {
    return { global, inputs, outputs: standardOutputs }
  }

  const versionEntry = mapFind(global, PSBT_GLOBAL.version)
  const declaredVersion =
    versionEntry && versionEntry.value.length === 4 ? readUint32LE(versionEntry.value) : null
  if (declaredVersion === 145 && cursor < psbtBytes.length && psbtBytes[cursor] === 0x00) {
    try {
      const padded = parseOutputMaps(cursor + 1)
      if (padded.next === psbtBytes.length) {
        return { global, inputs, outputs: padded.outputs, inputSectionPadding: true }
      }
    } catch {
      // Fall through to the standard parse failure below.
    }
  }

  if (standardOutputs) throw new Error('Unexpected trailing data after PSBT maps')
  if (standardError instanceof Error) throw standardError
  throw new Error('Malformed PSBT output maps')
}

export const parsePsbtBase64 = (psbtBase64: string): RawPsbt => {
  const cleaned = psbtBase64.trim()
  if (!cleaned) throw new Error('Empty PSBT payload')
  return parsePsbt(base64ToBin(cleaned))
}

export const serializePsbt = (psbt: RawPsbt): Uint8Array =>
  concatBytes(
    PSBT_MAGIC,
    serialiseMap(psbt.global),
    ...psbt.inputs.map(serialiseMap),
    ...(psbt.inputSectionPadding === true ? [Uint8Array.from([0x00])] : []),
    ...psbt.outputs.map(serialiseMap)
  )

export const serializePsbtBase64 = (psbt: RawPsbt): string => binToBase64(serializePsbt(psbt))

export const getPsbtVersion = (psbt: RawPsbt): number | null => {
  const entry = mapFind(psbt.global, PSBT_GLOBAL.version)
  if (!entry) return null
  if (entry.value.length !== 4) throw new Error('Malformed PSBT version field')
  return readUint32LE(entry.value)
}

export interface ParsedDerivation {
  pubkey: Uint8Array
  pubkeyHex: string
  fingerprint: string
  path: string
}

export const encodeDerivationPath = (path: string): Uint8Array => {
  const cleaned = path.trim().replace(/^m\/?/, '')
  if (!cleaned) return new Uint8Array()
  const parts = cleaned.split('/')
  const encoded: Uint8Array[] = []
  for (const part of parts) {
    if (!/^\d+['hH]?$/.test(part)) throw new Error(`Invalid BIP32 derivation path: ${path}`)
    const hardened = /['hH]$/.test(part)
    const index = Number(part.replace(/['hH]$/, ''))
    if (index > 0x7fffffff) throw new Error(`BIP32 index out of range: ${part}`)
    encoded.push(writeUint32LE(hardened ? index + 0x80000000 : index))
  }
  return concatBytes(...encoded)
}

export const decodeDerivationPath = (bytes: Uint8Array, offset = 0): string => {
  if ((bytes.length - offset) % 4 !== 0) throw new Error('Malformed BIP32 derivation path')
  const parts = ['m']
  for (let cursor = offset; cursor < bytes.length; cursor += 4) {
    const index = readUint32LE(bytes, cursor)
    const hardened = index >= 0x80000000
    parts.push(`${index & 0x7fffffff}${hardened ? "'" : ''}`)
  }
  return parts.join('/')
}

export const encodeBip32DerivationValue = (fingerprintHex: string, path: string): Uint8Array => {
  const fingerprint = hexToBin(fingerprintHex.padStart(8, '0'))
  if (fingerprint.length !== 4) throw new Error('Invalid master fingerprint')
  return concatBytes(fingerprint, encodeDerivationPath(path))
}

export const parseDerivationEntry = (entry: PsbtEntry): ParsedDerivation => {
  const pubkey = keyData(entry)
  if (entry.value.length < 4 || (entry.value.length - 4) % 4 !== 0) {
    throw new Error('Malformed BIP32 derivation entry')
  }
  return {
    pubkey,
    pubkeyHex: binToHex(pubkey),
    fingerprint: binToHex(entry.value.slice(0, 4)),
    path: decodeDerivationPath(entry.value, 4)
  }
}

export const makeProprietaryKey = (
  identifier: string,
  subtype: number,
  subKeyData = ''
): Uint8Array => {
  const idBytes = new TextEncoder().encode(identifier)
  const keyDataBytes = new TextEncoder().encode(subKeyData)
  return makeKey(
    0xfc,
    concatBytes(writeCompactSize(idBytes.length), idBytes, writeCompactSize(subtype), keyDataBytes)
  )
}

export const encodeTransactionHexToBytes = (hex: string) => hexToBin(hex.trim())
