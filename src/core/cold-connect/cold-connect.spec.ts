import { describe, expect, it } from 'vitest'
import { UR, UREncoder } from '@ngraveio/bc-ur'
import { Buffer } from 'buffer'
import {
  base64ToBin,
  binToHex,
  decodeHdPublicKey,
  decodeTransaction,
  deriveHdPath,
  deriveHdPathRelative,
  deriveHdPrivateNodeFromSeed,
  deriveHdPrivateNodeIdentifier,
  deriveHdPublicNode,
  encodeHdPublicKey,
  encodeHdPublicKeyPayload,
  encodeTokenPrefix,
  encodeTransaction,
  generateSigningSerializationBch,
  hash256,
  hashTransaction,
  hexToBin,
  secp256k1,
  type HdPrivateNodeValid,
  type TransactionCommon
} from 'bitauth-libauth-v3'
import {
  ColdConnectError,
  PSBT_IN,
  PSBT_OUT,
  PsbtUrCollector,
  UrTextCollector,
  buildPsbtV145,
  convertDescriptorXpubsToTpub,
  convertXpubToTpub,
  createPsbtUrEncoder,
  decodePsbtPayload,
  descriptorChecksum,
  encodeCborByteString,
  deriveDescriptorAddress,
  encodePsbtToSingleUr,
  parseColdConnectDescriptor,
  parseDerivationEntry,
  parsePsbtBase64,
  serializePsbtBase64,
  validateSignedPsbt,
  mapFindAll,
  mapFind,
  keyData,
  mergePartialPsbts
} from './index'
import type { ColdConnectDescriptor } from './types'

interface TestSigner {
  fingerprint: string
  xpub: string
  accountPrivate: HdPrivateNodeValid
}

const makeSigner = (fill: number, network: 'mainnet' | 'testnet' = 'mainnet'): TestSigner => {
  const seed = new Uint8Array(32).fill(fill)
  const root = deriveHdPrivateNodeFromSeed(seed, { assumeValidity: true })
  const accountPrivate = deriveHdPath(root, "m/44'/145'/0'") as HdPrivateNodeValid
  const accountPublic = deriveHdPublicNode(accountPrivate)
  const encoded = encodeHdPublicKey({ node: accountPublic, network })
  if (typeof encoded === 'string') throw new Error(encoded)
  const identifier = deriveHdPrivateNodeIdentifier(root)
  if (typeof identifier === 'string') throw new Error(identifier)
  return {
    fingerprint: binToHex(identifier.slice(0, 4)),
    xpub: encoded.hdPublicKey,
    accountPrivate
  }
}

const signerPrivateAt = (signer: TestSigner, relativePath: string) =>
  deriveHdPathRelative(signer.accountPrivate, relativePath) as HdPrivateNodeValid

const pkhDescriptorBody = (signer: TestSigner) =>
  `pkh([${signer.fingerprint}/44'/145'/0']${signer.xpub}/<0;1>/*)`

const parseDescriptor = (body: string) => {
  const result = parseColdConnectDescriptor(`${body}#${descriptorChecksum(body)}`, { expectedNetwork: 'mainnet' })
  if (!result.success) throw new Error(`${result.code}: ${result.detail}`)
  return result.value
}

