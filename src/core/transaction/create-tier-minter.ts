import {
    type Contract,
    type Network,
    placeholderP2PKHUnlocker,
    TransactionBuilder,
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
import { createAuthguardContract } from '../authguard'
import { CustomElectrumNetworkProvider } from 'src/services/electrum'
import { buildWcSourceOutputs, jsonReplacer } from './utils'

export type TierMinterOutput = {
    /** Token-aware address of the tier-minter contract. */
    address: string
    /** `tier ‖ remaining` commitment for the new tier minter. */
    commitment: string
}

export type CreateTierMintersParams = {
    /** Event authhead holding the minting NFT. */
    authhead: UtxoWithAuthKey
    tierMinters: TierMinterOutput[]
    funderUtxos: UtxoWithPath[]
    changeRecipientAddress?: string
    network?: Network
    feeRateSatsPerKb?: bigint
    userPrompt?: string
}

export type CreateTierMinterParams = Omit<CreateTierMintersParams, 'tierMinters'> & {
    /** Token-aware address of the tier-minter contract. */
    tierMinterAddress: string
    /** `tier ‖ remaining` commitment for the new tier minter. */
    tierCommitment: string
}

/**
 * Creates additional tier minters by spending the event authhead.
 *
 * The authhead's minting NFT can create any number of minting NFTs of the same category, so the
 * transaction keeps the authhead unchanged at output 0, publishes each tier minter after it and
 * returns the AuthKey NFT. Funders only cover the new UTXOs' dust and the network fee.
 *
 * The genesis transaction may only create the authhead NFT (a category with no NFT input can
 * create exactly one NFT), so the initial tier minters are created in this second transaction.
 */
export function createTierMinters(params: CreateTierMintersParams): SignTransactionRequest {
    const authkey = params.authhead.authkey
    if (!authkey?.token?.category) throw new Error('An AuthKey NFT is required to add a tier')

    const ticketCategory = params.authhead.token?.category
    if (!ticketCategory) throw new Error('The authhead must hold the event ticket token')
    if (params.tierMinters.length === 0) throw new Error('No tier minter to create')

    const authguard: Contract = createAuthguardContract({
        authkeyTokenId: authkey.token.category,
        network: params.network,
    })

    const authheadLocking = cashAddressToLockingBytecode(params.authhead.address)
    if (
        typeof authheadLocking === 'string' ||
        binToHex(authheadLocking.bytecode).toLowerCase() !== authguard.bytecode.toLowerCase()
    ) {
        throw new Error('Address attached to the authhead is not the same as the generated authguard contract.')
    }

    const funders = params.funderUtxos
        .filter((utxo) => {
            if (utxo.token) return false
            if (`${utxo.txid}:${utxo.vout}` === `${params.authhead.txid}:${params.authhead.vout}`) return false
            if (`${utxo.txid}:${utxo.vout}` === `${authkey.txid}:${authkey.vout}`) return false
            return true
        })
        .sort((a, b) => Number(b.satoshis) - Number(a.satoshis))

    const firstFunder = funders.shift()
    if (!firstFunder) throw new Error('Insufficient BCH balance to fund the transaction')

    const transaction = new TransactionBuilder({
        provider: new CustomElectrumNetworkProvider(params.network),
    })

    const spentUtxos: UtxoWithPath[] = [params.authhead, authkey]
    transaction.addInput(params.authhead, (authguard.unlock as any).unlockWithNft(true))
    transaction.addInput(authkey, placeholderP2PKHUnlocker(authkey.address))

    const decodedAuthkeyAddress = decodeCashAddress(authkey.address)
    if (typeof decodedAuthkeyAddress === 'string') throw new Error('Invalid AuthKey address')
    const authkeyRecipientTokenAddress = encodeCashAddress({
        payload: decodedAuthkeyAddress.payload,
        prefix: decodedAuthkeyAddress.prefix,
        type: CashAddressType.p2pkhWithTokens,
    }).address

    transaction.addOutput({
        to: authguard.tokenAddress,
        amount: params.authhead.satoshis,
        token: params.authhead.token,
    })

    for (const tierMinter of params.tierMinters) {
        transaction.addOutput({
            to: tierMinter.address,
            amount: DEFAULT_TOKEN_VALUE,
            token: {
                category: ticketCategory,
                amount: 0n,
                nft: {
                    capability: 'minting' as const,
                    commitment: tierMinter.commitment,
                },
            },
        })
    }

    transaction.addOutput({
        to: authkeyRecipientTokenAddress,
        amount: authkey.satoshis,
        token: authkey.token,
    })

    transaction.addInput(firstFunder, placeholderP2PKHUnlocker(firstFunder.address))
    spentUtxos.push(firstFunder)

    let transactionHex = transaction.build()
    const feeRateSatsPerKb = params.feeRateSatsPerKb || DEFAULT_FEE_RATE_SATS_PER_KB
    const fixedCost = DEFAULT_TOKEN_VALUE * BigInt(params.tierMinters.length)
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
            to: params.changeRecipientAddress || authkey.address,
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
                    to: params.changeRecipientAddress || authkey.address,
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
    const authheadSourceOutputIndex = sourceOutputs.findIndex((sourceOutput) =>
        `${binToHex(sourceOutput.outpointTransactionHash)}:${sourceOutput.outpointIndex}` ===
        `${params.authhead.txid}:${params.authhead.vout}`
    )
    if (authheadSourceOutputIndex === -1) throw new Error('Authhead not found in source outputs')

    const decodedTransaction = decodeTransactionCommon(hexToBin(transactionHex)) as TransactionCommon
    const unlockingBytecode = transaction.inputs[0]?.unlocker.generateUnlockingBytecode({
        transaction: decodedTransaction,
        sourceOutputs: sourceOutputs.map((sourceOutput) => ({
            lockingBytecode: sourceOutput.lockingBytecode,
            token: sourceOutput.token,
            valueSatoshis: sourceOutput.valueSatoshis,
        })) as Output[],
        inputIndex: authheadSourceOutputIndex,
    })
    sourceOutputs[authheadSourceOutputIndex]!.unlockingBytecode = unlockingBytecode as Uint8Array

    return {
        action: RelayMsgAction.SignTransactionRequest,
        transaction: {
            transaction: transactionHex,
            sourceOutputs: JSON.parse(JSON.stringify(sourceOutputs, jsonReplacer)),
            userPrompt: params.userPrompt || 'Add a ticket tier',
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

/** Single-tier convenience wrapper used by the "Add tier" action. */
export function createTierMinter(params: CreateTierMinterParams): SignTransactionRequest {
    return createTierMinters({
        ...params,
        tierMinters: [{ address: params.tierMinterAddress, commitment: params.tierCommitment }],
    })
}
