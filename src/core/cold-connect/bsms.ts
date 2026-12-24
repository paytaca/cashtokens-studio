import {
  base58ToBin,
  binToBase58,
  decodeHdPublicKey,
  hash256
} from 'bitauth-libauth-v3'
import { CoreResult, fail, ok } from './errors'
import {
  addressesMatch,
  bytesEqual,
  deriveDescriptorAddress
} from './multisig'
import type { ColdConnectDescriptor, DescriptorSigner, NetworkName } from './types'

const INPUT_CHARSET =
  "0123456789()[],'/*abcdefgh@:$%{}IJKLMNOPQRSTUVWXYZ&+-.;<=>?!^_|~ijklmnopqrstuvwxyzABCDEFGH`#\"\\ "
const CHECKSUM_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const GENERATOR = [0xf5dee51989n, 0xa9fdca3312n, 0x1bab10e32dn, 0x3706b1677an, 0x644d626ffdn]

const SLIP132_MAINNET = new Set(['xpub', 'ypub', 'zpub', 'Ypub', 'Zpub'])
const SLIP132_TESTNET = new Set(['tpub', 'upub', 'vpub', 'Upub', 'Vpub'])
const VERSION_MAINNET = Uint8Array.from([0x04, 0x88, 0xb2, 0x1e])
const VERSION_TESTNET = Uint8Array.from([0x04, 0x35, 0x87, 0xcf])

const polymod = (checksum: bigint, value: number): bigint => {
  const top = checksum >> 35n
  let next = ((checksum & 0x7ffffffffn) << 5n) ^ BigInt(value)
  for (let i = 0; i < 5; i++) {
    if ((top >> BigInt(i)) & 1n) next ^= GENERATOR[i]!
  }
  return next
}

export const descriptorChecksum = (descriptor: string): string => {
  let checksum = 1n
  let cls = 0
  let clsCount = 0
  for (const character of descriptor) {
    const position = INPUT_CHARSET.indexOf(character)
    if (position < 0) throw new Error(`Descriptor contains an invalid character: ${JSON.stringify(character)}`)
    checksum = polymod(checksum, position & 31)
    cls = cls * 3 + (position >> 5)
    clsCount++
    if (clsCount === 3) {
      checksum = polymod(checksum, cls)
      cls = 0
      clsCount = 0
    }
  }
  if (clsCount > 0) checksum = polymod(checksum, cls)
  for (let i = 0; i < 8; i++) checksum = polymod(checksum, 0)
  checksum ^= 1n
  let result = ''
  for (let i = 0; i < 8; i++) {
    result += CHECKSUM_CHARSET[Number((checksum >> BigInt(5 * (7 - i))) & 0x1fn)]
  }
  return result
}

const normalizeXpub = (rawXpub: string): CoreResult<{ xpub: string; network: 'mainnet' | 'testnet' }> => {
  const xpub = rawXpub.trim()
  const prefix = xpub.slice(0, 4)
  const isMainnetPrefix = SLIP132_MAINNET.has(prefix)
  const isTestnetPrefix = SLIP132_TESTNET.has(prefix)
  if (!isMainnetPrefix && !isTestnetPrefix) return fail('invalid_xpub', 'Unsupported xpub prefix')

  let normalized = xpub
  if (prefix !== 'xpub' && prefix !== 'tpub') {
    const decodedRaw = base58ToBin(xpub)
    if (typeof decodedRaw === 'string' || decodedRaw.length !== 82) {
      return fail('invalid_xpub', 'Invalid base58 extended public key')
    }
    const payload = decodedRaw.slice(0, 78)
    const checksum = decodedRaw.slice(78)
    const expectedChecksum = hash256(payload).slice(0, 4)
    if (!bytesEqual(checksum, expectedChecksum)) return fail('invalid_xpub', 'Invalid xpub checksum')
    const targetVersion = isMainnetPrefix ? VERSION_MAINNET : VERSION_TESTNET
    const normalizedPayload = new Uint8Array([...targetVersion, ...payload.slice(4)])
    const normalizedChecksum = hash256(normalizedPayload).slice(0, 4)
    normalized = binToBase58(new Uint8Array([...normalizedPayload, ...normalizedChecksum]))
  }

  const decoded = decodeHdPublicKey(normalized)
  if (typeof decoded === 'string') return fail('invalid_xpub', decoded)
  return ok({ xpub: normalized, network: decoded.network === 'mainnet' ? 'mainnet' : 'testnet' })
}