const multisigDescriptorBody = (signers: TestSigner[], threshold: number) =>
  `sh(multi(${threshold},${signers
    .map((signer) => `[${signer.fingerprint}/44'/145'/0']${signer.xpub}/<0;1>/*`)
    .join(',')}))`

const makePrevTx = (lockingBytecode: Uint8Array, valueSatoshis = 100000n) => {
  const prevTx: TransactionCommon = {
    version: 2,
    locktime: 0,
    inputs: [
      {
        outpointTransactionHash: new Uint8Array(32),
        outpointIndex: 0xffffffff,
        sequenceNumber: 0,
        unlockingBytecode: new Uint8Array()
      }
    ],
    outputs: [{ valueSatoshis, lockingBytecode }]
  }
  const raw = encodeTransaction(prevTx)
  return { raw, hex: binToHex(raw), txid: hashTransaction(raw) }
}

const makeSpendTx = (prevTxid: string, outputs: TransactionCommon['outputs']): TransactionCommon => ({
  version: 2,
  locktime: 0,
  inputs: [
    {
      outpointTransactionHash: hexToBin(prevTxid),
      outpointIndex: 0,
      sequenceNumber: 0xffffffff,
      unlockingBytecode: new Uint8Array()
    }
  ],
  outputs
})

const signInput = (params: {
  signer: TestSigner
  relativePath: string
  tx: TransactionCommon
  inputIndex: number
  sourceOutputs: TransactionCommon['outputs']
  coveredBytecode: Uint8Array
  sighashType: number
  algorithm: 'ecdsa' | 'schnorr'
}) => {
  const privateNode = signerPrivateAt(params.signer, params.relativePath)
  const publicKey = deriveHdPublicNode(privateNode).publicKey
  const context = {
    inputIndex: params.inputIndex,
    sourceOutputs: params.sourceOutputs,
    transaction: params.tx
  }
  const preimage = generateSigningSerializationBch(context as never, {
    coveredBytecode: params.coveredBytecode,
    signingSerializationType: Uint8Array.from([params.sighashType])
  })
  if (typeof preimage === 'string') throw new Error(preimage)
  const digest = hash256(preimage)
  const rawSignature =
    params.algorithm === 'schnorr'
      ? secp256k1.signMessageHashSchnorr(privateNode.privateKey, digest)
      : secp256k1.signMessageHashDER(privateNode.privateKey, digest)
  if (typeof rawSignature === 'string') throw new Error(rawSignature)
  return {
    publicKey,
    signature: new Uint8Array([...rawSignature, params.sighashType])
  }
}

describe('Cold Connect descriptors', () => {
  it('parses BSMS, validates checksum and first address, and derives addresses', () => {
    const signer = makeSigner(1)
    const body = pkhDescriptorBody(signer)
    const bare = parseDescriptor(body)
    const first = deriveDescriptorAddress(bare, 0, 0)
    const bsms = [
      'BSMS 1.0',
      `${body}#${descriptorChecksum(body)}`,
      '/0/*,/1/*',
      first.address
    ].join('\n')

    const parsed = parseColdConnectDescriptor(bsms, { expectedNetwork: 'mainnet' })
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.value.source).toBe('bsms')
    expect(parsed.value.scriptType).toBe('pkh')
    expect(parsed.value.network).toBe('mainnet')
    expect(parsed.value.signers[0]?.masterFingerprint).toBe(signer.fingerprint)
    expect(parsed.value.signers[0]?.path).toBe("m/44'/145'/0'")
    expect(parsed.value.checksumValid).toBe(true)
  })

  it('reports missing, mismatched, and malformed descriptors clearly', () => {
    const signer = makeSigner(2)
    const body = pkhDescriptorBody(signer)
    const checksum = descriptorChecksum(body)
    const first = deriveDescriptorAddress(parseDescriptor(body), 0, 0).address

    const missing = parseColdConnectDescriptor(`BSMS 1.0\n${body}\n/0/*,/1/*\n${first}`)
    expect(missing.success).toBe(false)
    if (!missing.success) expect(missing.code).toBe('missing_checksum')

    const mismatch = parseColdConnectDescriptor(`${body}#qqqqqqqq`)
    expect(mismatch.success).toBe(false)
    if (!mismatch.success) expect(mismatch.code).toBe('checksum_mismatch')

    const wrongAddress = parseColdConnectDescriptor(
      `BSMS 1.0\n${body}#${checksum}\n/0/*,/1/*\nbitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a`,
      { expectedNetwork: 'mainnet' }
    )
    expect(wrongAddress.success).toBe(false)
    if (!wrongAddress.success) expect(wrongAddress.code).toBe('address_mismatch')
  })

  it('checks network compatibility and parses sorted multisig descriptors', () => {
    const testSigner = makeSigner(3, 'testnet')
    const testBody = pkhDescriptorBody(testSigner)
    const bareTest = parseColdConnectDescriptor(`${testBody}#${descriptorChecksum(testBody)}`, {
      expectedNetwork: 'mainnet'
    })
    expect(bareTest.success).toBe(false)
    if (!bareTest.success) expect(bareTest.code).toBe('network_mismatch')

    const chipnet = parseColdConnectDescriptor(`${testBody}#${descriptorChecksum(testBody)}`, {
      expectedNetwork: 'chipnet'
    })
    expect(chipnet.success).toBe(true)
    if (chipnet.success) {
      expect(chipnet.value.network).toBe('chipnet')
      expect(deriveDescriptorAddress(chipnet.value, 0, 0).address.startsWith('bchtest:')).toBe(true)
    }

    const signers = [makeSigner(4), makeSigner(5)]
    const multisigBody = `sh(sortedmulti(2,${signers
      .map((signer) => `[${signer.fingerprint}/44'/145'/0']${signer.xpub}/<0;1>/*`)
      .join(',')}))`
    const multisig = parseDescriptor(multisigBody)
    expect(multisig.scriptType).toBe('sh-multisig')
    expect(multisig.sortedMulti).toBe(true)
    expect(multisig.threshold).toBe(2)
    const derived = deriveDescriptorAddress(multisig, 0, 0)
    expect(derived.address.startsWith('bitcoincash:p')).toBe(true)
    expect(derived.redeemScript?.length).toBeGreaterThan(0)
  })

  it('converts a mainnet xpub to tpub without changing the node data', () => {
    const signer = makeSigner(6)
    const converted = convertXpubToTpub(signer.xpub)
    expect(converted.success).toBe(true)
    if (!converted.success) return
    expect(converted.value.startsWith('tpub')).toBe(true)
    expect(convertXpubToTpub(signer.xpub)).toEqual(converted)

    const original = decodeHdPublicKey(signer.xpub)
    const result = decodeHdPublicKey(converted.value)
    if (typeof original === 'string' || typeof result === 'string') {
      throw new Error(typeof original === 'string' ? original : result)
    }
    expect(original.network).toBe('mainnet')
    expect(result.network).toBe('testnet')
    expect(binToHex(encodeHdPublicKeyPayload(result).slice(4))).toBe(
      binToHex(encodeHdPublicKeyPayload(original).slice(4))
    )

    const tampered = `${signer.xpub.slice(0, -1)}${signer.xpub.endsWith('1') ? '2' : '1'}`
    const badChecksum = convertXpubToTpub(tampered)
    expect(badChecksum.success).toBe(false)
    if (!badChecksum.success) expect(badChecksum.code).toBe('invalid_xpub')

    const testnetSigner = makeSigner(7, 'testnet')
    const notMainnet = convertXpubToTpub(testnetSigner.xpub)
    expect(notMainnet.success).toBe(false)
    if (!notMainnet.success) expect(notMainnet.code).toBe('invalid_xpub')
  })

  it('converts single-sig BSMS on chipnet only with explicit opt-in', () => {
    const signer = makeSigner(8)
    const body = pkhDescriptorBody(signer)
    const first = deriveDescriptorAddress(parseDescriptor(body), 0, 0)
    const bsms = [
      'BSMS 1.0',
      `${body}#${descriptorChecksum(body)}`,
      '/0/*,/1/*',
      first.address
    ].join('\n')

    const strict = parseColdConnectDescriptor(bsms, { expectedNetwork: 'chipnet' })
    expect(strict.success).toBe(false)
    if (!strict.success) expect(strict.code).toBe('network_mismatch')

    const converted = parseColdConnectDescriptor(bsms, {
      expectedNetwork: 'chipnet',
      convertMainnetXpubToTestnet: true
    })
    expect(converted.success).toBe(true)
    if (!converted.success) return
    expect(converted.value.network).toBe('chipnet')
    expect(converted.value.convertedFromMainnetXpub).toBe(true)
    expect(converted.value.signers[0]?.xpub.startsWith('tpub')).toBe(true)
    expect(converted.value.signers[0]?.masterFingerprint).toBe(signer.fingerprint)
    expect(converted.value.signers[0]?.path).toBe("m/44'/145'/0'")
    expect(converted.value.raw).not.toContain(signer.xpub)
    expect(converted.value.raw).toContain(converted.value.signers[0]!.xpub)
    expect(converted.value.checksumValid).toBe(true)
    expect(deriveDescriptorAddress(converted.value, 0, 0).address.startsWith('bchtest:')).toBe(true)

    const restored = parseColdConnectDescriptor(converted.value.raw, { expectedNetwork: 'chipnet' })
    expect(restored.success).toBe(true)
    if (!restored.success) return
    expect(restored.value.signers[0]?.xpub).toBe(converted.value.signers[0]?.xpub)
    expect(restored.value.convertedFromMainnetXpub).toBeUndefined()

    const mainnet = parseColdConnectDescriptor(`${body}#${descriptorChecksum(body)}`, {
      expectedNetwork: 'mainnet',
      convertMainnetXpubToTestnet: true
    })
    expect(mainnet.success).toBe(true)
    if (mainnet.success) expect(mainnet.value.convertedFromMainnetXpub).toBeUndefined()
  })

  it('converts all mainnet keys in multisig descriptors and recomputes the checksum', () => {
    const signers = [makeSigner(9), makeSigner(10)]
    const body = multisigDescriptorBody(signers, 2)
    const first = deriveDescriptorAddress(parseDescriptor(body), 0, 0)
    const bsms = [
      'BSMS 1.0',
      `${body}#${descriptorChecksum(body)}`,
      '/0/*,/1/*',
      first.address
    ].join('\n')

    const direct = convertDescriptorXpubsToTpub(bsms)
    expect(direct.success).toBe(true)
    if (!direct.success) return
    expect(direct.value.converted).toBe(2)
    expect(direct.value.text).toContain(`[${signers[0]!.fingerprint}/44'/145'/0']tpub`)
    expect(direct.value.text).toContain(`[${signers[1]!.fingerprint}/44'/145'/0']tpub`)
    expect(direct.value.text).not.toContain('xpub')

    const parsed = parseColdConnectDescriptor(direct.value.text, { expectedNetwork: 'chipnet' })
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.value.scriptType).toBe('sh-multisig')
    expect(parsed.value.threshold).toBe(2)
    expect(parsed.value.signers).toHaveLength(2)
    expect(parsed.value.signers.every((signer) => signer.xpub.startsWith('tpub'))).toBe(true)
    expect(parsed.value.signers.map((signer) => signer.masterFingerprint)).toEqual(
      signers.map((signer) => signer.fingerprint)
    )
    expect(parsed.value.checksumValid).toBe(true)
    expect(deriveDescriptorAddress(parsed.value, 0, 0).address.startsWith('bchtest:p')).toBe(true)

    const converted = parseColdConnectDescriptor(bsms, {
      expectedNetwork: 'chipnet',
      convertMainnetXpubToTestnet: true
    })
    expect(converted.success).toBe(true)
    if (converted.success) {
      expect(converted.value.convertedFromMainnetXpub).toBe(true)
      expect(converted.value.signers.every((signer) => signer.xpub.startsWith('tpub'))).toBe(true)
    }
  })

  it('keeps tpub descriptors valid on chipnet and invalid on mainnet', () => {
    const signer = makeSigner(11, 'testnet')
    const body = pkhDescriptorBody(signer)
    const descriptor = `${body}#${descriptorChecksum(body)}`

    const chipnet = parseColdConnectDescriptor(descriptor, {
      expectedNetwork: 'chipnet',
      convertMainnetXpubToTestnet: true
    })
    expect(chipnet.success).toBe(true)
    if (chipnet.success) {
      expect(chipnet.value.signers[0]?.xpub).toBe(signer.xpub)
      expect(chipnet.value.convertedFromMainnetXpub).toBeUndefined()
    }

    const mainnet = parseColdConnectDescriptor(descriptor, {
      expectedNetwork: 'mainnet',
      convertMainnetXpubToTestnet: true
    })
    expect(mainnet.success).toBe(false)
    if (!mainnet.success) expect(mainnet.code).toBe('network_mismatch')
  })
})

