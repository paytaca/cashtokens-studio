import './ensure-buffer-global'
import { UR, UREncoder, URDecoder } from '@ngraveio/bc-ur'
import { Buffer } from 'buffer'
import { base64ToBin, binToBase64, binToHex, hexToBin } from 'bitauth-libauth-v3'
import { ColdConnectError } from './errors'

export const UR_TYPE_PSBT = 'crypto-psbt'
export const UR_TYPE_BYTES = 'bytes'
export const QR_DENSITIES = [70, 150, 250] as const
export const QR_SPEEDS = [450, 300, 100] as const

export type QrDensity = (typeof QR_DENSITIES)[number]
export type QrSpeed = (typeof QR_SPEEDS)[number]

export interface UrFrameEncoder {
  fragmentCount: number
  nextPart: () => string
  reset: () => void
}

const concatBytes = (...parts: Uint8Array[]): Uint8Array => {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

export const encodeCborByteString = (bytes: Uint8Array): Uint8Array => {
  const length = bytes.length
  let header: Uint8Array
  if (length < 24) {
    header = Uint8Array.from([0x40 | length])
  } else if (length <= 0xff) {
    header = Uint8Array.from([0x58, length])
  } else if (length <= 0xffff) {
    header = Uint8Array.from([0x59, (length >> 8) & 0xff, length & 0xff])
  } else if (length <= 0xffffffff) {
    header = Uint8Array.from([0x5a, (length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff])
  } else {
    throw new Error('CBOR payload is too large')
  }
  return concatBytes(header, bytes)
}

export const decodeCborByteString = (data: Uint8Array): Uint8Array => {
  let offset = 0
  const readLength = (additional: number): number => {
    if (additional < 24) return additional
    const size = additional === 24 ? 1 : additional === 25 ? 2 : additional === 26 ? 4 : additional === 27 ? 8 : -1
    if (size < 0) throw new Error('Unsupported CBOR length encoding')
    if (offset + size > data.length) throw new Error('Truncated CBOR payload')
    let value = 0n
    for (let i = 0; i < size; i++) value = (value << 8n) | BigInt(data[offset + i]!)
    offset += size
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('CBOR payload is too large')
    return Number(value)
  }

  const first = data[offset++]
  if (first === undefined) throw new Error('Empty CBOR payload')
  if (first >> 5 !== 2) throw new Error('UR payload must be a CBOR byte string')
  const additional = first & 0x1f

  if (additional === 31) {
    const chunks: Uint8Array[] = []
    while (offset < data.length) {
      if (data[offset] === 0xff) {
        offset++
        return concatBytes(...chunks)
      }
      const chunkHeader = data[offset++]!
      if (chunkHeader >> 5 !== 2 || (chunkHeader & 0x1f) === 31) {
        throw new Error('Invalid indefinite CBOR byte string')
      }
      const chunkLength = readLength(chunkHeader & 0x1f)
      if (offset + chunkLength > data.length) throw new Error('Truncated CBOR payload')
      chunks.push(data.slice(offset, offset + chunkLength))
      offset += chunkLength
    }
    throw new Error('Unterminated indefinite CBOR byte string')
  }

  const length = readLength(additional)
  if (offset + length > data.length) throw new Error('Truncated CBOR payload')
  return data.slice(offset, offset + length)
}

const createUrForPsbt = (psbtBase64: string): UR => {
  const psbtBytes = base64ToBin(psbtBase64.trim())
  return new UR(Buffer.from(encodeCborByteString(psbtBytes)), UR_TYPE_PSBT)
}

export const createPsbtUrEncoder = (psbtBase64: string, fragmentSize = 150): UrFrameEncoder => {
  const ur = createUrForPsbt(psbtBase64)
  let encoder = new UREncoder(ur, fragmentSize)
  return {
    fragmentCount: encoder.fragmentsLength,
    nextPart: () => encoder.nextPart(),
    reset: () => {
      encoder = new UREncoder(ur, fragmentSize)
    }
  }
}

export const encodePsbtToSingleUr = (psbtBase64: string): string =>
  UREncoder.encodeSinglePart(createUrForPsbt(psbtBase64))

export const psbtBase64FromUr = (ur: UR): string => {
  if (ur.type !== UR_TYPE_PSBT) throw new Error(`Unsupported UR type: ${ur.type}`)
  const decoded = decodeCborByteString(Uint8Array.from(ur.cbor))
  return binToBase64(decoded)
}

const parseUrHeader = (frame: string): { type: string; seq: number | null; total: number | null } | null => {
  const match = frame.match(/^ur:([^/]+)\/?(.*)$/i)
  if (!match) return null
  const type = match[1]!.toLowerCase()
  const body = match[2] ?? ''
  const sequenceMatch = body.match(/^(\d+)-(\d+)\//)
  if (sequenceMatch) {
    return { type, seq: Number(sequenceMatch[1]), total: Number(sequenceMatch[2]) }
  }
  return { type, seq: null, total: null }
}

export interface UrCollectResult {
  complete: boolean
  /** 0..1, suitable for a progress bar. */
  percent: number
  seenParts: number
  totalParts: number
  duplicate: boolean
  error?: string
}

interface UrCollectorOptions {
  allowedTypes: string[]
  invalidMessage: string
}

/**
 * Collects and validates multi-part UR frames. Single-part frames complete immediately.
 * Shared by PSBT signing (ur:crypto-psbt) and descriptor import (ur:bytes and friends).
 */
export class UrCollector {
  private readonly decoder = new URDecoder()
  private readonly seenParts = new Set<number>()
  private lastFrame = ''
  private failed = false
  private totalParts = 0

  constructor(private readonly options: UrCollectorOptions) {}

  receive(rawFrame: string): UrCollectResult {
    const frame = rawFrame.trim().toLowerCase()
    if (this.failed) {
      return { complete: false, percent: 0, seenParts: this.seenParts.size, totalParts: this.totalParts, duplicate: true, error: this.options.invalidMessage }
    }
    if (!frame) {
      return { complete: this.decoder.isComplete(), percent: this.decoder.estimatedPercentComplete(), seenParts: this.seenParts.size, totalParts: this.totalParts, duplicate: true }
    }
    if (this.decoder.isComplete()) {
      return { complete: true, percent: 1, seenParts: this.seenParts.size || 1, totalParts: this.totalParts || this.seenParts.size || 1, duplicate: false }
    }
    const header = parseUrHeader(frame)
    if (!header) {
      this.failed = true
      return { complete: false, percent: 0, seenParts: 0, totalParts: 0, duplicate: false, error: this.options.invalidMessage }
    }
    if (!this.options.allowedTypes.includes(header.type)) {
      this.failed = true
      return {
        complete: false,
        percent: 0,
        seenParts: 0,
        totalParts: 0,
        duplicate: false,
        error: `Unsupported UR type: ${header.type}`
      }
    }
    if (header.total !== null) {
      this.totalParts = header.total
      if (header.seq !== null) this.seenParts.add(header.seq)
    }

    if (frame === this.lastFrame) {
      return {
        complete: false,
        percent: this.decoder.estimatedPercentComplete(),
        seenParts: this.seenParts.size,
        totalParts: this.totalParts || 1,
        duplicate: true
      }
    }
    this.lastFrame = frame
    try {
      this.decoder.receivePart(frame)
    } catch (error) {
      this.failed = true
      return {
        complete: false,
        percent: 0,
        seenParts: this.seenParts.size,
        totalParts: this.totalParts,
        duplicate: false,
        error: error instanceof Error ? error.message : this.options.invalidMessage
      }
    }
    if (this.decoder.isError()) {
      this.failed = true
      return { complete: false, percent: 0, seenParts: this.seenParts.size, totalParts: this.totalParts, duplicate: false, error: this.decoder.resultError() }
    }
    const complete = this.decoder.isComplete()
    if (complete && this.totalParts === 0) {
      this.totalParts = 1
      this.seenParts.add(1)
    }
    return {
      complete,
      percent: complete ? 1 : this.decoder.estimatedPercentComplete(),
      seenParts: complete ? Math.max(this.seenParts.size, this.totalParts) : this.seenParts.size,
      totalParts: this.totalParts || 1,
      duplicate: false
    }
  }

  get complete(): boolean {
    return this.decoder.isComplete()
  }

  resultUr(): UR {
    if (!this.decoder.isComplete()) throw new Error('UR scan is not complete yet')
    return this.decoder.resultUR()
  }
}

export class PsbtUrCollector extends UrCollector {
  constructor() {
    super({
      allowedTypes: [UR_TYPE_PSBT],
      invalidMessage: 'This QR code is not a valid PSBT payload.'
    })
  }

  resultPsbtBase64(): string {
    if (!this.complete) throw new Error('PSBT QR scan is not complete yet')
    return psbtBase64FromUr(this.resultUr())
  }
}

export const DESCRIPTOR_UR_TYPES = [UR_TYPE_BYTES, 'crypto-bsms', 'crypto-descriptor'] as const

/**
 * Collects descriptor/BSMS payloads encoded as single- or multi-part UR frames.
 * Payload bytes are decoded as UTF-8 text.
 */
export class UrTextCollector extends UrCollector {
  constructor(allowedTypes: readonly string[] = DESCRIPTOR_UR_TYPES) {
    super({
      allowedTypes: [...allowedTypes],
      invalidMessage: 'This QR code is not a valid descriptor payload.'
    })
  }

  resultBytes(): Uint8Array {
    const ur = this.resultUr()
    return decodeCborByteString(Uint8Array.from(ur.cbor))
  }

  resultText(): string {
    return new TextDecoder().decode(this.resultBytes())
  }
}

export const decodeSingleUrFrame = (frame: string): string => {
  const collector = new PsbtUrCollector()
  const result = collector.receive(frame)
  if (result.error) throw new ColdConnectError('invalid_payload', result.error)
  if (!result.complete) throw new ColdConnectError('incomplete_ur', 'The PSBT spans multiple QR frames; keep scanning the animated code.')
  return collector.resultPsbtBase64()
}

export const decodeUrToBytes = (raw: string): { type: string; bytes: Uint8Array } => {
  const trimmed = raw.trim()
  if (!/^ur:/i.test(trimmed)) throw new ColdConnectError('invalid_payload', 'Not a UR payload')
  const decoder = new URDecoder()
  try {
    // Support both a single part and a pasted multi-part frame (rare but harmless).
    decoder.receivePart(trimmed.toLowerCase())
  } catch (error) {
    throw new ColdConnectError('invalid_payload', error instanceof Error ? error.message : String(error))
  }
  if (decoder.isError()) throw new ColdConnectError('invalid_payload', decoder.resultError())
  if (!decoder.isComplete()) {
    throw new ColdConnectError('incomplete_ur', 'This UR payload is not a complete single-part code')
  }
  const ur = decoder.resultUR()
  return { type: ur.type, bytes: decodeCborByteString(Uint8Array.from(ur.cbor)) }
}

export interface DecodedPsbtPayload {
  psbtBase64: string
  source: 'hex' | 'base64' | 'ur'
}

export const decodePsbtPayload = (raw: string): DecodedPsbtPayload => {
  const text = raw.trim()
  if (!text) throw new ColdConnectError('invalid_payload', 'No PSBT payload found')
  if (/^ur:/i.test(text)) {
    const decoded = decodeUrToBytes(text)
    if (decoded.type !== UR_TYPE_PSBT) {
      throw new ColdConnectError('invalid_payload', `Unsupported UR type: ${decoded.type}`)
    }
    return { psbtBase64: binToBase64(decoded.bytes), source: 'ur' }
  }

  const compact = text.replace(/\s+/g, '')
  if (/^[0-9a-fA-F]+$/.test(compact) && compact.toLowerCase().startsWith('70736274ff')) {
    return { psbtBase64: binToBase64(hexToBin(compact)), source: 'hex' }
  }

  try {
    const bytes = base64ToBin(compact)
    if (bytes.length >= 5 && binToHex(bytes.slice(0, 5)) === '70736274ff') {
      return { psbtBase64: compact, source: 'base64' }
    }
  } catch {
    // Fall through to the payload error.
  }
  throw new ColdConnectError('invalid_payload', 'Paste a hex or base64 PSBT, or scan a ur:crypto-psbt QR code')
}
