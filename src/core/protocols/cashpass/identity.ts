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

/**
 * BCMR identity URI holding the venue schematics image (the map the issuer marks seats on).
 *
 * Published as `identities[authbase][timestamp].uris.eventVenueSchematics`, so anyone holding a
 * ticket can render the venue map from the registry alone.
 */
export const EVENT_VENUE_SCHEMATICS_URI = 'eventVenueSchematics'

/**
 * Returns a copy of the snapshot publishing the venue schematics URI, or the snapshot unchanged
 * when the issuer did not upload a venue map.
 */
export function withVenueSchematics(snapshot: IdentitySnapshot, venueUri?: string): IdentitySnapshot {
    const normalized = venueUri?.trim()
    if (!normalized) return snapshot

    return {
        ...snapshot,
        uris: {
            ...snapshot.uris,
            [EVENT_VENUE_SCHEMATICS_URI]: normalized,
        },
    }
}

/** Reads the venue schematics URI from an identity snapshot, if the issuer published one. */
export function readVenueSchematics(snapshot?: IdentitySnapshot): string | undefined {
    const uri = snapshot?.uris?.[EVENT_VENUE_SCHEMATICS_URI]
    const normalized = typeof uri === 'string' ? uri.trim() : ''
    return normalized ? normalized : undefined
}