describe('Cold Connect PSBT v145', () => {
  it('builds, serializes and signs a single-key P2PKH transaction', () => {
    const signer = makeSigner(10)
    const descriptor = parseDescriptor(pkhDescriptorBody(signer))
    const derived = deriveDescriptorAddress(descriptor, 0, 1)
    const prev = makePrevTx(derived.lockingBytecode)
    const destination = deriveDescriptorAddress(descriptor, 1, 0)
    const tx = makeSpendTx(prev.txid, [
      { valueSatoshis: 90000n, lockingBytecode: destination.lockingBytecode },
      { valueSatoshis: 9000n, lockingBytecode: deriveDescriptorAddress(parseDescriptor(pkhDescriptorBody(makeSigner(11))), 0, 0).lockingBytecode }
    ])
    const txHex = binToHex(encodeTransaction(tx))

    const built = buildPsbtV145({
      descriptor,
      transactionHex: txHex,
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 1]]
    })
    const parsed = parsePsbtBase64(built.psbtBase64)
    expect(parsed.inputSectionPadding).toBe(true)
    expect(parsed.inputs).toHaveLength(1)
    expect(parsed.outputs).toHaveLength(2)
    expect(parsePsbtBase64(serializePsbtBase64({ ...parsed, inputSectionPadding: false })).inputSectionPadding).toBeUndefined()

    const inputMap = parsed.inputs[0]!
    const derivations = mapFindAll(inputMap, PSBT_IN.bip32Derivation).map(parseDerivationEntry)
    expect(derivations).toHaveLength(1)
    expect(derivations[0]!.path).toBe("m/44'/145'/0'/0/1")

    const signed = signInput({
      signer,
      relativePath: '0/1',
      tx,
      inputIndex: 0,
      sourceOutputs: [{ valueSatoshis: 100000n, lockingBytecode: derived.lockingBytecode }],
      coveredBytecode: derived.lockingBytecode,
      sighashType: 0x61,
      algorithm: 'ecdsa'
    })
    inputMap.entries.push({
      key: Uint8Array.from([PSBT_IN.partialSig, ...signed.publicKey]),
      value: signed.signature
    })
    const signedBase64 = serializePsbtBase64(parsed)
    const validation = validateSignedPsbt({ psbtBase64: signedBase64, descriptor })
    expect(validation.complete).toBe(true)
    expect(validation.rawTransactionHex).toBeTruthy()
    expect(validation.txid).toBe(hashTransaction(hexToBin(validation.rawTransactionHex!)))
    expect(validation.summary.feeSatoshis).toBe(1000n)
    expect(validation.summary.outputs[0]?.isChange).toBe(true)
  })

  it('allows inputs not owned by the descriptor and preserves their unlocking bytecode', () => {
    const signer = makeSigner(12)
    const descriptor = parseDescriptor(pkhDescriptorBody(signer))
    const owned = deriveDescriptorAddress(descriptor, 0, 2)
    const destination = deriveDescriptorAddress(descriptor, 1, 0)
    const contractLockingBytecode = Uint8Array.from([
      0xa9,
      0x14,
      ...new Uint8Array(20).fill(9),
      0x87
    ])
    const contractUnlockingBytecode = Uint8Array.from([0x00, 0x01, 0x51])
    const ownedPrev = makePrevTx(owned.lockingBytecode, 100000n)
    const contractPrev = makePrevTx(contractLockingBytecode, 50000n)
    const tx: TransactionCommon = {
      version: 2,
      locktime: 0,
      inputs: [
        {
          outpointTransactionHash: hexToBin(contractPrev.txid),
          outpointIndex: 0,
          sequenceNumber: 0xffffffff,
          unlockingBytecode: contractUnlockingBytecode
        },
        {
          outpointTransactionHash: hexToBin(ownedPrev.txid),
          outpointIndex: 0,
          sequenceNumber: 0xffffffff,
          unlockingBytecode: new Uint8Array()
        }
      ],
      outputs: [{ valueSatoshis: 149000n, lockingBytecode: destination.lockingBytecode }]
    }
    const txHex = binToHex(encodeTransaction(tx))
    const built = buildPsbtV145({
      descriptor,
      transactionHex: txHex,
      previousTransactions: {
        [ownedPrev.txid]: ownedPrev.hex,
        [contractPrev.txid]: contractPrev.hex
      },
      inputPaths: [[1, 'receive', 2]]
    })
    const parsed = parsePsbtBase64(built.psbtBase64)
    expect(parsed.inputs).toHaveLength(2)
    expect(mapFindAll(parsed.inputs[0]!, PSBT_IN.bip32Derivation)).toHaveLength(0)
    expect(mapFind(parsed.inputs[0]!, PSBT_IN.redeemScript)).toBeUndefined()
    expect(mapFind(parsed.inputs[0]!, PSBT_IN.sighashType)).toBeUndefined()
    const ownedDerivations = mapFindAll(parsed.inputs[1]!, PSBT_IN.bip32Derivation).map(parseDerivationEntry)
    expect(ownedDerivations).toHaveLength(1)
    expect(ownedDerivations[0]!.path).toBe("m/44'/145'/0'/0/2")

    const sourceOutputs = [
      { valueSatoshis: 50000n, lockingBytecode: contractLockingBytecode },
      { valueSatoshis: 100000n, lockingBytecode: owned.lockingBytecode }
    ]
    const unsignedValidation = validateSignedPsbt({
      psbtBase64: built.psbtBase64,
      descriptor
    })
    expect(unsignedValidation.complete).toBe(false)
    expect(unsignedValidation.inputStatuses[0]).toMatchObject({ valid: true, collected: 0, required: 0 })
    expect(unsignedValidation.inputStatuses[1]).toMatchObject({ valid: false, collected: 0, required: 1 })

    const signed = signInput({
      signer,
      relativePath: '0/2',
      tx,
      inputIndex: 1,
      sourceOutputs,
      coveredBytecode: owned.lockingBytecode,
      sighashType: 0x61,
      algorithm: 'ecdsa'
    })
    parsed.inputs[1]!.entries.push({
      key: Uint8Array.from([PSBT_IN.partialSig, ...signed.publicKey]),
      value: signed.signature
    })
    const validation = validateSignedPsbt({
      psbtBase64: serializePsbtBase64(parsed),
      descriptor
    })
    expect(validation.complete).toBe(true)
    expect(validation.inputStatuses[0]).toMatchObject({ valid: true, collected: 0, required: 0 })
    expect(validation.inputStatuses[1]).toMatchObject({ valid: true, collected: 1, required: 1 })
    expect(validation.summary.totalInputSatoshis).toBe(150000n)
    expect(validation.summary.feeSatoshis).toBe(1000n)

    const finalTx = decodeTransaction(hexToBin(validation.rawTransactionHex!))
    if (typeof finalTx === 'string') throw new Error(finalTx)
    expect(binToHex(finalTx.inputs[0]!.unlockingBytecode)).toBe(binToHex(contractUnlockingBytecode))
    expect(finalTx.inputs[1]!.unlockingBytecode.length).toBeGreaterThan(0)
    expect(validation.txid).toBe(hashTransaction(hexToBin(validation.rawTransactionHex!)))
  })

  it('tracks partial signatures for 2-of-2 multisig and finalizes when complete', () => {
    const signers = [makeSigner(20), makeSigner(21)]
    const descriptor = parseDescriptor(multisigDescriptorBody(signers, 2))
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const destination = deriveDescriptorAddress(parseDescriptor(pkhDescriptorBody(makeSigner(22))), 0, 0)
    const tx = makeSpendTx(prev.txid, [
      { valueSatoshis: 95000n, lockingBytecode: destination.lockingBytecode }
    ])
    const txHex = binToHex(encodeTransaction(tx))
    const built = buildPsbtV145({
      descriptor,
      transactionHex: txHex,
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 0]]
    })
    const parsed = parsePsbtBase64(built.psbtBase64)
    const inputMap = parsed.inputs[0]!
    const sourceOutputs = [{ valueSatoshis: 100000n, lockingBytecode: derived.lockingBytecode }]

    for (const signer of signers) {
      const signed = signInput({
        signer,
        relativePath: '0/0',
        tx,
        inputIndex: 0,
        sourceOutputs,
        coveredBytecode: derived.redeemScript!,
        sighashType: 0x41,
        algorithm: 'schnorr'
      })
      inputMap.entries.push({
        key: Uint8Array.from([PSBT_IN.partialSig, ...signed.publicKey]),
        value: signed.signature
      })
      const current = serializePsbtBase64(parsed)
      const result = validateSignedPsbt({ psbtBase64: current, descriptor })
      if (signer === signers[0]) {
        expect(result.complete).toBe(false)
        expect(result.partial).toBe(true)
        expect(result.inputStatuses[0]).toMatchObject({ collected: 1, required: 2, valid: false })
        expect(result.partiallySignedPsbtBase64).toBe(current)
      } else {
        expect(result.complete).toBe(true)
        expect(result.inputStatuses[0]).toMatchObject({ collected: 2, required: 2, valid: true })
        expect(result.txid).toBeTruthy()
      }
    }
  })

  it('merges independent partial signatures for 2-of-2 multisig', () => {
    const signers = [makeSigner(23), makeSigner(24)]
    const descriptor = parseDescriptor(multisigDescriptorBody(signers, 2))
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const destination = deriveDescriptorAddress(parseDescriptor(pkhDescriptorBody(makeSigner(25))), 0, 0)
    const tx = makeSpendTx(prev.txid, [
      { valueSatoshis: 95000n, lockingBytecode: destination.lockingBytecode }
    ])
    const built = buildPsbtV145({
      descriptor,
      transactionHex: binToHex(encodeTransaction(tx)),
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 0]]
    })
    const sourceOutputs = [{ valueSatoshis: 100000n, lockingBytecode: derived.lockingBytecode }]
    const addSignature = (signer: TestSigner) => {
      const parsed = parsePsbtBase64(built.psbtBase64)
      const signed = signInput({
        signer,
        relativePath: '0/0',
        tx,
        inputIndex: 0,
        sourceOutputs,
        coveredBytecode: derived.redeemScript!,
        sighashType: 0x41,
        algorithm: 'schnorr'
      })
      parsed.inputs[0]!.entries.push({
        key: Uint8Array.from([PSBT_IN.partialSig, ...signed.publicKey]),
        value: signed.signature
      })
      return serializePsbtBase64(parsed)
    }

    const first = addSignature(signers[0]!)
    const second = addSignature(signers[1]!)
    expect(validateSignedPsbt({ psbtBase64: first, descriptor }).inputStatuses[0]).toMatchObject({
      collected: 1,
      required: 2,
      valid: false
    })
    expect(validateSignedPsbt({ psbtBase64: second, descriptor }).inputStatuses[0]).toMatchObject({
      collected: 1,
      required: 2,
      valid: false
    })

    const merged = mergePartialPsbts({ basePsbtBase64: first, incomingPsbtBase64: second })
    expect(merged.addedPartialSignatures).toBe(1)
    const validation = validateSignedPsbt({ psbtBase64: merged.psbtBase64, descriptor })
    expect(validation.complete).toBe(true)
    expect(validation.inputStatuses[0]).toMatchObject({ collected: 2, required: 2, valid: true })
    expect(validation.txid).toBeTruthy()
  })

  it('rejects merging PSBTs for different transactions', () => {
    const signer = makeSigner(26)
    const descriptor = parseDescriptor(pkhDescriptorBody(signer))
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const firstTx = makeSpendTx(prev.txid, [
      { valueSatoshis: 99000n, lockingBytecode: derived.lockingBytecode }
    ])
    const secondTx = makeSpendTx(prev.txid, [
      { valueSatoshis: 98000n, lockingBytecode: derived.lockingBytecode }
    ])
    const build = (transaction: TransactionCommon) =>
      buildPsbtV145({
        descriptor,
        transactionHex: binToHex(encodeTransaction(transaction)),
        previousTransactions: { [prev.txid]: prev.hex },
        inputPaths: [[0, 'receive', 0]]
      }).psbtBase64
    expect(() =>
      mergePartialPsbts({ basePsbtBase64: build(firstTx), incomingPsbtBase64: build(secondTx) })
    ).toThrow(ColdConnectError)
  })

  it('rejects mismatched descriptors and invalid signatures', () => {
    const signer = makeSigner(30)
    const descriptor = parseDescriptor(pkhDescriptorBody(signer))
    const otherDescriptor = parseDescriptor(pkhDescriptorBody(makeSigner(31)))
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const tx = makeSpendTx(prev.txid, [
      { valueSatoshis: 99000n, lockingBytecode: derived.lockingBytecode }
    ])
    const built = buildPsbtV145({
      descriptor,
      transactionHex: binToHex(encodeTransaction(tx)),
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 0]]
    })
    const parsed = parsePsbtBase64(built.psbtBase64)
    const signed = signInput({
      signer,
      relativePath: '0/0',
      tx,
      inputIndex: 0,
      sourceOutputs: [{ valueSatoshis: 100000n, lockingBytecode: derived.lockingBytecode }],
      coveredBytecode: derived.lockingBytecode,
      sighashType: 0x61,
      algorithm: 'ecdsa'
    })
    parsed.inputs[0]!.entries.push({
      key: Uint8Array.from([PSBT_IN.partialSig, ...signed.publicKey]),
      value: signed.signature
    })
    const signedBase64 = serializePsbtBase64(parsed)
    expect(() => validateSignedPsbt({ psbtBase64: signedBase64, descriptor: otherDescriptor })).toThrow(ColdConnectError)

    const corrupted = Uint8Array.from(signed.signature)
    corrupted[5] = corrupted[5]! ^ 0xff
    parsed.inputs[0]!.entries = parsed.inputs[0]!.entries.filter(
      (entry) => !(entry.key[0] === PSBT_IN.partialSig && binToHex(keyData(entry)) === binToHex(signed.publicKey))
    )
    parsed.inputs[0]!.entries.push({
      key: Uint8Array.from([PSBT_IN.partialSig, ...signed.publicKey]),
      value: corrupted
    })
    expect(() => validateSignedPsbt({ psbtBase64: serializePsbtBase64(parsed), descriptor })).toThrow(ColdConnectError)
  })

  it('rejects finalized inputs that are not owned by the descriptor', () => {
    const signer = makeSigner(32)
    const descriptor = parseDescriptor(pkhDescriptorBody(signer))
    const otherDescriptor = parseDescriptor(pkhDescriptorBody(makeSigner(33)))
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const tx = makeSpendTx(prev.txid, [
      { valueSatoshis: 99000n, lockingBytecode: derived.lockingBytecode }
    ])
    const built = buildPsbtV145({
      descriptor,
      transactionHex: binToHex(encodeTransaction(tx)),
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 0]]
    })
    const parsed = parsePsbtBase64(built.psbtBase64)
    const signed = signInput({
      signer,
      relativePath: '0/0',
      tx,
      inputIndex: 0,
      sourceOutputs: [{ valueSatoshis: 100000n, lockingBytecode: derived.lockingBytecode }],
      coveredBytecode: derived.lockingBytecode,
      sighashType: 0x61,
      algorithm: 'ecdsa'
    })
    const finalScriptSig = Uint8Array.from([
      signed.signature.length,
      ...signed.signature,
      signed.publicKey.length,
      ...signed.publicKey
    ])
    parsed.inputs[0]!.entries = parsed.inputs[0]!.entries.filter(
      (entry) => entry.key[0] !== PSBT_IN.bip32Derivation
    )
    parsed.inputs[0]!.entries.push({
      key: Uint8Array.from([PSBT_IN.finalScriptSig]),
      value: finalScriptSig
    })
    const finalized = serializePsbtBase64(parsed)
    expect(validateSignedPsbt({ psbtBase64: finalized, descriptor }).complete).toBe(true)
    expect(() =>
      validateSignedPsbt({ psbtBase64: finalized, descriptor: otherDescriptor })
    ).toThrow(ColdConnectError)
  })

  it('rejects a finalized multisig input from another descriptor', () => {
    const signers = [makeSigner(34), makeSigner(35)]
    const descriptor = parseDescriptor(multisigDescriptorBody(signers, 2))
    const otherDescriptor = parseDescriptor(
      multisigDescriptorBody([makeSigner(36), makeSigner(37)], 2)
    )
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const tx = makeSpendTx(prev.txid, [
      { valueSatoshis: 95000n, lockingBytecode: derived.lockingBytecode }
    ])
    const built = buildPsbtV145({
      descriptor,
      transactionHex: binToHex(encodeTransaction(tx)),
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 0]]
    })
    const parsed = parsePsbtBase64(built.psbtBase64)
    const sourceOutputs = [{ valueSatoshis: 100000n, lockingBytecode: derived.lockingBytecode }]
    const signatures = signers.map((signer) =>
      signInput({
        signer,
        relativePath: '0/0',
        tx,
        inputIndex: 0,
        sourceOutputs,
        coveredBytecode: derived.redeemScript!,
        sighashType: 0x41,
        algorithm: 'schnorr'
      }).signature
    )
    const redeemScript = derived.redeemScript!
    const finalScriptSig = Uint8Array.from([
      0x00,
      ...signatures.flatMap((signature) => [signature.length, ...signature]),
      redeemScript.length,
      ...redeemScript
    ])
    parsed.inputs[0]!.entries = parsed.inputs[0]!.entries.filter(
      (entry) => entry.key[0] !== PSBT_IN.bip32Derivation
    )
    parsed.inputs[0]!.entries.push({
      key: Uint8Array.from([PSBT_IN.finalScriptSig]),
      value: finalScriptSig
    })
    const finalized = serializePsbtBase64(parsed)
    expect(validateSignedPsbt({ psbtBase64: finalized, descriptor }).complete).toBe(true)
    expect(() =>
      validateSignedPsbt({ psbtBase64: finalized, descriptor: otherDescriptor })
    ).toThrow(ColdConnectError)
  })

  it('preserves CashTokens outputs in the PSBT and rejects token field mismatches', () => {
    const signer = makeSigner(40)
    const descriptor = parseDescriptor(pkhDescriptorBody(signer))
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const category = new Uint8Array(32).fill(7)
    const tx = makeSpendTx(prev.txid, [
      {
        valueSatoshis: 90000n,
        lockingBytecode: derived.lockingBytecode,
        token: { category, amount: 500n }
      }
    ])
    const built = buildPsbtV145({
      descriptor,
      transactionHex: binToHex(encodeTransaction(tx)),
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 0]]
    })
    const parsed = parsePsbtBase64(built.psbtBase64)
    expect(parsed.outputs[0]?.entries.some((entry) => entry.key[0] === 0x36)).toBe(true)

    const signed = signInput({
      signer,
      relativePath: '0/0',
      tx,
      inputIndex: 0,
      sourceOutputs: [{ valueSatoshis: 100000n, lockingBytecode: derived.lockingBytecode }],
      coveredBytecode: derived.lockingBytecode,
      sighashType: 0x61,
      algorithm: 'ecdsa'
    })
    parsed.inputs[0]!.entries.push({
      key: Uint8Array.from([PSBT_IN.partialSig, ...signed.publicKey]),
      value: signed.signature
    })
    const validation = validateSignedPsbt({
      psbtBase64: serializePsbtBase64(parsed),
      descriptor
    })
    expect(validation.complete).toBe(true)
    expect(validation.summary.tokenChanges[0]).toMatchObject({
      category: binToHex(category),
      inputAmount: 0n,
      outputAmount: 500n,
      delta: 500n
    })

    const mismatched = parsePsbtBase64(serializePsbtBase64(parsed))
    const tokenEntry = mapFind(mismatched.outputs[0]!, PSBT_OUT.cashToken)!
    tokenEntry.value = encodeTokenPrefix({ category, amount: 501n })
    expect(() =>
      validateSignedPsbt({ psbtBase64: serializePsbtBase64(mismatched), descriptor })
    ).toThrow(ColdConnectError)
  })
})

