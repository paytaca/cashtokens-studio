import { Dexie, EntityTable } from 'dexie';
import { Registry, IdentitySnapshot, NftType } from './bcmr/bcmr-v2.schema';
import { UtxoTxid, UtxoVout, UtxoWithPath } from './types';
import { CompactRegistry } from './bcmr/types';
import type { ColdConnectDescriptor } from './cold-connect/types';
import { toProvisionalTxid } from './activity';

export type BumpArtifact = {
  contentHash: string,
  uris: string[],
  cid: string,
  registry: Blob // Release candidate
}

export type RegistryRecordStatus = 'new' | 'published' | 'modified' | 'deleted'

export type RegistryRecord = {
  id: number,
  authbase: string,
  contentHash: string,
  publicationUris: string[],
  /** Verbatim on-chain publication chunks, kept for debugging/reference. */
  originalUris?: string[],
  authhead?: string,
  rawRegistry: Blob,
  registry: CompactRegistry,
  registryIdentity: string | `offchain:${string}`;
  bumpArtifact?: BumpArtifact,
  status: RegistryRecordStatus,
  identities?: string[] // [`authbase:timestamp:[category]`, ...]
  categories?: string[]
}

export type ParsedRegistryRecord = Omit<RegistryRecord, 'rawRegistry'>

export type IdentitySnapshotRecord = {
  id: number,
  contentHash: string,
  authbase: string,
  timestamp: string,
  category: string,
  registryIdentity: string | `offchain:${string}`,
  identitySnapshot: IdentitySnapshot & Record<string, any>,
  /**
   * NftType keys found on this identity snapshot
   */
  nftTypeKeys: string[],
  status: RegistryRecordStatus
}

export type NftRecord = {
  id: number,
  contentHash: string,
  authbase: string,
  timestamp: string,
  category: string,
  type: string,
  nft: NftType,
  status: RegistryRecordStatus
}

export type UtxoRecord = UtxoWithPath & {
  walletId: string,
  id: `${UtxoTxid}:${UtxoVout}`,
}

/**
 * Last known authheads for a wallet, written after every successful `loadAuthheads` run so pages
 * can render rows instantly on the next boot. The payload is libauth-stringified (`stringify` /
 * `parseLibauthStringified`): it survives `bigint` and `Uint8Array` fields, and — unlike handing
 * the reactive array to IndexedDB — cannot hit structured-clone `DataCloneError` on Vue proxies.
 */
export type AuthheadSnapshotRecord = {
  walletId: string,
  payload: string,
  savedAt: number,
}

export type MaybeUtxoRecord = Omit<UtxoRecord, 'id' | 'walletId'> & {
  id?: `${UtxoTxid}:${UtxoVout}`
  walletId?: string
}

export type ActivityStatus = 'pending' | 'success' | 'failed'

export type ActivityRecord = {
  id?: number,
  event: string,
  timestamp: number,
  txid?: string,
  status: ActivityStatus
  /** Unsigned, partial, or fully signed PSBT for recoverable Cold Connect activity. */
  psbtBase64?: string
  /** Descriptor snapshot used to summarize and validate the stored PSBT. */
  descriptor?: ColdConnectDescriptor
  /** Final txid known once signatures are complete, before broadcast succeeds. */
  finalTxid?: string
  /** Fully signed raw transaction hex ready to broadcast. */
  signedTransactionHex?: string
}

class CashtokensStudioDB extends Dexie {

  registry!: EntityTable<RegistryRecord, 'id'>
  identitySnapshot!: EntityTable<IdentitySnapshotRecord, 'id'>
  nfts!: EntityTable<NftRecord, 'id'>
  utxo!: EntityTable<UtxoRecord, 'id'>
  activity!: EntityTable<ActivityRecord, 'id'>
  authheadSnapshot!: EntityTable<AuthheadSnapshotRecord, 'walletId'>

  constructor(network: 'chipnet' | 'mainnet') {
    super(`CashtokensStudioDB${network}`);
    this.version(1).stores({
      registry: '++id, contentHash, authbase, *categories, registryIdentity',
      identitySnapshot: '++id, contentHash, [contentHash+authbase+timestamp], authbase, timestamp, category',
      nfts: '++id, [contentHash+authbase+timestamp+type], [contentHash+authbase+timestamp+status], contentHash, authbase, timestamp, category, type',
      utxo: 'id, walletId',
      activity: '++id, event, timestamp, status'
    })
    // Authhead snapshot cache: one row per wallet fingerprint (see saveAuthheadSnapshot).
    this.version(2).stores({
      authheadSnapshot: 'walletId',
    })
    // v3: wallet ids changed from raw index-0 addresses to hashed identities (`ctswz…`/`ctswc…`,
    // see core/wallet/wallet-cache-id), so every v2 row sits under a key nothing will look up
    // again. The payload is a rebuildable cache — drop it once instead of carrying dead rows.
    this.version(3).stores({}).upgrade((transaction) =>
      transaction.table('authheadSnapshot').clear()
    )
  }

