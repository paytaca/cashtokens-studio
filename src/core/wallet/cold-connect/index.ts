import type { HDWallet, Utxo, WatchWallet } from 'mainnet-js'
import type { UtxoWithPath, ExternalWallet } from '../types'
import { coldConnectCacheId } from '../wallet-cache-id'
import {
  deriveDescriptorAddress,
  toTokenAwareAddress,
  type DerivedDescriptorAddress
} from '../../cold-connect/multisig'
import type { ColdConnectDescriptor } from '../../cold-connect/types'

const GAP_LIMIT = 20
const ADDRESS_LOOKUP_LIMIT = 40

type AddressEntry = {
  branch: 0 | 1
  index: number
  pathName: 'receive' | 'change'
  derived: DerivedDescriptorAddress
}

type ReceiveFacade = {
  watchStatus: (callback: (status: string | null, address: string) => void) => Promise<unknown>
  getDepositAddress: (index?: number) => string
  getTokenDepositAddress: (index?: number) => string
}

export interface ColdConnectWalletOptions {
  ready?: boolean
  descriptor: ColdConnectDescriptor
}

/**
 * Watch-only wallet behind a Paytaca Cold Connect descriptor.
 *
 * Single-key descriptors use mainnet-js' HDWallet for gap-limit discovery. Multisig descriptors
 * derive P2SH addresses from the descriptor signers and watch each address through WatchWallet.
 */
export class ColdConnectExternalWallet implements ExternalWallet {
  ready: boolean | undefined
  initializing: boolean | undefined
  balance: bigint | undefined
  utxos: UtxoWithPath[] | undefined
  session: any
  receive?: ReceiveFacade
  network: 'chipnet' | 'mainnet' | 'testnet'
  descriptor: ColdConnectDescriptor

  private hdWallet?: HDWallet
  private watchWallets = new Map<string, WatchWallet>()
  private addressEntries = new Map<string, AddressEntry>()

  constructor(options: ColdConnectWalletOptions) {
    this.ready = options.ready
    this.descriptor = options.descriptor
    this.network = options.descriptor.network
    this.session = {
      paths:
        this.descriptor.scriptType === 'pkh'
          ? [{ name: 'receive', xpub: this.descriptor.signers[0]!.xpub }]
          : this.descriptor.signers.map((signer, index) => ({
              name: `signer-${index + 1}`,
              xpub: signer.xpub
            })),
      descriptor: this.descriptor
    }
  }

  private buildAddressEntries() {
    this.addressEntries.clear()
    for (const branch of [0, 1] as const) {
      for (let index = 0; index < ADDRESS_LOOKUP_LIMIT; index++) {
        const derived = deriveDescriptorAddress(this.descriptor, branch, index)
        this.addressEntries.set(derived.address, {
          branch,
          index,
          pathName: branch === 0 ? 'receive' : 'change',
          derived
        })
      }
    }
  }

  private async loadWalletClasses() {
    const mainnet = await import('mainnet-js')
    return this.network === 'mainnet'
      ? { HDWallet: mainnet.HDWallet, WatchWallet: mainnet.WatchWallet }
      : { HDWallet: mainnet.TestNetHDWallet, WatchWallet: mainnet.TestNetWatchWallet }
  }

  private async getWatchWallet(branch: 0 | 1, index: number): Promise<WatchWallet> {
    const key = `${branch}/${index}`
    const existing = this.watchWallets.get(key)
    if (existing) return existing
    const derived = deriveDescriptorAddress(this.descriptor, branch, index)
    const { WatchWallet: WatchWalletClass } = await this.loadWalletClasses()
    const instance = await WatchWalletClass.watchOnly(derived.address)
    this.watchWallets.set(key, instance)
    return instance
  }

  async initialize(): Promise<this> {
    try {
      this.initializing = true
      this.ready = false
      this.buildAddressEntries()
      const { HDWallet: HDWalletClass } = await this.loadWalletClasses()

      if (this.descriptor.scriptType === 'pkh') {
        const xpub = this.descriptor.signers[0]!.xpub
        this.hdWallet = await HDWalletClass.fromXPub(xpub)
        const receive = this.hdWallet as unknown as ReceiveFacade
        this.receive = {
          watchStatus: (callback) => receive.watchStatus(callback),
          getDepositAddress: (index) => this.getDepositAddress(index),
          getTokenDepositAddress: (index) => this.getTokenDepositAddress(index)
        }
      } else {
        const first = await this.getWatchWallet(0, 0)
        this.receive = {
          watchStatus: (callback) =>
            (first as unknown as { watchStatus: (cb: typeof callback) => Promise<unknown> }).watchStatus(callback),
          getDepositAddress: (index) => this.getDepositAddress(index),
          getTokenDepositAddress: (index) => this.getTokenDepositAddress(index)
        }
      }

      await this.getUtxos({ sync: true })
      this.ready = true
      return this
    } finally {
      this.initializing = false
    }
  }