const EXTENDED_KEY_TOKEN_SOURCE = '\\b(?:xpub|ypub|zpub|Ypub|Zpub|tpub|upub|vpub|Upub|Vpub)[1-9A-HJ-NP-Za-km-z]+'

export const convertXpubToTpub = (rawXpub: string): CoreResult<string> => {
  if (typeof rawXpub !== 'string') return fail('invalid_xpub', 'Invalid base58 extended public key')
  const xpub = rawXpub.trim()
  if (!xpub) return fail('invalid_xpub', 'Invalid base58 extended public key')

  let decoded: Uint8Array | string
  try {
    decoded = base58ToBin(xpub)
  } catch (error) {
    return fail('invalid_xpub', error instanceof Error ? error.message : String(error))
  }
  if (typeof decoded === 'string' || decoded.length !== 82) {
    return fail('invalid_xpub', 'Invalid base58 extended public key')
  }

  const payload = decoded.slice(0, 78)
  const checksum = decoded.slice(78)
  const expectedChecksum = hash256(payload).slice(0, 4)
  if (!bytesEqual(checksum, expectedChecksum)) return fail('invalid_xpub', 'Invalid xpub checksum')
  if (!bytesEqual(payload.slice(0, 4), VERSION_MAINNET)) {
    return fail('invalid_xpub', 'Expected a mainnet xpub extended public key')
  }

  const convertedPayload = new Uint8Array([...VERSION_TESTNET, ...payload.slice(4)])
  const convertedChecksum = hash256(convertedPayload).slice(0, 4)
  return ok(binToBase58(new Uint8Array([...convertedPayload, ...convertedChecksum])))
}

const convertExtendedKeyToken = (
  token: string
): CoreResult<{ value: string; converted: boolean }> => {
  const normalized = normalizeXpub(token)
  if (!normalized.success) return normalized
  if (normalized.value.network !== 'mainnet') return ok({ value: token, converted: false })
  const converted = convertXpubToTpub(normalized.value.xpub)
  if (!converted.success) return converted
  return ok({ value: converted.value, converted: true })
}

export const convertDescriptorXpubsToTpub = (
  text: string
): CoreResult<{ text: string; converted: number }> => {
  if (typeof text !== 'string' || !text.trim()) return fail('invalid_bsms', 'No descriptor found')
  const normalized = text.trim().replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  let source: 'bsms' | 'descriptor' = 'descriptor'
  let descriptorLine = normalized
  let recordLines: string[] | null = null

  if (normalized.startsWith('BSMS ')) {
    source = 'bsms'
    if (lines.length !== 4) {
      return fail('invalid_bsms', `Invalid BSMS record: expected 4 lines, got ${lines.length}`)
    }
    if (lines[0] !== 'BSMS 1.0') return fail('invalid_bsms', `Unsupported BSMS version: ${lines[0]}`)
    descriptorLine = lines[1]!
    recordLines = lines
  } else if (lines.length > 1) {
    return fail('invalid_bsms', 'Descriptor text must be a single descriptor or a 4-line BSMS record')
  }

  if (descriptorLine.startsWith('BSMS ')) return fail('invalid_bsms', 'Malformed BSMS record')

  let descriptorBody = descriptorLine
  let checksum: string | undefined
  const hashIndex = descriptorLine.lastIndexOf('#')
  if (hashIndex >= 0) {
    const candidate = descriptorLine.slice(hashIndex + 1)
    if (!/^[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{8}$/.test(candidate)) {
      return fail('missing_checksum', 'Malformed descriptor checksum')
    }
    checksum = candidate
    descriptorBody = descriptorLine.slice(0, hashIndex)
    let computed: string
    try {
      computed = descriptorChecksum(descriptorBody)
    } catch (error) {
      return fail('invalid_bsms', error instanceof Error ? error.message : String(error))
    }
    if (computed !== candidate) return fail('checksum_mismatch', 'Descriptor checksum does not match')
  } else if (source === 'bsms') {
    return fail('missing_checksum', 'BSMS descriptor is missing its checksum')
  }

  const pattern = new RegExp(EXTENDED_KEY_TOKEN_SOURCE, 'g')
  let convertedBody = ''
  let lastIndex = 0
  let converted = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(descriptorBody)) !== null) {
    const token = match[0]!
    const conversion = convertExtendedKeyToken(token)
    if (!conversion.success) return conversion
    convertedBody += descriptorBody.slice(lastIndex, match.index) + conversion.value.value
    if (conversion.value.converted) converted++
    lastIndex = match.index + token.length
  }
  convertedBody += descriptorBody.slice(lastIndex)

  if (converted === 0) return ok({ text, converted: 0 })

  const nextDescriptorLine = checksum
    ? `${convertedBody}#${descriptorChecksum(convertedBody)}`
    : convertedBody
  const nextText = recordLines
    ? [recordLines[0]!, nextDescriptorLine, recordLines[2]!, recordLines[3]!].join('\n')
    : nextDescriptorLine
  return ok({ text: nextText, converted })
}

