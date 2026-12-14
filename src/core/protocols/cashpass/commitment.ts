import { binToHex, utf8ToBin } from 'bitauth-libauth-v3'
import { SeatMode, TicketTierType } from './template'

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
