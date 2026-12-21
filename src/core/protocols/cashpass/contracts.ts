import { Contract, type AddressType, type Network } from 'cashscript'
import { binToHex } from 'bitauth-libauth-v3'
import { CustomElectrumNetworkProvider } from '../../../services/electrum'
import cashierArtifact from './contracts/CashpassCashier.json' with { type: 'json' }
import tierMinterArtifact from './contracts/CashpassTicketMinter.json' with { type: 'json' }
import sellerArtifact from './contracts/CashpassTicketSeller.json' with { type: 'json' }

type ContractOptions = {
    network?: Network
}

type HexOrBytes = string | Uint8Array

function toHex(value: HexOrBytes): string {
    return typeof value === 'string' ? value.replace(/^0x/, '') : binToHex(value)
}

/**
 * CashScript encodes `bytes32` arguments in the same reversed order the AuthGuard uses for its
 * `tokenId`, so a ticket category has to be byte-reversed before it is passed to a constructor.
 */
function toContractCategory(category: string): string {
    const bytes = category.match(/[a-fA-F0-9]{2}/g)
    if (!bytes || bytes.length !== 32) {
        throw new Error('Ticket category must be a 32-byte hex string')
    }
    return bytes.reverse().join('')
}

function createContractOptions(options: ContractOptions) {
    return {
        provider: new CustomElectrumNetworkProvider(options.network || 'mainnet'),
        addressType: 'p2sh20' as AddressType,
    }
}

export type CreateCashierContractOptions = ContractOptions & {
    ownerPkh: string
    ownerLockingBytecode: HexOrBytes
    eventEndTime: number | bigint
}

/** Creates the cashier contract that receives sale proceeds until the event ends. */
export function createCashierContract(options: CreateCashierContractOptions) {
    return new Contract(
        cashierArtifact,
        [toHex(options.ownerPkh), toHex(options.ownerLockingBytecode), BigInt(options.eventEndTime)],
        createContractOptions(options)
    )
}

export type CreateTicketMinterContractOptions = ContractOptions & {
    /** Category of the event tickets (the genesis txid). */
    ticketCategory: string
    /** Category of the AuthKey NFT that must be returned by every mint. */
    authkeyCategory: string
    /** Locking bytecode of the AuthGuard contract that holds the event authhead. */
    authguardLockingBytecode: HexOrBytes
}

/**
 * Creates the per-tier minter contract. Every tier shares one address; the tier byte lives in
 * each tier minter's NFT commitment.
 */
export function createTicketMinterContract(options: CreateTicketMinterContractOptions) {
    return new Contract(
        tierMinterArtifact,
        [
            toContractCategory(options.ticketCategory),
            toContractCategory(options.authkeyCategory),
            toHex(options.authguardLockingBytecode),
        ],
        createContractOptions(options)
    )
}

export type CreateTicketSellerContractOptions = ContractOptions & {
    ticketCategory: string
    ownerPkh: string
    cashierLockingBytecode: HexOrBytes
}

/** Creates the seller contract that holds minted ticket inventory. */
export function createTicketSellerContract(options: CreateTicketSellerContractOptions) {
    return new Contract(
        sellerArtifact,
        [
            toContractCategory(options.ticketCategory),
            toHex(options.ownerPkh),
            toHex(options.cashierLockingBytecode),
        ],
        createContractOptions(options)
    )
}

export type CreateCashpassContractsOptions = ContractOptions & {
    ticketCategory: string
    authkeyCategory: string
    authguardLockingBytecode: HexOrBytes
    ownerPkh: string
    ownerLockingBytecode: HexOrBytes
    eventEndTime: number | bigint
}

/**
 * Derives the cashier, tier minter and seller contracts for one event.
 *
 * The seller pays the cashier and burns unsold tickets on reclaim; the minter takes the seller as
 * a mint argument, so the dependency is one-way and all three addresses are known at creation.
 */
export function createCashpassContracts(options: CreateCashpassContractsOptions) {
    const cashier = createCashierContract(options)
    const minter = createTicketMinterContract(options)
    const seller = createTicketSellerContract({
        ...options,
        cashierLockingBytecode: cashier.bytecode,
    })

    return { cashier, minter, seller }
}
