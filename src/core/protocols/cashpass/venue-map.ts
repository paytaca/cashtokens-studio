import { utf8ToBin } from 'bitauth-libauth-v3'
import { EVENT_HEADER_BYTES, MAX_COMMITMENT_BYTES } from './commitment'
import { SeatFlag, SeatMode } from './template'

/** A single seat placed on the venue image. */
export type VenueSeat = {
    id: string
    /** Horizontal position relative to the image, 0..1. */
    x: number
    /** Vertical position relative to the image, 0..1. */
    y: number
    gate?: string
    section?: string
    row?: string
    /** The seat identifier itself, e.g. `10B`; required. */
    seat: string
}

/** The venue image plus every seat the issuer placed on it. */
export type VenueMap = {
    /** `ipfs://` URI of the uploaded venue image. */
    imageUri: string
    seats: VenueSeat[]
}

/** Seat text bytes available after the fixed commitment header. */
export const MAX_SEAT_TEXT_BYTES = MAX_COMMITMENT_BYTES - EVENT_HEADER_BYTES

const SEGMENT_PATTERN = /^[A-Za-z0-9]+$/

const trimmed = (value?: string): string | undefined => {
    const normalized = value?.trim()
    return normalized ? normalized : undefined
}

/**
 * Builds the CashPass location text: `g<gate>-s<section>-r<row>-x<seat>`.
 * Segments are omitted when the ticket does not carry that part.
 */
export function seatToLocation(seat: VenueSeat): string {
    return [
        trimmed(seat.gate) ? `g${trimmed(seat.gate)}` : undefined,
        trimmed(seat.section) ? `s${trimmed(seat.section)}` : undefined,
        trimmed(seat.row) ? `r${trimmed(seat.row)}` : undefined,
        trimmed(seat.seat) ? `x${trimmed(seat.seat)}` : undefined,
    ].filter((segment): segment is string => Boolean(segment)).join('-')
}

/** Derives the informational `SeatMode` bitmask from the segments the seat carries. */
export function seatToSeatMode(seat: VenueSeat): SeatMode {
    let mode = 0
    if (trimmed(seat.gate)) mode |= SeatFlag.Gate
    if (trimmed(seat.section)) mode |= SeatFlag.Section
    if (trimmed(seat.row)) mode |= SeatFlag.Row
    if (trimmed(seat.seat)) mode |= SeatFlag.Seat
    return mode as SeatMode
}

/** Keeps generated markers away from the image border so every label stays fully visible. */
export const SEQUENTIAL_SEAT_MARGIN = 0.08

/**
 * Builds `count` seats numbered `1`..`count`, laid out row by row in a grid over the venue image.
 * Only the `seat` segment is set, so each location reads `x1`, `x2`, … and the result is a valid
 * {@link VenueMap} without any manual placement.
 *
 * @param count - number of seats to generate; non-positive values produce an empty list
 * @param columns - markers per row; defaults to a square-ish grid
 */
export function generateSequentialSeats(count: number, columns?: number): VenueSeat[] {
    const total = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
    if (total === 0) return []

    const perRow = Math.max(1, Math.min(total, Math.floor(columns ?? Math.ceil(Math.sqrt(total)))))
    const rows = Math.ceil(total / perRow)

    const place = (index: number, span: number): number => {
        if (span === 1) return 0.5
        return SEQUENTIAL_SEAT_MARGIN + ((index + 0.5) * (1 - 2 * SEQUENTIAL_SEAT_MARGIN)) / span
    }

    return Array.from({ length: total }, (_, index) => ({
        id: `seq-${index + 1}`,
        x: place(index % perRow, perRow),
        y: place(Math.floor(index / perRow), rows),
        seat: String(index + 1),
    }))
}

export type VenueSeatValidationError =
    | 'seatRequired'
    | 'segmentInvalid'
    | 'coordinatesInvalid'
    | 'seatTooLong'
    | 'duplicateSeat'

export type VenueSeatValidation =
    | { success: true }
    | { success: false; error: VenueSeatValidationError }

/**
 * Validates one seat against the CashPass location format and the other seats on the map.
 * Returns a stable error code so the presentation layer can localise it.
 */
export function validateVenueSeat(seat: VenueSeat, seats: VenueSeat[] = []): VenueSeatValidation {
    if (!trimmed(seat.seat)) return { success: false, error: 'seatRequired' }

    const segments = [seat.gate, seat.section, seat.row, seat.seat]
    if (segments.some((segment) => trimmed(segment) && !SEGMENT_PATTERN.test(trimmed(segment)!))) {
        return { success: false, error: 'segmentInvalid' }
    }

    const coordinatesValid =
        Number.isFinite(seat.x) && seat.x >= 0 && seat.x <= 1 &&
        Number.isFinite(seat.y) && seat.y >= 0 && seat.y <= 1
    if (!coordinatesValid) return { success: false, error: 'coordinatesInvalid' }

    const location = seatToLocation(seat)
    if (utf8ToBin(location).length > MAX_SEAT_TEXT_BYTES) {
        return { success: false, error: 'seatTooLong' }
    }

    const duplicate = seats.some((other) => other.id !== seat.id && seatToLocation(other) === location)
    if (duplicate) return { success: false, error: 'duplicateSeat' }

    return { success: true }
}

/** Validates the whole map; returns the first seat error, or `undefined` when it is valid. */
export function validateVenueMap(map: VenueMap | undefined): VenueSeatValidationError | undefined {
    if (!map) return undefined

    for (const seat of map.seats) {
        const result = validateVenueSeat(seat, map.seats)
        if (!result.success) return result.error
    }

    return undefined
}