  async saveUtxos(utxos: MaybeUtxoRecord[], walletId: string) {
    const normalizedNetworkUtxos: UtxoRecord[] = utxos.map((u) => ({
      ...u,
      id: u.id ?? `${u.txid}:${u.vout}`,
      walletId: u.walletId ?? walletId,
    }));

    await this.transaction('rw', this.utxo, async () => {
      // 1. Smoothly insert/overwrite incoming data
      await this.utxo.bulkPut(normalizedNetworkUtxos);

      // 2. Fetch all local primary keys belonging ONLY to this specific type
      const collection = this.utxo.where('walletId').equals(walletId)

      const localKeysOfThisType = await collection.primaryKeys();

      // 3. Create a matching map for rapid verification
      const networkKeySet = new Set(
        normalizedNetworkUtxos.map(u => u.id)
      );

      // 4. Identify old entries of this type that are missing from the fresh server dataset
      const keysToPurge = localKeysOfThisType.filter(
        (id) => !networkKeySet.has(id)
      );

      // 5. Purge only the spent UTXOs of this particular type
      if (keysToPurge.length > 0) {
        await this.utxo.bulkDelete(keysToPurge);
      }
    });
  }

  async getUtxos(walletId: string): Promise<UtxoRecord[]> {
    return await this.utxo
      .where('walletId')
      .equals(walletId)
      .toArray();
  }

  async getAuthheadSnapshot(walletId: string): Promise<AuthheadSnapshotRecord | undefined> {
    return await this.authheadSnapshot.get(walletId)
  }

  async saveAuthheadSnapshot(params: { walletId: string, payload: string }): Promise<void> {
    if (typeof params.payload !== 'string') {
      // IndexedDB's structured clone fails with a cryptic DataCloneError on non-strings —
      // fail loudly with the actual contract instead.
      throw new Error('authheadSnapshot payload must be a libauth-stringified string')
    }
    await this.authheadSnapshot.put({
      walletId: params.walletId,
      payload: params.payload,
      savedAt: Date.now(),
    })
  }

  /**
   * Drops all cached UTXO records linked to a specific walletId instantly.
   * Useful when a user signs out, deletes an account, or requests a hard resync.
   */
  async clearWalletUtxos(walletId: string): Promise<void> {
    // Encapsulate inside a read-write transaction for safety
    await this.transaction('rw', this.utxo, async () => {
      const keysToRemove = await this.utxo
        .where('walletId')
        .equals(walletId)
        .primaryKeys();

      if (keysToRemove.length > 0) {
        await this.utxo.bulkDelete(keysToRemove);
      }
    });
  }

  async saveActivity(params: {
    event: string,
    txid?: string,
    status: ActivityStatus,
    psbtBase64?: string,
    descriptor?: ColdConnectDescriptor,
    finalTxid?: string,
    signedTransactionHex?: string
  }): Promise<number | undefined> {
    // A recovered Cold Connect transaction is saved as pending first. When the signing page
    // broadcasts it, its success save should complete that same row instead of adding a duplicate.
    if (params.status === 'success' && params.txid) {
      const provisionalTxid = toProvisionalTxid(params.txid)
      const recoverableRecord = await this.activity
        .filter((record) =>
          (record.status === 'pending' || record.status === 'failed') &&
          (record.finalTxid === params.txid ||
            record.txid === params.txid ||
            record.txid === provisionalTxid)
        )
        .first()
      if (recoverableRecord?.id !== undefined) {
        await this.activity.update(recoverableRecord.id, {
          event: params.event,
          timestamp: Date.now(),
          txid: params.txid,
          status: 'success'
        })
        return recoverableRecord.id
      }
      // Another broadcast attempt may already have completed this transaction.
      const existingSuccess = await this.activity
        .filter((record) => record.status === 'success' && record.txid === params.txid)
        .first()
      if (existingSuccess?.id !== undefined) return existingSuccess.id
    }
    return await this.activity.add({
      event: params.event,
      timestamp: Date.now(),
      txid: params.txid,
      status: params.status,
      ...(params.psbtBase64 ? { psbtBase64: params.psbtBase64 } : {}),
      ...(params.descriptor ? { descriptor: params.descriptor } : {}),
      ...(params.finalTxid ? { finalTxid: params.finalTxid } : {}),
      ...(params.signedTransactionHex ? { signedTransactionHex: params.signedTransactionHex } : {})
    })
  }

