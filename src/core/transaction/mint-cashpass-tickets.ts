import {
    type Contract,
    type Network,
    placeholderP2PKHUnlocker,
    TransactionBuilder,
    type Output as TransactionOutput,
} from 'cashscript'
import {
    binToHex,
    cashAddressToLockingBytecode,
    CashAddressType,
    decodeCashAddress,
    decodeTransactionCommon,
    encodeCashAddress,
    getMinimumFee,
    hexToBin,
    type Output,
    type TransactionCommon,
} from 'bitauth-libauth-v3'
import { RelayMsgAction, SignTransactionRequest } from '@wizardconnect/core'
import {
    DEFAULT_FEE_RATE_SATS_PER_KB,
    DEFAULT_TOKEN_VALUE,
    P2PKH_SATOSHI_CHANGE_OUTPUT_BYTESIZE,
    P2PKH_UNLOCKING_BYTECODE_BYTESIZE,
} from '../constants'
import type { UtxoWithAuthKey, UtxoWithPath } from '../types'
import { CustomElectrumNetworkProvider } from 'src/services/electrum'
import { decodeTierMinterCommitment, encodeTierMinterCommitment } from '../protocols/cashpass/commitment'
import { buildWcSourceOutputs, jsonReplacer, usableFunderUtxos } from './utils'

/**
 * A tier-minter UTXO fetched from the contract address. CashScript's provider returns the token
 * payload but not the address, which the wizard source outputs need.
 */
export type CashpassTierMinterUtxo = {
    txid: string
    vout: number
    satoshis: bigint
    address: string
    token?: {
        category: string
        amount: bigint
        nft?: {
            capability: 'none' | 'mutable' | 'minting'
            commitment: string
        }
    }
}

export type MintCashpassTicketsParams = {
    /** Authhead UTXO holding the minting NFT and the fungible supply. */
    authheadUtxo: UtxoWithAuthKey
    /** AuthKey NFT; must be input 1 for the AuthGuard contract. */
    authkeyUtxo: UtxoWithPath
    /** Tier-minter UTXO whose commitment carries the remaining-ticket counter. */
    tierMinterUtxo: CashpassTierMinterUtxo
    authguard: Contract
    tierMinter: Contract
    /** One entry per ticket. All entries in a batch share the same price. */
    tickets: {
        commitment: string
        priceSats: bigint
    }[]
    /** Seller for paid tiers, buyer (or issuer) for free tiers. */
    ticketRecipientAddress: string
    changeRecipientAddress?: string
    funderUtxos: UtxoWithPath[]
    network?: Network
    feeRateSatsPerKb?: bigint
}

/**
 * Mints a batch of CashPass tickets from one tier minter.
 *
 * The transaction spends the AuthGuard authhead (which authorizes the mint and holds the fungible
 * supply), the AuthKey NFT, the tier minter (whose commitment is the per-tier counter) and BCH
 * funders. Tickets carry `priceSats` fungible units; the AuthKey NFT is returned so the issuer keeps
 * control, and the authhead comes back with a reduced supply.
 */