const normalizeAccountPath = (rawPath?: string): CoreResult<{ path: string }> => {
  if (!rawPath || !rawPath.trim()) return ok({ path: "m/44'/145'/0'" })
  const cleaned = rawPath.trim().replace(/^m\//, '').replace(/^m$/, '').replace(/^\//, '')
  if (!cleaned) return fail('invalid_path', 'Empty derivation path')
  const parts = cleaned.split('/')
  const normalized: string[] = []
  for (const part of parts) {
    if (!/^\d+['hH]?$/.test(part)) return fail('invalid_path', `Invalid derivation path segment: ${part}`)
    const hardened = /['hH]$/.test(part)
    const number = part.replace(/['hH]$/, '')
    if (Number(number) > 0x7fffffff) return fail('invalid_path', `Derivation index out of range: ${part}`)
    normalized.push(`${number}${hardened ? "'" : ''}`)
  }
  return ok({ path: `m/${normalized.join('/')}` })
}

const parseKeyExpression = (
  expression: string
): CoreResult<{ signer: DescriptorSigner; suffix: string }> => {
  const trimmed = expression.trim()
  let fingerprint = '00000000'
  let path = "m/44'/145'/0'"
  let remainder = trimmed

  if (trimmed.startsWith('[')) {
    const close = trimmed.indexOf(']')
    if (close < 0) return fail('invalid_bsms', 'Malformed key origin')
    const origin = trimmed.slice(1, close)
    const slash = origin.indexOf('/')
    fingerprint = (slash >= 0 ? origin.slice(0, slash) : origin).toLowerCase()
    if (!/^[0-9a-f]{8}$/.test(fingerprint)) return fail('invalid_bsms', 'Invalid master fingerprint')
    const pathResult = normalizeAccountPath(slash >= 0 ? origin.slice(slash + 1) : undefined)
    if (!pathResult.success) return pathResult
    path = pathResult.value.path
    remainder = trimmed.slice(close + 1)
  }

  const keySlash = remainder.indexOf('/')
  const rawXpub = keySlash >= 0 ? remainder.slice(0, keySlash) : remainder
  const suffix = keySlash >= 0 ? remainder.slice(keySlash + 1) : ''
  if (!/^[1-9A-HJ-NP-Za-km-z]+$/.test(rawXpub)) return fail('invalid_xpub', 'Malformed extended public key')
  const normalized = normalizeXpub(rawXpub)
  if (!normalized.success) return normalized

  if (!/^(?:<0;1>\/\*|0\/\*|1\/\*|\*)?$/.test(suffix)) {
    return fail('unsupported_descriptor', `Unsupported key branch suffix: ${suffix}`)
  }

  return ok({
    signer: {
      masterFingerprint: fingerprint,
      xpub: normalized.value.xpub,
      path,
      keyExpression: trimmed
    },
    suffix
  })
}

const splitTopLevel = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean)

export interface ParseDescriptorOptions {
  expectedNetwork?: NetworkName
  /** Explicitly allows converting mainnet keys to tpub when parsing on chipnet. */
  convertMainnetXpubToTestnet?: boolean
}

export const parseColdConnectDescriptor = (
  text: string,
  options: ParseDescriptorOptions = {}
): CoreResult<ColdConnectDescriptor> => {
  if (typeof text !== 'string' || !text.trim()) return fail('invalid_bsms', 'No descriptor found')
  const raw = text.trim().replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  let source: 'bsms' | 'descriptor' = 'descriptor'
  let descriptorLine = raw
  let branchRange = '<0;1>/*'
  let firstAddress: string | undefined

  if (raw.startsWith('BSMS ')) {
    source = 'bsms'
    if (lines.length !== 4) return fail('invalid_bsms', `Invalid BSMS record: expected 4 lines, got ${lines.length}`)
    if (lines[0] !== 'BSMS 1.0') return fail('invalid_bsms', `Unsupported BSMS version: ${lines[0]}`)
    descriptorLine = lines[1]!
    branchRange = lines[2]!
    firstAddress = lines[3]!
    if (!/^\/(?:0\/\*)?(?:,\/1\/\*)?$/.test(branchRange) && branchRange !== '<0;1>/*') {
      return fail('unsupported_descriptor', `Unsupported BSMS branch range: ${branchRange}`)
    }
  } else if (lines.length > 1) {
    return fail('invalid_bsms', 'Descriptor text must be a single descriptor or a 4-line BSMS record')
  }

  if (descriptorLine.startsWith('BSMS ')) return fail('invalid_bsms', 'Malformed BSMS record')

  let descriptorBody = descriptorLine
  let checksum: string | undefined
  const hashIndex = descriptorLine.lastIndexOf('#')
  if (hashIndex >= 0) {
    const candidate = descriptorLine.slice(hashIndex + 1)
    if (!/^[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{8}$/.test(candidate)) {
      return fail('missing_checksum', 'Malformed descriptor checksum')
    }
    checksum = candidate
    descriptorBody = descriptorLine.slice(0, hashIndex)
    let computed: string
    try {
      computed = descriptorChecksum(descriptorBody)
    } catch (error) {
      return fail('invalid_bsms', error instanceof Error ? error.message : String(error))
    }
    if (computed !== candidate) return fail('checksum_mismatch', 'Descriptor checksum does not match')
  } else if (source === 'bsms') {
    return fail('missing_checksum', 'BSMS descriptor is missing its checksum')
  }

  const body = descriptorBody.trim().replace(/\s+/g, '')
  let scriptType: ColdConnectDescriptor['scriptType']
  let threshold = 1
  let sortedMulti = false
  let keyExpressions: string[] = []

  const pkhMatch = body.match(/^pkh\((.*)\)$/)
  const shMultiMatch = body.match(/^sh\((sortedmulti|multi)\((.*)\)\)$/)
  if (pkhMatch) {
    scriptType = 'pkh'
    const keyExpr = pkhMatch[1]!
    if (keyExpr.includes(',')) return fail('unsupported_descriptor', 'pkh descriptor must contain one key')
    keyExpressions = [keyExpr]
  } else if (shMultiMatch) {
    scriptType = 'sh-multisig'
    sortedMulti = shMultiMatch[1] === 'sortedmulti'
    const inner = splitTopLevel(shMultiMatch[2]!)
    if (inner.length < 2) return fail('unsupported_descriptor', 'Multisig descriptor is incomplete')
    if (!/^\d+$/.test(inner[0]!)) return fail('unsupported_descriptor', 'Invalid multisig threshold')
    threshold = Number(inner[0])
    keyExpressions = inner.slice(1)
    if (threshold < 1 || threshold > keyExpressions.length || keyExpressions.length > 16) {
      return fail('unsupported_descriptor', 'Invalid multisig threshold or key count')
    }
  } else {
    return fail('unsupported_descriptor', 'Only pkh(...) and sh(multi(...)) / sh(sortedmulti(...)) descriptors are supported')
  }

  const parsedKeys = keyExpressions.map(parseKeyExpression)
  for (const parsed of parsedKeys) {
    if (!parsed.success) return parsed
  }
  const signers = parsedKeys.map((parsed) => (parsed as { value: { signer: DescriptorSigner } }).value.signer)

  if (scriptType === 'pkh' && signers.length !== 1) {
    return fail('unsupported_descriptor', 'pkh descriptor must contain exactly one key')
  }

  const keyNetworks: Array<'mainnet' | 'testnet'> = []
  for (const signer of signers) {
    const checked = normalizeXpub(signer.xpub)
    if (!checked.success) return checked
    keyNetworks.push(checked.value.network)
  }
  const mainnetKeyCount = keyNetworks.filter((keyNetwork) => keyNetwork === 'mainnet').length
  const testnetKeyCount = keyNetworks.length - mainnetKeyCount
  const expected = options.expectedNetwork

  if (
    expected === 'chipnet' &&
    options.convertMainnetXpubToTestnet === true &&
    mainnetKeyCount > 0
  ) {
    const converted = convertDescriptorXpubsToTpub(raw)
    if (!converted.success) return converted
    if (converted.value.converted > 0) {
      const reparsed = parseColdConnectDescriptor(converted.value.text, {
        expectedNetwork: expected,
        convertMainnetXpubToTestnet: false
      })
      if (!reparsed.success) return reparsed
      return ok({ ...reparsed.value, convertedFromMainnetXpub: true })
    }
  }

  if (mainnetKeyCount > 0 && testnetKeyCount > 0) {
    return fail('network_mismatch', 'Descriptor mixes mainnet and testnet keys')
  }
  const keyNetwork: 'mainnet' | 'testnet' = mainnetKeyCount > 0 ? 'mainnet' : 'testnet'
  if (expected) {
    if (expected === 'mainnet' && keyNetwork !== 'mainnet') {
      return fail('network_mismatch', 'Descriptor is for testnet but the app is on mainnet')
    }
    if (expected !== 'mainnet' && keyNetwork !== 'testnet') {
      return fail('network_mismatch', 'Descriptor is for mainnet but the app is on testnet/chipnet')
    }
  }
  const network: NetworkName = expected ?? keyNetwork

  const descriptor: ColdConnectDescriptor = {
    version: '1.0',
    network,
    scriptType,
    threshold,
    signers,
    sortedMulti,
    branchRange,
    firstAddress,
    descriptor: body,
    checksum,
    checksumValid: Boolean(checksum),
    source,
    raw
  }

  if (firstAddress) {
    try {
      const derived = deriveDescriptorAddress(descriptor, 0, 0)
      if (!addressesMatch(derived.address, firstAddress)) {
        return fail('address_mismatch', 'First address in BSMS record does not match the descriptor')
      }
    } catch (error) {
      return fail('invalid_path', error instanceof Error ? error.message : String(error))
    }
  }

  return ok(descriptor)
}

export const buildColdConnectBsms = (descriptor: Omit<ColdConnectDescriptor, 'checksum' | 'checksumValid' | 'raw' | 'descriptor'>) => {
  const keys = descriptor.signers.map((signer) => {
    const path = signer.path.replace(/^m\//, '')
    return `[${signer.masterFingerprint}/${path}]${signer.xpub}/${descriptor.branchRange === '/0/*,/1/*' ? '0/*' : '<0;1>/*'}`
  })
  const body =
    descriptor.scriptType === 'pkh'
      ? `pkh(${keys[0]})`
      : `sh(${descriptor.sortedMulti ? 'sortedmulti' : 'multi'}(${descriptor.threshold},${keys.join(',')}))`
  return [
    'BSMS 1.0',
    `${body}#${descriptorChecksum(body)}`,
    '/0/*,/1/*',
    descriptor.firstAddress ?? ''
  ].join('\n')
}
