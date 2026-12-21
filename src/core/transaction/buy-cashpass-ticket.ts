import {
    type Contract,
    type Network,
    placeholderP2PKHUnlocker,
    TransactionBuilder,
} from 'cashscript'
import {
    binToHex,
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
    P2PKH_SATOSHI_CHANGE_OUTPUT_BYTESIZE,
    P2PKH_UNLOCKING_BYTECODE_BYTESIZE,
} from '../constants'
import type { UtxoWithPath } from '../types'
import { CustomElectrumNetworkProvider } from 'src/services/electrum'
import { buildWcSourceOutputs, jsonReplacer } from './utils'

export type BuyCashpassTicketParams = {
    /** Seller contract that holds the ticket inventory. */
    seller: Contract
    /** One ticket UTXO from the seller; its token amount is the price in satoshis. */
    ticketUtxo: UtxoWithPath
    /** Cashier address published in the event registry. */
    cashierAddress: string
    /** Buyer's token-aware P2PKH address that receives the ticket. */
    recipientAddress: string
    funderUtxos: UtxoWithPath[]
    changeRecipientAddress?: string
    network?: Network
    feeRateSatsPerKb?: bigint
    userPrompt?: string
}

/**
 * Builds a ticket purchase from the CashPass seller contract.
 *
 * The seller contract releases exactly one ticket per transaction: output 0 pays the cashier,
 * output 1 carries the ticket to the buyer and any further outputs are the buyer's BCH change.
 * The ticket price is the fungible amount on the seller UTXO, so each tier is priced by its
 * minted tokens instead of a separately maintained price field.
 */
export function buyCashpassTicket(params: BuyCashpassTicketParams): SignTransactionRequest {
    const ticket = params.ticketUtxo.token
    if (!ticket?.nft || ticket.amount === undefined) {
        throw new Error('The seller UTXO does not carry a CashPass ticket')
    }

    const price = BigInt(ticket.amount)
    if (price <= 0n) {
        throw new Error('Free tickets are minted directly and are not sold by the seller')
    }

    const decodedRecipient = decodeCashAddress(params.recipientAddress)
    if (typeof decodedRecipient === 'string') throw new Error('Invalid ticket recipient address')
    if (decodedRecipient.payload.length !== 20) throw new Error('The buyer address must be a P2PKH address')

    const recipientTokenAddress = encodeCashAddress({
        payload: decodedRecipient.payload,
        prefix: decodedRecipient.prefix,
        type: CashAddressType.p2pkhWithTokens,
    }).address

    const funders = params.funderUtxos
        .filter((utxo) => {
            if (utxo.token) return false
            return `${utxo.txid}:${utxo.vout}` !== `${params.ticketUtxo.txid}:${params.ticketUtxo.vout}`
        })
        .sort((a, b) => Number(b.satoshis) - Number(a.satoshis))

    const firstFunder = funders.shift()
    if (!firstFunder) throw new Error('Insufficient BCH balance to fund the transaction')

    const transaction = new TransactionBuilder({
        provider: new CustomElectrumNetworkProvider(params.network),
    })

    transaction.addInput(
        params.ticketUtxo,
        (params.seller.unlock as any).buy(decodedRecipient.payload),
    )
    transaction.addInput(firstFunder, placeholderP2PKHUnlocker(firstFunder.address))

    const spentUtxos: UtxoWithPath[] = [params.ticketUtxo, firstFunder]

    transaction.addOutput({
        to: params.cashierAddress,
        amount: price,
    })

    transaction.addOutput({
        to: recipientTokenAddress,
        amount: params.ticketUtxo.satoshis,
        token: ticket,
    })

    let transactionHex = transaction.build()
    const feeRateSatsPerKb = params.feeRateSatsPerKb || DEFAULT_FEE_RATE_SATS_PER_KB
    const fixedCost = price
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
            to: params.changeRecipientAddress || firstFunder.address,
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
                    to: params.changeRecipientAddress || firstFunder.address,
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
    const ticketSourceOutputIndex = sourceOutputs.findIndex((sourceOutput) =>
        `${binToHex(sourceOutput.outpointTransactionHash)}:${sourceOutput.outpointIndex}` ===
        `${params.ticketUtxo.txid}:${params.ticketUtxo.vout}`
    )
    if (ticketSourceOutputIndex === -1) throw new Error('Ticket not found in source outputs')

    const decodedTransaction = decodeTransactionCommon(hexToBin(transactionHex)) as TransactionCommon
    const unlockingBytecode = transaction.inputs[0]?.unlocker.generateUnlockingBytecode({
        transaction: decodedTransaction,
        sourceOutputs: sourceOutputs.map((sourceOutput) => ({
            lockingBytecode: sourceOutput.lockingBytecode,
            token: sourceOutput.token,
            valueSatoshis: sourceOutput.valueSatoshis,
        })) as Output[],
        inputIndex: ticketSourceOutputIndex,
    })
    sourceOutputs[ticketSourceOutputIndex]!.unlockingBytecode = unlockingBytecode as Uint8Array

    return {
        action: RelayMsgAction.SignTransactionRequest,
        transaction: {
            transaction: transactionHex,
            sourceOutputs: JSON.parse(JSON.stringify(sourceOutputs, jsonReplacer)),
            userPrompt: params.userPrompt || 'Buy a ticket',
            broadcast: false,
        },
        inputPaths: spentUtxos
            .map((utxo, inputIndex) => {
                if (!utxo.pathName) return [] as number[]
                return [inputIndex, utxo.pathName, utxo.addressIndex]
            })
            .filter((path) => path.length === 3) as [number, string, number][],
    } as SignTransactionRequest
}
