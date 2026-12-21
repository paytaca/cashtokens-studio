import { binToHex, binToNumberUint32LE, hexToBin, numberToBinUint32LE, utf8ToBin } from 'bitauth-libauth-v3'
import { SeatMode, TicketTierType, type TicketTierZone } from './template'

/** CashTokens commitment limit after the 2026 network upgrade. */
export const MAX_COMMITMENT_BYTES = 128

/** Bytes occupied by the fixed header (tier + eventTime + seatMode). */
export const EVENT_HEADER_BYTES = 8

const EVENT_TIME_BYTES = 6
const EVENT_TIME_MAX = (1n << 48n) - 1n

export type EventTicketCommitment = {
    /** 1-byte unsigned integer, becomes the NFT type on the bottom of the altstack. */
    tier: number
    /** Unix timestamp in seconds, stored as 6 big-endian bytes. */
    eventTime: number | bigint
    seatMode: SeatMode
    /** Optional location text, e.g. `g1-s123-r12-x10B`. */
    seat?: string
}

function encodeTier(tier: number): string {
    if (!Number.isInteger(tier) || tier < 0 || tier > 255) {
        throw new RangeError('Ticket tier must be a 1-byte unsigned integer')
    }
    return tier.toString(16).padStart(2, '0')
}

function encodeEventTime(eventTime: number | bigint): string {
    const value = BigInt(eventTime)
    if (value < 0n || value > EVENT_TIME_MAX) {
        throw new RangeError('Event time must fit in 6 unsigned bytes')
    }
    return value.toString(16).padStart(EVENT_TIME_BYTES * 2, '0')
}

function encodeSeatMode(seatMode: number): string {
    if (!Number.isInteger(seatMode) || seatMode < 0 || seatMode > 255) {
        throw new RangeError('Seat mode must be a 1-byte unsigned integer')
    }
    return seatMode.toString(16).padStart(2, '0')
}

/**
 * Encodes a ticket in the CashPass commitment layout:
 * `tier (1) | eventTime (6, big-endian) | seatMode (1) | seat (utf8, optional)`.
 *
 * Returns the lowercase hex string expected by `createToken` and the BCMR helpers.
 */
export function encodeTicketCommitment({
    tier,
    eventTime,
    seatMode,
    seat = '',
}: EventTicketCommitment): string {
    const seatHex = binToHex(utf8ToBin(seat))
    const commitment = `${encodeTier(tier)}${encodeEventTime(eventTime)}${encodeSeatMode(seatMode)}${seatHex}`
    const byteLength = commitment.length / 2

    if (byteLength > MAX_COMMITMENT_BYTES) {
        throw new RangeError(`Ticket commitment exceeds ${MAX_COMMITMENT_BYTES} bytes`)
    }

    return commitment
}

/**
 * Commitment for the event collection's minting NFT. It carries the event time so later ticket
 * minting can read it back with `parseEventTicket()`, and declares the General tier with no seat.
 */
export function encodeEventHeaderCommitment(eventTime: number | bigint): string {
    return encodeTicketCommitment({
        tier: TicketTierType.General,
        eventTime,
        seatMode: SeatMode.None,
    })
}

const ZONE_LABEL_PATTERN = /^[A-Za-z0-9]+$/

/**
 * Folds a tier's zone/gate into the location half of a ticket commitment. The label is prefixed
 * with `s` for a section or `g` for a gate, matching the `seat` text format so the area
 * round-trips through parsing and stays verifiable from the UTXO alone.
 */
export function zoneToSeat(zone: TicketTierZone): { seatMode: SeatMode; seat: string } {
    const label = zone.label.trim()
    return zone.kind === 'gate'
        ? { seatMode: SeatMode.GateOnly, seat: `g${label}` }
        : { seatMode: SeatMode.SectionOnly, seat: `s${label}` }
}

/**
 * Validates a tier zone before it reaches a commitment: the label must be alphanumeric and short
 * enough that the prefixed location text still fits after the fixed commitment header. An absent
 * zone is valid.
 */
export function isTicketTierZoneValid(zone?: TicketTierZone): boolean {
    if (!zone) return true
    const label = zone.label?.trim() ?? ''
    if (!ZONE_LABEL_PATTERN.test(label)) return false
    return utf8ToBin(zoneToSeat(zone).seat).length <= MAX_COMMITMENT_BYTES - EVENT_HEADER_BYTES
}

/** Bytes used by the tier minter's remaining-ticket counter (unsigned 32-bit little-endian). */
export const TIER_MINTER_REMAINING_BYTES = 4

/** Bytes in a tier-minter commitment: one tier byte plus the 4-byte counter. */
export const TIER_MINTER_COMMITMENT_BYTES = 1 + TIER_MINTER_REMAINING_BYTES

export type TierMinterCounter = {
    /** Tier byte, matching the first byte of every ticket in the tier. */
    tier: number
    /** Tickets still mintable before the tier cap is reached. */
    remaining: number
}

/**
 * Encodes a tier-minter commitment: `tier (1 byte) | remaining (4-byte little-endian)`.
 *
 * The contract decrements `remaining` by the number of tickets in each batch, so the counter is
 * the on-chain per-tier capacity. A fresh tier minter starts with `remaining === maxQuantity`.
 */
export function encodeTierMinterCommitment({ tier, remaining }: TierMinterCounter): string {
    if (!Number.isInteger(tier) || tier < 1 || tier > 255) {
        throw new RangeError('Tier minter tier must be a 1-byte unsigned integer (1-255)')
    }
    if (!Number.isInteger(remaining) || remaining < 0 || remaining > 0xFFFFFFFF) {
        throw new RangeError('Tier minter remaining must be an unsigned 32-bit integer')
    }
    return `${encodeTier(tier)}${binToHex(numberToBinUint32LE(remaining))}`
}

/** Decodes a tier-minter commitment, returning `undefined` when it is malformed. */
export function decodeTierMinterCommitment(commitment: string): TierMinterCounter | undefined {
    const normalized = commitment.trim().toLowerCase()
    if (!/^[0-9a-f]+$/.test(normalized) || normalized.length !== TIER_MINTER_COMMITMENT_BYTES * 2) {
        return undefined
    }

    const tier = Number.parseInt(normalized.slice(0, 2), 16)
    const remaining = binToNumberUint32LE(hexToBin(normalized.slice(2)))
    if (!Number.isInteger(tier) || tier < 1 || tier > 255) return undefined
    return { tier, remaining }
}
