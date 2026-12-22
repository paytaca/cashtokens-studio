import { defineStore } from 'pinia'
import { ref } from 'vue'
import { LocalStorage } from 'quasar'
import type { ColdConnectDescriptor } from 'src/core/cold-connect'

export type WalletConnectionType = 'walletconnect' | 'wizardconnect' | 'coldconnect'

interface PersistedWalletConnection {
  connectionType?: WalletConnectionType | null
  coldConnectDescriptor?: ColdConnectDescriptor | null
}

const STORAGE_KEY = 'ct_studio_wallet_connection'

export const useWalletStore = defineStore('wallet-store', () => {
  const connectionType = ref<WalletConnectionType | null>(null)
  const coldConnectDescriptor = ref<ColdConnectDescriptor | null>(null)
  const hydrated = ref(false)

  const persist = () => {
    const payload: PersistedWalletConnection = {
      connectionType: connectionType.value,
      coldConnectDescriptor: connectionType.value === 'coldconnect' ? coldConnectDescriptor.value : null
    }
    try {
      LocalStorage.set(STORAGE_KEY, payload)
    } catch (error) {
      console.error('Failed to persist wallet connection state:', error)
    }
  }

  const hydrate = () => {
    if (hydrated.value) return
    hydrated.value = true
    try {
      const stored = LocalStorage.getItem(STORAGE_KEY) as PersistedWalletConnection | null
      if (!stored || typeof stored !== 'object') return
      if (
        stored.connectionType === 'walletconnect' ||
        stored.connectionType === 'wizardconnect' ||
        stored.connectionType === 'coldconnect'
      ) {
        connectionType.value = stored.connectionType
      }
      if (stored.coldConnectDescriptor && typeof stored.coldConnectDescriptor === 'object') {
        coldConnectDescriptor.value = stored.coldConnectDescriptor
      }
    } catch (error) {
      console.error('Failed to restore wallet connection state:', error)
    }
  }

  const setConnectionType = (type: WalletConnectionType) => {
    connectionType.value = type
    if (type !== 'coldconnect') coldConnectDescriptor.value = null
    persist()
  }

  const setColdConnectDescriptor = (descriptor: ColdConnectDescriptor | null) => {
    coldConnectDescriptor.value = descriptor
    if (descriptor) connectionType.value = 'coldconnect'
    persist()
  }

  const clearConnection = () => {
    connectionType.value = null
    coldConnectDescriptor.value = null
    persist()
  }

  return {
    connectionType,
    coldConnectDescriptor,
    hydrated,
    hydrate,
    setConnectionType,
    setColdConnectDescriptor,
    clearConnection
  }
})