describe('Cold Connect UR framing', () => {
  it('round-trips PSBT UR frames and exposes scan progress', () => {
    const signer = makeSigner(50)
    const descriptor = parseDescriptor(pkhDescriptorBody(signer))
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const tx = makeSpendTx(prev.txid, [
      { valueSatoshis: 99000n, lockingBytecode: derived.lockingBytecode }
    ])
    const built = buildPsbtV145({
      descriptor,
      transactionHex: binToHex(encodeTransaction(tx)),
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 0]]
    })

    const single = encodePsbtToSingleUr(built.psbtBase64)
    expect(decodePsbtPayload(single)).toMatchObject({ psbtBase64: built.psbtBase64, source: 'ur' })

    const encoder = createPsbtUrEncoder(built.psbtBase64, 70)
    expect(encoder.fragmentCount).toBeGreaterThan(1)
    const collector = new PsbtUrCollector()
    let result = collector.receive('not-a-ur')
    expect(result.error).toBeTruthy()

    const secondCollector = new PsbtUrCollector()
    for (let i = 0; i < encoder.fragmentCount * 3; i++) {
      result = secondCollector.receive(encoder.nextPart())
      if (result.complete) break
    }
    expect(result.complete).toBe(true)
    expect(result.totalParts).toBe(encoder.fragmentCount)
    expect(secondCollector.resultPsbtBase64()).toBe(built.psbtBase64)
  })

  it('decodes hex and base64 PSBT payloads and rejects junk', () => {
    const signer = makeSigner(51)
    const descriptor = parseDescriptor(pkhDescriptorBody(signer))
    const derived = deriveDescriptorAddress(descriptor, 0, 0)
    const prev = makePrevTx(derived.lockingBytecode)
    const tx = makeSpendTx(prev.txid, [
      { valueSatoshis: 99000n, lockingBytecode: derived.lockingBytecode }
    ])
    const built = buildPsbtV145({
      descriptor,
      transactionHex: binToHex(encodeTransaction(tx)),
      previousTransactions: { [prev.txid]: prev.hex },
      inputPaths: [[0, 'receive', 0]]
    })
    const hex = binToHex(base64ToBin(built.psbtBase64))
    expect(decodePsbtPayload(hex)).toMatchObject({ psbtBase64: built.psbtBase64, source: 'hex' })
    expect(decodePsbtPayload(built.psbtBase64)).toMatchObject({ psbtBase64: built.psbtBase64, source: 'base64' })
    expect(() => decodePsbtPayload('definitely not a psbt')).toThrow(ColdConnectError)
  })

  it('collects multi-part ur:bytes descriptor payloads and decodes UTF-8 text', () => {
    const signer = makeSigner(52)
    const body = pkhDescriptorBody(signer)
    const text = `${body}#${descriptorChecksum(body)}`
    const bytes = new TextEncoder().encode(text)
    const ur = new UR(Buffer.from(encodeCborByteString(bytes)), 'bytes')
    const encoder = new UREncoder(ur, 25)
    expect(encoder.fragmentsLength).toBeGreaterThan(1)

    const single = new UrTextCollector()
    expect(single.receive(UREncoder.encodeSinglePart(ur)).complete).toBe(true)
    expect(single.resultText()).toBe(text)

    const collector = new UrTextCollector()
    const frames: string[] = []
    for (let i = 0; i < encoder.fragmentsLength; i++) frames.push(encoder.nextPart())
    let result = collector.receive(frames[frames.length - 1]!)
    for (const frame of frames.slice(0, -1).concat(frames[frames.length - 1]!)) {
      result = collector.receive(frame)
      if (result.complete) break
    }
    expect(result.complete).toBe(true)
    expect(result.totalParts).toBe(encoder.fragmentsLength)
    expect(collector.resultText()).toBe(text)

    const wrongType = new UrTextCollector(['bytes'])
    const psbtUr = new UR(Buffer.from(encodeCborByteString(Uint8Array.from([1, 2, 3]))), 'crypto-psbt')
    expect(wrongType.receive(UREncoder.encodeSinglePart(psbtUr)).error).toContain('Unsupported UR type')
  })
})
