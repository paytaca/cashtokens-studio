import {  Network, placeholderP2PKHUnlocker, TransactionBuilder, type Output as TransactionOutput } from "cashscript"
import { UtxoWithPath } from "../types"
import { createAuthguardContract } from "../authguard"
import { DEFAULT_FEE_RATE_SATS_PER_KB, DEFAULT_TOKEN_VALUE, P2PKH_SATOSHI_CHANGE_OUTPUT_BYTESIZE, P2PKH_UNLOCKING_BYTECODE_BYTESIZE } from "../constants"
import { encodeCashAddress, getMinimumFee, hexToBin, decodeCashAddress, CashAddressType} from "bitauth-libauth-v3"
import { buildWcSourceOutputs, jsonReplacer } from "./utils"
import { RelayMsgAction, SignTransactionRequest } from "@wizardconnect/core"
import { binToHex, decodeTransactionCommon, Output, TransactionCommon } from "bitauth-libauth-v3"
import { CustomElectrumNetworkProvider } from "src/services/electrum"

export type MintChildNftParams = {
    minterUtxo: UtxoWithPath,
    authkeyUtxo?: UtxoWithPath,
    recipientAddress: string,
    commitment: string,
    /**
     * Optional per-output commitments, e.g. one venue seat per ticket. Index `i` overrides
     * `commitment` for the `i`-th minted NFT.
     */
    commitments?: string[],
    capability: 'none' | 'mutable' | 'minting',
    mintQuantity: number,
    newMinterCommitment?: string,
    network?: Network,
    funderUtxos: UtxoWithPath[],
}