  getDescriptor(): ColdConnectDescriptor {
    return this.descriptor
  }

  getDepositAddress(index = 0): string {
    if (this.descriptor.scriptType === 'pkh' && this.hdWallet) {
      return this.hdWallet.getDepositAddress(index)
    }
    return deriveDescriptorAddress(this.descriptor, 0, index).address
  }

  getTokenDepositAddress(index = 0): string {
    if (this.descriptor.scriptType === 'pkh' && this.hdWallet) {
      return this.hdWallet.getTokenDepositAddress(index)
    }
    return toTokenAwareAddress(this.getDepositAddress(index))
  }

  getCacheId(): string {
    return coldConnectCacheId(this.descriptor.descriptor)
  }

  getBalanceFromUtxos(utxos: Utxo[] | UtxoWithPath[]): bigint {
    const seen = new Map<string, Utxo>()
    let balance = 0n
    for (const utxo of utxos) {
      if (utxo.token) continue
      const key = `${utxo.txid}:${utxo.vout}`
      if (seen.has(key)) continue
      seen.set(key, utxo)
      balance += BigInt(utxo.satoshis)
    }
    return balance
  }

  async getBalance(options?: { sync?: boolean }): Promise<bigint | undefined> {
    if (!options?.sync) return this.balance
    const utxos = await this.getUtxos({ sync: true })
    return this.getBalanceFromUtxos(utxos)
  }

  private tagUtxo(utxo: Utxo, fallback?: AddressEntry): UtxoWithPath {
    const address = utxo.address ?? fallback?.derived.address ?? ''
    const entry = this.addressEntries.get(address)
    if (entry) {
      return {
        ...utxo,
        address,
        pathName: entry.pathName,
        addressIndex: entry.index
      }
    }
    if (fallback) {
      return {
        ...utxo,
        address,
        pathName: fallback.pathName,
        addressIndex: fallback.index
      }
    }
    // Fall back to the wallet cache for addresses discovered beyond the local lookup window.
    const cacheEntry = this.hdWallet?.walletCache?.get(address) as
      | { index?: number; change?: boolean }
      | undefined
    return {
      ...utxo,
      address,
      pathName: cacheEntry?.change ? 'change' : 'receive',
      addressIndex: cacheEntry?.index
    }
  }

  async getUtxos(options?: { sync?: boolean }): Promise<UtxoWithPath[]> {
    if (!options?.sync && this.utxos !== undefined) return this.utxos

    let collected: UtxoWithPath[] = []
    if (this.descriptor.scriptType === 'pkh' && this.hdWallet) {
      const raw = await this.hdWallet.getUtxos()
      collected = raw.map((utxo) => this.tagUtxo(utxo))
    } else {
      for (const branch of [0, 1] as const) {
        let start = 0
        while (true) {
          if (start > 1000) {
            throw new Error('Multisig address discovery exceeded the safety limit')
          }
          const indices = Array.from({ length: GAP_LIMIT }, (_, offset) => start + offset)
          const results = await Promise.allSettled(
            indices.map((index) =>
              this.getWatchWallet(branch, index).then((wallet) => wallet.getUtxos())
            )
          )
          const failure = results.find(
            (result): result is PromiseRejectedResult => result.status === 'rejected'
          )
          if (failure) {
            throw new Error(
              `Could not scan multisig addresses: ${failure.reason instanceof Error ? failure.reason.message : String(failure.reason)}`
            )
          }
          let foundAny = false
          results.forEach((result, position) => {
            if (result.status !== 'fulfilled' || result.value.length === 0) return
            foundAny = true
            const index = indices[position]!
            const fallback = this.addressEntries.get(
              deriveDescriptorAddress(this.descriptor, branch, index).address
            )
            for (const utxo of result.value) {
              collected.push(this.tagUtxo(utxo, fallback))
            }
          })
          if (!foundAny) break
          start += GAP_LIMIT
        }
      }
    }

    const unique = new Map<string, UtxoWithPath>()
    for (const utxo of collected) unique.set(`${utxo.txid}:${utxo.vout}`, utxo)
    this.utxos = [...unique.values()]
    this.balance = this.getBalanceFromUtxos(this.utxos)
    return this.utxos
  }

  async getGenesisInputUtxos(options?: { sync?: boolean }): Promise<UtxoWithPath[]> {
    if (!options?.sync && this.utxos !== undefined) {
      return this.utxos.filter((utxo) => !utxo.token && Number(utxo.vout) === 0)
    }
    const utxos = await this.getUtxos({ sync: true })
    return utxos.filter((utxo) => !utxo.token && Number(utxo.vout) === 0)
  }

  getWalletType(): 'coldconnect' {
    return 'coldconnect'
  }

  async sync(): Promise<void> {
    if (!this.ready) return
    await this.getUtxos({ sync: true })
  }
}