  async getActivity(id: number): Promise<ActivityRecord | undefined> {
    return await this.activity.get(id)
  }

  async updateActivity(id: number, patch: Partial<Omit<ActivityRecord, 'id'>>): Promise<void> {
    await this.activity.update(id, patch)
  }

  async setRegistryPublished(authbase: string, contentHash: string): Promise<void> {
    const record = await this.registry.where({ authbase, contentHash }).first()
    if (record) {
      await this.registry.update(record.id!, { status: 'published' })
    }
  }

  async createNftRecord(params: {
    contentHash: string,
    authbase: string,
    timestamp: string,
    category: string,
    type: string,
    nft: NftType,
    status?: RegistryRecordStatus
  }): Promise<NftRecord> {
    const existing = await this.nfts
      .where('[contentHash+authbase+timestamp+type]')
      .equals([params.contentHash, params.authbase, params.timestamp, params.type])
      .first()

    if (existing) {
      return existing
    }

    const record: Omit<NftRecord, 'id'> = {
      contentHash: params.contentHash,
      authbase: params.authbase,
      timestamp: params.timestamp,
      category: params.category,
      type: params.type,
      nft: params.nft,
      status: params.status || 'new'
    }

    const id = await this.nfts.add(record)
    return { ...record, id }
  }

  async updateNftRecord(params: {
    contentHash: string,
    authbase: string,
    timestamp: string,
    type: string,
    nft: NftType
  }): Promise<NftRecord> {
    const existing = await this.nfts
      .where('[contentHash+authbase+timestamp+type]')
      .equals([params.contentHash, params.authbase, params.timestamp, params.type])
      .first()

    if (!existing) {
      throw new Error(`NftRecord not found for type ${params.type}`)
    }

    const nftEqual = JSON.stringify(existing.nft) === JSON.stringify(params.nft)
    if (nftEqual) return existing

    const updated: NftRecord = {
      ...existing,
      nft: params.nft,
      status: existing.status === 'published' ? 'modified' : existing.status,
    }

    await this.nfts.put(updated)
    return updated
  }

  async setNftRecordStatus(params: {
    contentHash: string,
    authbase: string,
    timestamp: string,
    type: string,
    status: RegistryRecordStatus
  }): Promise<void> {
    const record = await this.nfts
      .where('[contentHash+authbase+timestamp+type]')
      .equals([params.contentHash, params.authbase, params.timestamp, params.type])
      .first()

    if (!record) return

    const nextStatus: RegistryRecordStatus =
      params.status === 'modified' && record.status === 'new'
        ? record.status
        : params.status;

    await this.nfts.put({ ...record, status: nextStatus })
  }

  async setNftRecordsPublished(params: {
    contentHash: string,
    authbase: string,
    timestamp: string,
    types: string[]
  }): Promise<void> {
    await this.transaction('rw', this.nfts, async () => {
      for (const type of params.types) {
        const record = await this.nfts
          .where('[contentHash+authbase+timestamp+type]')
          .equals([params.contentHash, params.authbase, params.timestamp, type])
          .first()
        if (record) {
          await this.nfts.put({ ...record, status: 'published' })
        }
      }
    })
  }

  async createNewRegistry(params: {
    authbase: string,
    contentHash: string,
    publicationUris: string[],
    originalUris?: string[],
    rawRegistry: Blob
  }): Promise<ParsedRegistryRecord> {
    const text = await params.rawRegistry.text()
    const parsedRegistry = JSON.parse(text) as Registry
    const compactRegistry = this.toCompactRegistry(parsedRegistry)

    const registryRecord: Omit<RegistryRecord, 'id'> = {
      authbase: params.authbase,
      contentHash: params.contentHash,
      publicationUris: params.publicationUris,
      originalUris: params.originalUris ?? params.publicationUris,
      rawRegistry: params.rawRegistry,
      registry: compactRegistry,
      registryIdentity: '',
      status: 'new'
    }

    const id = await this.registry.add(registryRecord)
    const { rawRegistry, ...rest } = registryRecord
    return { ...rest, id }
  }

  private toCompactRegistry(registry: Registry): CompactRegistry {
    if (!registry.identities) return registry as unknown as CompactRegistry
    const identities = Object.keys(registry.identities)
    const identitiesMap = identities.reduce((acc: { [authbase: string]: string[] }, authbase: string) => {
      acc[authbase] = Object.keys(registry.identities![authbase] || {}).sort((a, b) => b.localeCompare(a))
      return acc
    }, {} as { [authbase: string]: string[] })
    return { ...registry, identities: identitiesMap }
  }

}

export const db = new CashtokensStudioDB(import.meta.env.VITE_BCH_NETWORK)