export function mintNfts(params: MintChildNftParams): SignTransactionRequest & { mintOutputs: TransactionOutput[] } {

    if (!params.minterUtxo?.token) throw new Error(`Minting requires a token of the same category.`)
    if (params.authkeyUtxo?.token?.nft?.commitment !== '00') throw new Error(`Invalid AuthKey.`)
    let authguard = null 
    if (params.authkeyUtxo) {
        authguard = createAuthguardContract({
            authkeyTokenId: params.authkeyUtxo.token.category,
            network: params.network
        })
        if (authguard.unlock?.unlockWithNft === undefined) throw new Error('Error creating Authguard contract.')
    }
    
    const funderUtxo = 
        [
            ...params.funderUtxos
                .filter(utxo => !utxo.token && `${utxo.txid}:${utxo.vout}` !== `${params.authkeyUtxo!.txid}:${params.authkeyUtxo!.vout}`)
                .sort((a, b) => Number(b.satoshis) - Number(a.satoshis))
        ]

    const funderInput = funderUtxo.shift()
    if (!funderInput) throw new Error('Insufficient BCH balance to fund the transaction')

    const transaction = new TransactionBuilder({
        provider: new CustomElectrumNetworkProvider(params.network)
    })

    const spentUtxos = [
        params.minterUtxo, 
        params.authkeyUtxo!,
        funderInput
    ]

    const decodedAuthkeyRecipientAddress = decodeCashAddress(params.authkeyUtxo!.address)
    if (typeof(decodedAuthkeyRecipientAddress) === 'string') {
        throw new Error('Error decoding Authkey recipient address')
    }
    const authkeyRecipientTokenAddress = encodeCashAddress({
        payload: decodedAuthkeyRecipientAddress.payload,
        prefix: decodedAuthkeyRecipientAddress.prefix,
        type: CashAddressType.p2pkhWithTokens
    }).address

    let minterReturnAddress = params.minterUtxo.address

    if (authguard) {
        transaction.addInput(params.minterUtxo, authguard.unlock.unlockWithNft!(true) as any)
        transaction.addInput(params.authkeyUtxo!, placeholderP2PKHUnlocker(params.authkeyUtxo!.address))
        minterReturnAddress = authguard.tokenAddress
    } else {
        transaction.addInput(params.minterUtxo, placeholderP2PKHUnlocker(params.minterUtxo.address))
    }
    
    transaction.addInput(funderInput, placeholderP2PKHUnlocker(funderInput.address))

    const outputNfts: TransactionOutput[] = []

    const minterToken = { ...params.minterUtxo.token }
    if (params.newMinterCommitment !== undefined) {
        minterToken.nft!.capability! = 'minting'
        minterToken.nft!.commitment =  params.newMinterCommitment
    }

    transaction.addOutput({
        to: minterReturnAddress,
        amount: params.minterUtxo.satoshis,
        token: minterToken
    })

    transaction.addOutput({
        to: authkeyRecipientTokenAddress,
        amount: params.authkeyUtxo!.satoshis,
        token: params.authkeyUtxo!.token
    })

    for (let i = 0; i < params.mintQuantity; i++) {
        const output = {
            to: params.recipientAddress,
            amount: DEFAULT_TOKEN_VALUE,
            token: {
                category: params.minterUtxo.token.category,
                amount: 0n, // NFT only
                nft: {
                    capability: params.capability,
                    commitment: params.commitments?.[i] ?? params.commitment
                }
            }
        }
        transaction.addOutput(output)
        outputNfts.push(output)
    }

    let transactionHex = transaction.build()
    const fixedCost = DEFAULT_TOKEN_VALUE * BigInt(3 + params.mintQuantity)
    const minimumFee = getMinimumFee(
        BigInt(hexToBin(transactionHex).length + P2PKH_UNLOCKING_BYTECODE_BYTESIZE * transaction.inputs.length + P2PKH_SATOSHI_CHANGE_OUTPUT_BYTESIZE), 
        DEFAULT_FEE_RATE_SATS_PER_KB
    )
    const estimatedCost = fixedCost + minimumFee
    let totalSatoshiFunds = funderInput.satoshis
    let enoughFunds = totalSatoshiFunds > estimatedCost
    const change = totalSatoshiFunds - estimatedCost
    let changeOutputIndex = -1
    if (change > 546n) {
        transaction.addOutput({
            to: params.authkeyUtxo!.address,
            amount: change
        })
        changeOutputIndex = transaction.outputs.length - 1
        transactionHex = transaction.build()
    }

    while(funderUtxo.length > 0 && !enoughFunds) {
        const additionalFunderInput = funderUtxo.shift() as UtxoWithPath
        transaction.addInput(
            additionalFunderInput,
            placeholderP2PKHUnlocker(additionalFunderInput.address)
        )
        spentUtxos.push(additionalFunderInput)
        totalSatoshiFunds += additionalFunderInput.satoshis
        transactionHex = transaction.build()

        const newMinimumFee = getMinimumFee(
            BigInt(hexToBin(transactionHex).length + P2PKH_UNLOCKING_BYTECODE_BYTESIZE * transaction.inputs.length + P2PKH_SATOSHI_CHANGE_OUTPUT_BYTESIZE),
            DEFAULT_FEE_RATE_SATS_PER_KB
        )
        const newEstimatedCost = fixedCost + newMinimumFee
        enoughFunds = totalSatoshiFunds > newEstimatedCost
        const newChange = totalSatoshiFunds - newEstimatedCost
        if (newChange > 546n) {
            if (changeOutputIndex === -1) {
                transaction.addOutput({
                    to: params.authkeyUtxo!.address,
                    amount: newChange
                })
                changeOutputIndex = transaction.outputs.length - 1
            } else {
                transaction.outputs[changeOutputIndex]!.amount = newChange 
            }
            transactionHex = transaction.build()
        }
        if (enoughFunds) break
    }

    if (!enoughFunds) throw new Error('Insufficient BCH balance to fund the transaction')
    const sourceOutputs = buildWcSourceOutputs(transactionHex, spentUtxos)

    const issuerTokenSourceOutputIndex = sourceOutputs.findIndex(s => {
        return `${binToHex(s.outpointTransactionHash)}:${s.outpointIndex}` === `${params.minterUtxo.txid}:${params.minterUtxo.vout}`
    })

    if (issuerTokenSourceOutputIndex === -1) throw new Error('Unexpected state, token issuer utxo not found on source output list')

    const issuerTokenSourceOutput = sourceOutputs[issuerTokenSourceOutputIndex]

    const decodedTransaction = decodeTransactionCommon(hexToBin(transactionHex)) as TransactionCommon

    const unlockingBytecode = transaction.inputs[0]?.unlocker.generateUnlockingBytecode({
        transaction: decodedTransaction as TransactionCommon,
        sourceOutputs: sourceOutputs.map((sourceOutput) => {
            return {
                lockingBytecode: sourceOutput.lockingBytecode,
                token: sourceOutput.token,
                valueSatoshis: sourceOutput.valueSatoshis
            }
        }) as Output[],
        inputIndex: issuerTokenSourceOutputIndex
    })

    issuerTokenSourceOutput!.unlockingBytecode = unlockingBytecode as Uint8Array

    return {
        action: RelayMsgAction.SignTransactionRequest,
        transaction: {
            transaction: transactionHex,
            sourceOutputs: JSON.parse(JSON.stringify(sourceOutputs, jsonReplacer)),
            userPrompt: `Mint ${params.mintQuantity} NFT(s)`,
            broadcast: false
        },
        inputPaths: spentUtxos.map((utxo, inputIndex) => {
            if (!utxo.pathName) return []
            return [inputIndex, utxo.pathName, utxo.addressIndex]
        }).filter(p => p.length === 3) as [number, string, number][],
        mintOutputs: outputNfts
    } as SignTransactionRequest & { mintOutputs: TransactionOutput[] }
}
