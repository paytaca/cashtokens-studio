import type { SignTransactionRequest } from '@wizardconnect/core'
import { binToHex, decodeTransaction, encodeTransaction, hashTransaction, hexToBin, type TransactionCommon } from 'bitauth-libauth-v3'
import {
  ColdConnectError,
  buildPsbtV145,
  summarizePsbtBase64,
  validateSignedPsbt,
  type ColdConnectDescriptor,
  type PsbtSummary,
  type SignedPsbtValidation
} from 'src/core/cold-connect'
import { fetchTransactionHex } from './electrum'

export interface PrepareColdConnectPsbtParams {
  request: SignTransactionRequest
  descriptor: ColdConnectDescriptor
}

export interface PreparedColdConnectPsbt {
  psbtBase64: string
  summary: PsbtSummary
  /** Txid of the unsigned transaction, used as a provisional activity txid. */
  unsignedTxid: string
}

const transactionHexFromRequest = (request: SignTransactionRequest): string => {
  const envelope = request.transaction as unknown as { transaction?: unknown }
  const payload = envelope?.transaction ?? request.transaction
  if (typeof payload === 'string') return payload.trim()
  if (payload && typeof payload === 'object') {
    try {
      return binToHex(encodeTransaction(payload as TransactionCommon))
    } catch (error) {
      throw new ColdConnectError(
        'invalid_psbt',
        `Could not encode transaction request: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
  throw new ColdConnectError('invalid_psbt', 'Sign request does not contain a transaction')
}

export const prepareColdConnectPsbt = async (
  params: PrepareColdConnectPsbtParams
): Promise<PreparedColdConnectPsbt> => {
  const transactionHex = transactionHexFromRequest(params.request)
  const decoded = decodeTransaction(hexToBin(transactionHex))
  if (typeof decoded === 'string') throw new ColdConnectError('invalid_psbt', decoded)

  const txids = [...new Set(decoded.inputs.map((input) => binToHex(input.outpointTransactionHash)))]
  const previousTransactions: Record<string, string> = {}

  const fetched = await Promise.all(
    txids.map(async (txid) => {
      try {
        const raw = await fetchTransactionHex(txid)
        return { txid, raw }
      } catch (error) {
        throw new ColdConnectError(
          'missing_prev_tx',
          `Could not fetch previous transaction ${txid}: ${error instanceof Error ? error.message : String(error)}`
        )
      }
    })
  )
  for (const item of fetched) previousTransactions[item.txid] = item.raw

  const { psbtBase64 } = buildPsbtV145({
    descriptor: params.descriptor,
    transactionHex,
    previousTransactions,
    inputPaths: params.request.inputPaths as Array<[number, string, number]>
  })

  return {
    psbtBase64,
    summary: summarizePsbtBase64(psbtBase64, params.descriptor),
    unsignedTxid: hashTransaction(hexToBin(transactionHex))
  }
}

export const validateColdConnectSignedPsbt = (params: {
  psbtBase64: string
  descriptor: ColdConnectDescriptor
}): SignedPsbtValidation => validateSignedPsbt(params)
