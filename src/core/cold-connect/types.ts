import type { TokenCapability } from './token'

export type NetworkName = 'mainnet' | 'testnet' | 'chipnet'
export type ScriptType = 'pkh' | 'sh-multisig'

export interface DescriptorSigner {
  masterFingerprint: string
  /** Normalized standard xpub/tpub. */
  xpub: string
  /** Account-level origin path, e.g. `m/44'/145'/0'`. */
  path: string
  keyExpression: string
}

export interface ColdConnectDescriptor {
  version: string
  network: NetworkName
  scriptType: ScriptType
  threshold: number
  signers: DescriptorSigner[]
  sortedMulti: boolean
  branchRange: string
  firstAddress?: string
  descriptor: string
  checksum?: string
  checksumValid: boolean
  source: 'bsms' | 'descriptor'
  raw: string
  /** True when a mainnet xpub descriptor was explicitly converted to tpub for chipnet. */
  convertedFromMainnetXpub?: boolean
}

export interface TokenSummary {
  category: string
  amount: bigint
  nft?: {
    capability: TokenCapability | string
    commitment: string
  }
}

export interface PsbtEntry {
  key: Uint8Array
  value: Uint8Array
}

export interface PsbtMap {
  entries: PsbtEntry[]
}

export interface RawPsbt {
  global: PsbtMap
  inputs: PsbtMap[]
  outputs: PsbtMap[]
  /** paytaca-app writes one extra `00` between the input and output map sections. */
  inputSectionPadding?: boolean
}

export interface PsbtInputSummary {
  index: number
  txid: string
  vout: number
  valueSatoshis: bigint | null
  address: string | null
  token?: TokenSummary
  path: string | null
  owned: boolean
  signatureCount: number
  requiredSignatures: number
}

export interface PsbtOutputSummary {
  index: number
  address: string | null
  scriptType: 'p2pkh' | 'p2sh' | 'nonstandard'
  lockingBytecode: string
  valueSatoshis: bigint
  token?: TokenSummary
  isChange: boolean
  path?: string
}

export interface TokenChangeSummary {
  category: string
  inputAmount: bigint
  outputAmount: bigint
  delta: bigint
  nftInputs: number
  nftOutputs: number
}

export interface PsbtSummary {
  psbtVersion: number | null
  txVersion: number
  locktime: number
  inputs: PsbtInputSummary[]
  outputs: PsbtOutputSummary[]
  totalInputSatoshis: bigint | null
  totalOutputSatoshis: bigint
  feeSatoshis: bigint | null
  tokenChanges: TokenChangeSummary[]
}

export interface InputSignatureStatus {
  index: number
  valid: boolean
  collected: number
  required: number
  error?: string
}

export interface SignedPsbtValidation {
  complete: boolean
  partial: boolean
  inputStatuses: InputSignatureStatus[]
  summary: PsbtSummary
  rawTransactionHex?: string
  txid?: string
  /** Scanned PSBT including all partial signatures, suitable for the next co-signer. */
  partiallySignedPsbtBase64?: string
}
