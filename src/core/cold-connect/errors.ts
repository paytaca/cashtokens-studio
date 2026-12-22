export type ColdConnectErrorCode =
  | 'invalid_bsms'
  | 'missing_checksum'
  | 'checksum_mismatch'
  | 'unsupported_descriptor'
  | 'invalid_xpub'
  | 'network_mismatch'
  | 'invalid_path'
  | 'address_mismatch'
  | 'invalid_psbt'
  | 'unsupported_psbt_version'
  | 'missing_prev_tx'
  | 'token_mismatch'
  | 'invalid_signature'
  | 'missing_signatures'
  | 'already_finalized'
  | 'invalid_final_script'
  | 'unsupported_sighash'
  | 'unsupported_input'
  | 'invalid_payload'
  | 'incomplete_ur'
  | 'fingerprint_mismatch'
  | 'unknown_error'

export class ColdConnectError extends Error {
  declare readonly code: ColdConnectErrorCode
  declare readonly detail?: string

  constructor(code: ColdConnectErrorCode, detail?: string) {
    super(detail || code)
    this.name = 'ColdConnectError'
    this.code = code
    this.detail = detail
  }
}

export type CoreResult<T> =
  | { success: true; value: T }
  | { success: false; code: ColdConnectErrorCode; detail?: string }

export const ok = <T>(value: T): CoreResult<T> => ({ success: true, value })

export const fail = <T = never>(code: ColdConnectErrorCode, detail?: string): CoreResult<T> => ({
  success: false,
  code,
  detail
})

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)
