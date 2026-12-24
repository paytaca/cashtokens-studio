/** Marks an activity txid whose transaction has not been broadcast yet. */
export const PROVISIONAL_TXID_PREFIX = '!'

export const toProvisionalTxid = (txid: string) => `${PROVISIONAL_TXID_PREFIX}${txid}`

export const isProvisionalTxid = (txid?: string | null): txid is string =>
  Boolean(txid?.startsWith(PROVISIONAL_TXID_PREFIX))

export const stripProvisionalTxid = (txid: string) =>
  isProvisionalTxid(txid) ? txid.slice(PROVISIONAL_TXID_PREFIX.length) : txid