export function mintCashpassTickets(
    params: MintCashpassTicketsParams
): SignTransactionRequest & { mintOutputs: TransactionOutput[] } {
    const authheadToken = params.authheadUtxo.token
    if (!authheadToken?.nft) throw new Error('The authhead must hold the minting NFT')

    if (params.authkeyUtxo.token?.nft?.commitment !== '00') throw new Error('Invalid AuthKey')

    const tierToken = params.tierMinterUtxo.token
    if (!tierToken?.nft) throw new Error('The tier minter must hold a minting NFT')
    if (tierToken.amount !== 0n) throw new Error('The tier minter must not hold fungible tokens')

    const counter = decodeTierMinterCommitment(tierToken.nft.commitment)
    if (!counter) throw new Error('Invalid tier minter commitment')
    if (params.tickets.length === 0) throw new Error('Nothing to mint')
    if (params.tickets.length > counter.remaining) {
        throw new Error(`Only ${counter.remaining} tickets are left in this tier`)
    }

    const ticketPrice = params.tickets[0]!.priceSats
    if (params.tickets.some((ticket) => ticket.priceSats !== ticketPrice)) {
        throw new Error('All tickets in a batch must share the same price')
    }

    const tierPrefix = counter.tier.toString(16).padStart(2, '0')
    for (const ticket of params.tickets) {
        if (!ticket.commitment.toLowerCase().startsWith(tierPrefix)) {
            throw new Error('Ticket commitment does not belong to the selected tier')
        }
    }

    const totalPrice = ticketPrice * BigInt(params.tickets.length)
    if (authheadToken.amount < totalPrice) throw new Error('Not enough fungible supply in the authhead')

    if (tierToken.category !== authheadToken.category) {
        throw new Error('The tier minter and the authhead must share the ticket category')
    }

    const ticketRecipient = cashAddressToLockingBytecode(params.ticketRecipientAddress)
    if (typeof ticketRecipient === 'string') throw new Error('Invalid ticket recipient address')

    const decodedAuthkeyAddress = decodeCashAddress(params.authkeyUtxo.address)
    if (typeof decodedAuthkeyAddress === 'string') throw new Error('Invalid AuthKey address')

    const authkeyRecipient = encodeCashAddress({
        payload: decodedAuthkeyAddress.payload,
        prefix: decodedAuthkeyAddress.prefix,
        type: CashAddressType.p2pkhWithTokens,
    }).address

    const newTierCommitment = encodeTierMinterCommitment({
        tier: counter.tier,
        remaining: counter.remaining - params.tickets.length,
    })

    const transaction = new TransactionBuilder({
        provider: new CustomElectrumNetworkProvider(params.network),
    })

    // Input 0 is the authhead, input 1 the authkey (both pinned by the AuthGuard contract) and the
    // active tier minter is input 2, matching the contract's output convention.
    transaction.addInput(params.authheadUtxo, (params.authguard.unlock as any).unlockWithNft(true))
    transaction.addInput(params.authkeyUtxo, placeholderP2PKHUnlocker(params.authkeyUtxo.address))
    transaction.addInput(
        params.tierMinterUtxo as any,
        (params.tierMinter.unlock as any).mint(
            0,
            newTierCommitment,
            ticketPrice,
            ticketRecipient.bytecode
        )
    )

    const spentUtxos: UtxoWithPath[] = [
        params.authheadUtxo,
        params.authkeyUtxo,
        params.tierMinterUtxo as unknown as UtxoWithPath,
    ]

    transaction.addOutput({
        to: params.authguard.tokenAddress,
        amount: params.authheadUtxo.satoshis,
        token: {
            ...authheadToken,
            amount: authheadToken.amount - totalPrice,
        },
    })

    transaction.addOutput({
        to: params.tierMinter.tokenAddress,
        amount: params.tierMinterUtxo.satoshis,
        token: {
            category: tierToken.category,
            amount: 0n,
            nft: {
                capability: 'minting',
                commitment: newTierCommitment,
            },
        },
    })

    // The AuthKey NFT has to survive the mint; the tier minter contract pins it at output 2.
    transaction.addOutput({
        to: authkeyRecipient,
        amount: params.authkeyUtxo.satoshis,
        token: params.authkeyUtxo.token,
    })

    const outputNfts: TransactionOutput[] = []
    for (const ticket of params.tickets) {
        const output = {
            to: params.ticketRecipientAddress,
            amount: DEFAULT_TOKEN_VALUE,
            token: {
                category: tierToken.category,
                amount: ticket.priceSats,
                nft: {
                    capability: 'none' as const,
                    commitment: ticket.commitment,
                },
            },
        }
        transaction.addOutput(output)
        outputNfts.push(output)
    }

    const feeRateSatsPerKb = params.feeRateSatsPerKb || DEFAULT_FEE_RATE_SATS_PER_KB
    const funders = usableFunderUtxos(params.funderUtxos, params.authkeyUtxo)
    const firstFunder = funders.shift()
    if (!firstFunder) throw new Error('Insufficient BCH balance to fund the transaction')

    transaction.addInput(firstFunder, placeholderP2PKHUnlocker(firstFunder.address))
    spentUtxos.push(firstFunder)

    let transactionHex = transaction.build()
    const fixedCost = DEFAULT_TOKEN_VALUE * BigInt(params.tickets.length)
    let totalFunds = firstFunder.satoshis

    const estimateFee = () => getMinimumFee(
        BigInt(
            hexToBin(transactionHex).length +
            P2PKH_UNLOCKING_BYTECODE_BYTESIZE * transaction.inputs.length +
            P2PKH_SATOSHI_CHANGE_OUTPUT_BYTESIZE
        ),
        feeRateSatsPerKb
    )

    let minimumFee = estimateFee()
    let estimatedCost = fixedCost + minimumFee
    let enoughFunds = totalFunds > estimatedCost

    let changeOutputIndex = -1
    let change = totalFunds - estimatedCost
    if (change > 546n) {
        transaction.addOutput({
            to: params.changeRecipientAddress || params.authkeyUtxo.address,
            amount: change,
        })
        changeOutputIndex = transaction.outputs.length - 1
        transactionHex = transaction.build()
    }

    while (funders.length > 0 && !enoughFunds) {
        const additionalFunder = funders.shift() as UtxoWithPath
        transaction.addInput(additionalFunder, placeholderP2PKHUnlocker(additionalFunder.address))
        spentUtxos.push(additionalFunder)
        totalFunds += additionalFunder.satoshis
        transactionHex = transaction.build()

        minimumFee = estimateFee()
        estimatedCost = fixedCost + minimumFee
        enoughFunds = totalFunds > estimatedCost
        change = totalFunds - estimatedCost

        if (change > 546n) {
            if (changeOutputIndex === -1) {
                transaction.addOutput({
                    to: params.changeRecipientAddress || params.authkeyUtxo.address,
                    amount: change,
                })
                changeOutputIndex = transaction.outputs.length - 1
            } else {
                transaction.outputs[changeOutputIndex]!.amount = change
            }
            transactionHex = transaction.build()
        }
    }

    if (!enoughFunds) throw new Error('Insufficient BCH balance to fund the transaction')

    const sourceOutputs = buildWcSourceOutputs(transactionHex, spentUtxos)
    const sourceOutputsForUnlock = sourceOutputs.map((sourceOutput) => ({
        lockingBytecode: sourceOutput.lockingBytecode,
        token: sourceOutput.token,
        valueSatoshis: sourceOutput.valueSatoshis,
    })) as Output[]

    const findSourceIndex = (utxo: { txid: string; vout: number }) =>
        sourceOutputs.findIndex((sourceOutput) =>
            `${binToHex(sourceOutput.outpointTransactionHash)}:${sourceOutput.outpointIndex}` ===
            `${utxo.txid}:${utxo.vout}`
        )

    const authheadIndex = findSourceIndex(params.authheadUtxo)
    if (authheadIndex === -1) throw new Error('Authhead not found in source outputs')

    const tierMinterIndex = findSourceIndex(params.tierMinterUtxo)
    if (tierMinterIndex === -1) throw new Error('Tier minter not found in source outputs')

    const decodedTransaction = decodeTransactionCommon(hexToBin(transactionHex)) as TransactionCommon

    const authheadUnlockingBytecode = transaction.inputs[authheadIndex]?.unlocker.generateUnlockingBytecode({
        transaction: decodedTransaction,
        sourceOutputs: sourceOutputsForUnlock,
        inputIndex: authheadIndex,
    })
    sourceOutputs[authheadIndex]!.unlockingBytecode = authheadUnlockingBytecode as Uint8Array

    const tierMinterUnlockingBytecode = transaction.inputs[tierMinterIndex]?.unlocker.generateUnlockingBytecode({
        transaction: decodedTransaction,
        sourceOutputs: sourceOutputsForUnlock,
        inputIndex: tierMinterIndex,
    })
    sourceOutputs[tierMinterIndex]!.unlockingBytecode = tierMinterUnlockingBytecode as Uint8Array

    return {
        action: RelayMsgAction.SignTransactionRequest,
        transaction: {
            transaction: transactionHex,
            sourceOutputs: JSON.parse(JSON.stringify(sourceOutputs, jsonReplacer)),
            userPrompt: `Mint ${params.tickets.length} ticket(s)`,
            broadcast: false,
        },
        inputPaths: spentUtxos.map((utxo, inputIndex) => {
            if (!utxo.pathName) return []
            return [inputIndex, utxo.pathName, utxo.addressIndex]
        }).filter((path) => path.length === 3) as [number, string, number][],
        mintOutputs: outputNfts,
    } as SignTransactionRequest & { mintOutputs: TransactionOutput[] }
}
