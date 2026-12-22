import {
  binToHex,
  cashAddressToLockingBytecode,
  decodeCashAddress,
  decodeHdPublicKey,
  deriveHdPathRelative,
  encodeCashAddress,
  encodeLockingBytecodeP2pkh,
  encodeLockingBytecodeP2sh20,
  hash160,
  lockingBytecodeToCashAddress
} from 'bitauth-libauth-v3'
import type { ColdConnectDescriptor, NetworkName, TokenSummary } from './types'

export interface ParsedMultisigRedeemScript {
  m: number
  n: number
  publicKeys: Uint8Array[]
}

export const addressPrefixForNetwork = (network: NetworkName) =>
  network === 'mainnet' ? 'bitcoincash' : 'bchtest'

export const bytesEqual = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export const compareBytes = (a: Uint8Array, b: Uint8Array) => {
  const length = Math.min(a.length, b.length)
  for (let i = 0; i < length; i++) {
    if (a[i] !== b[i]) return a[i]! - b[i]!
  }
  return a.length - b.length
}

export const derivePublicKey = (xpub: string, relativePath: string): Uint8Array => {
  const decoded = decodeHdPublicKey(xpub)
  if (typeof decoded === 'string') throw new Error(decoded)
  const child = deriveHdPathRelative(decoded.node, relativePath)
  if (typeof child === 'string') throw new Error(child)
  return child.publicKey
}

export const p2pkhLockingBytecode = (publicKey: Uint8Array) =>
  encodeLockingBytecodeP2pkh(hash160(publicKey))

export const p2shLockingBytecode = (redeemScript: Uint8Array) =>
  encodeLockingBytecodeP2sh20(hash160(redeemScript))

export const buildMultisigRedeemScript = (threshold: number, publicKeys: Uint8Array[]): Uint8Array => {
  if (threshold < 1 || threshold > 16 || publicKeys.length < threshold || publicKeys.length > 16) {
    throw new Error('Unsupported multisig threshold')
  }
  const parts: number[] = [0x50 + threshold]
  for (const publicKey of publicKeys) {
    if (publicKey.length !== 33) throw new Error('Multisig requires compressed public keys')
    parts.push(0x21, ...publicKey)
  }
  parts.push(0x50 + publicKeys.length, 0xae)
  return Uint8Array.from(parts)
}

export const parseMultisigRedeemScript = (script: Uint8Array): ParsedMultisigRedeemScript | null => {
  if (script.length < 4) return null
  const first = script[0]!
  if (first < 0x51 || first > 0x60) return null
  const m = first - 0x50
  const publicKeys: Uint8Array[] = []
  let cursor = 1
  while (cursor < script.length) {
    const opcode = script[cursor]!
    if (opcode !== 0x21) break
    if (cursor + 34 > script.length) return null
    const publicKey = script.slice(cursor + 1, cursor + 34)
    if (publicKey[0] !== 0x02 && publicKey[0] !== 0x03) return null
    publicKeys.push(publicKey)
    cursor += 34
  }
  if (publicKeys.length === 0 || cursor + 2 !== script.length) return null
  const nOpcode = script[cursor]!
  if (nOpcode < 0x51 || nOpcode > 0x60) return null
  const n = nOpcode - 0x50
  if (script[cursor + 1] !== 0xae) return null
  if (n !== publicKeys.length || m < 1 || m > n || n > 16) return null
  return { m, n, publicKeys }
}

export const p2pkhAddressFromPublicKey = (publicKey: Uint8Array, network: NetworkName) => {
  const bytecode = p2pkhLockingBytecode(publicKey)
  const encoded = lockingBytecodeToCashAddress({
    prefix: addressPrefixForNetwork(network) as 'bitcoincash' | 'bchtest',
    bytecode
  })
  if (typeof encoded === 'string') throw new Error(encoded)
  return encoded.address
}

export const p2shAddressFromRedeemScript = (redeemScript: Uint8Array, network: NetworkName) => {
  const bytecode = p2shLockingBytecode(redeemScript)
  const encoded = lockingBytecodeToCashAddress({
    prefix: addressPrefixForNetwork(network) as 'bitcoincash' | 'bchtest',
    bytecode
  })
  if (typeof encoded === 'string') throw new Error(encoded)
  return encoded.address
}

export const lockingBytecodeToAddress = (lockingBytecode: Uint8Array, network: NetworkName) => {
  const encoded = lockingBytecodeToCashAddress({
    prefix: addressPrefixForNetwork(network) as 'bitcoincash' | 'bchtest',
    bytecode: lockingBytecode
  })
  return typeof encoded === 'string' ? null : encoded.address
}

export const toTokenAwareAddress = (address: string) => {
  const decoded = decodeCashAddress(address)
  if (typeof decoded === 'string') throw new Error(decoded)
  if (decoded.type.includes('WithTokens')) return address
  const encoded = encodeCashAddress({
    ...decoded,
    throwErrors: true,
    type: `${decoded.type as 'p2pkh' | 'p2sh'}WithTokens`
  })
  return encoded.address
}

export interface DerivedDescriptorAddress {
  branch: 0 | 1
  index: number
  relativePath: string
  path: string
  address: string
  lockingBytecode: Uint8Array
  publicKeys: Uint8Array[]
  redeemScript?: Uint8Array
}

export const deriveDescriptorAddress = (
  descriptor: ColdConnectDescriptor,
  branch: 0 | 1,
  index: number
): DerivedDescriptorAddress => {
  const relativePath = `${branch}/${index}`
  const publicKeys = descriptor.signers.map((signer) => derivePublicKey(signer.xpub, relativePath))

  if (descriptor.scriptType === 'sh-multisig') {
    const ordered = descriptor.sortedMulti ? [...publicKeys].sort(compareBytes) : publicKeys
    const redeemScript = buildMultisigRedeemScript(descriptor.threshold, ordered)
    const lockingBytecode = p2shLockingBytecode(redeemScript)
    return {
      branch,
      index,
      relativePath,
      path: `${descriptor.signers[0]!.path}/${relativePath}`,
      address: p2shAddressFromRedeemScript(redeemScript, descriptor.network),
      lockingBytecode,
      publicKeys,
      redeemScript
    }
  }

  const publicKey = publicKeys[0]!
  const lockingBytecode = p2pkhLockingBytecode(publicKey)
  return {
    branch,
    index,
    relativePath,
    path: `${descriptor.signers[0]!.path}/${relativePath}`,
    address: p2pkhAddressFromPublicKey(publicKey, descriptor.network),
    lockingBytecode,
    publicKeys,
    redeemScript: undefined
  }
}

export const addressesMatch = (a: string, b: string) => {
  try {
    const left = cashAddressToLockingBytecode(a)
    const right = cashAddressToLockingBytecode(b)
    if (typeof left === 'string' || typeof right === 'string') return a.toLowerCase() === b.toLowerCase()
    return bytesEqual(left.bytecode, right.bytecode)
  } catch {
    return a.toLowerCase() === b.toLowerCase()
  }
}

export const tokenSummaryFromOutput = (output: {
  token?: {
    category: Uint8Array
    amount: bigint
    nft?: { capability: string; commitment: Uint8Array }
  }
}): TokenSummary | undefined => {
  if (!output.token) return undefined
  return {
    category: binToHex(output.token.category),
    amount: output.token.amount,
    ...(output.token.nft
      ? {
          nft: {
            capability: output.token.nft.capability,
            commitment: binToHex(output.token.nft.commitment)
          }
        }
      : {})
  }
}
