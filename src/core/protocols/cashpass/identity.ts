import type { IdentitySnapshot } from '../../bcmr/bcmr-v2.schema'

/**
 * BCMR identity extension holding the event's start time as a decimal Unix timestamp string.
 *
 * The extension lives on `identities[authbase][timestamp].extensions`, so a client that only
 * downloads the registry still knows when the event happens without reading any ticket.
 */
export const EVENT_TIME_EXTENSION = 'eventTime'

const EVENT_TIME_PATTERN = /^\d+$/

/**
 * Returns a copy of the snapshot carrying the event time extension. The time is stored as a
 * string because BCMR extensions only allow string values.
 */
export function withEventTime(snapshot: IdentitySnapshot, eventTime: number | bigint): IdentitySnapshot {
    return {
        ...snapshot,
        extensions: {
            ...snapshot.extensions,
            [EVENT_TIME_EXTENSION]: String(eventTime),
        },
    }
}

/**
 * Reads the event time extension from an identity snapshot, or `undefined` when the identity does
 * not publish a usable timestamp (missing, non-numeric or zero).
 */
export function readEventTime(snapshot?: IdentitySnapshot): bigint | undefined {
    const raw = snapshot?.extensions?.[EVENT_TIME_EXTENSION]
    if (typeof raw !== 'string') return undefined

    const normalized = raw.trim()
    if (!EVENT_TIME_PATTERN.test(normalized)) return undefined

    const value = BigInt(normalized)
    return value > 0n ? value : undefined
}
