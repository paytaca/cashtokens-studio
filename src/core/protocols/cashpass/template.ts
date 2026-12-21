import { bigIntToVmNumber, binToHex, sha256, utf8ToBin } from "bitauth-libauth-v3"
import { NftCategoryField, ParsableNftCollection } from "../../bcmr/bcmr-v2.schema"
import { CreateBcmrOptions, createTokenRegistry } from "../../bcmr/registry-helpers"
import { NftTypesMap } from "../../bcmr/bcmr-v2.schema-extra-types"

export const templateId = '1'

/**
 * CashScript contract version this build targets. Every event records the version it was created
 * with in `extensions.cashtokensStudio.contractVersion`; the app refuses to mint tickets for an
 * event whose version it does not support, so a contract change can never mint against stale
 * bytecode.
 */
export const CONTRACT_VERSION = '0.14.0'

/**
 * Returns whether a recorded `contractVersion` is supported by this build. Only the major and
 * minor components are compared, so patch releases of a supported contract stay compatible and a
 * missing or non-string version is treated as unsupported.
 */
export function isSupportedContractVersion(version: unknown): boolean {
    if (typeof version !== 'string') return false
    const [major, minor] = version.trim().split('.')
    const [supportedMajor, supportedMinor] = CONTRACT_VERSION.split('.')
    return major === supportedMajor && minor === supportedMinor
}

/**
 * Commitment layout (maximum 128 bytes since the 2026 upgrade, 120 of them for `seat`):
 * - byte 0: `tier`, 1-byte unsigned integer (1-255). It becomes the NFT type, i.e. the
 *   bottom item on the altstack, so `tiersToNftTypes` keys it as a canonical VM number.
 * - bytes 1-6: `eventTime`, 6-byte big-endian Unix timestamp.
 * - byte 7: `seatMode`, 1-byte bitmask (see {@link SeatMode}).
 * - bytes 8-127: `seat`, UTF-8 location text built from gate-section-row-seat segments with
 *   the prefixes `g`, `s`, `r` and `x`, e.g. `g1-s123-r12-x10B`. A segment is omitted when the
 *   ticket doesn't carry that part, and any trailing bytes after `seatMode = 0` are ignored.
 *
 * Parsing leaves the altstack as `[tier, eventTime, seatMode, seat]`; the price is carried by
 * the fungible token amount of each ticket UTXO rather than by the commitment.
 */
export const bytecode = '00cf517f7c0051807e816b567f7cbc816b517f7c76816b81636b6775006b68'

export enum SeatFlag {
    None    = 0b0000, // 0
    Seat    = 0b0001, // 1
    Row     = 0b0010, // 2
    Section = 0b0100, // 4
    Gate    = 0b1000, // 8
}

export enum SeatMode {
    None                 = 0b0000, // 0
    SeatOnly             = 0b0001, // 1
    RowOnly              = 0b0010, // 2
    RowSeat              = 0b0011, // 3
    SectionOnly          = 0b0100, // 4
    SectionSeat          = 0b0101, // 5
    SectionRow           = 0b0110, // 6
    SectionRowSeat       = 0b0111, // 7
    GateOnly             = 0b1000, // 8
    GateSeat             = 0b1001, // 9
    GateRow              = 0b1010, // 10
    GateRowSeat          = 0b1011, // 11
    GateSection          = 0b1100, // 12
    GateSectionSeat      = 0b1101, // 13
    GateSectionRow       = 0b1110, // 14
    GateSectionRowSeat   = 0b1111, // 15
}

export const fields: NftCategoryField = {
    eventTime: {
        name: 'Event Time',
        description: 'The date and time of the event (Unix timestamp)',
        encoding: { type: 'number' },
    },
    seatMode: {
        name: 'Seating Mode',
        description: 'Bitmask indicating which location segments (gate, section, row, seat) the ticket carries',
        encoding: { type: 'number' },
    },
    seat: {
        name: 'Seat',
        description: 'Ticket location as gate-section-row-seat segments with the prefixes g, s, r and x, e.g. "g1-s123-r12-x10B". A segment is omitted when the ticket does not carry that part; trailing bytes are ignored when seatMode is 0.',
        encoding: { type: 'utf8' },
    },
};

/**
 * Altstack field order shared by every tier. The tier is the bottom altstack item (the NFT
 * type), so fields start after it and always keep the same positions.
 */
export function getTicketFields(): string[] {
    return ['eventTime', 'seatMode', 'seat'];
}

export enum TicketTierType {
    General = 1,
    VIP = 2
}

/**
 * Event-level seating policy. Open seating does not assign places (general admission or a
 * zone), while assigned seating pins every ticket to a seat on the venue map.
 */
export const SeatingMode = {
    Open: 'open',
    Assigned: 'assigned',
} as const

export type SeatingMode = typeof SeatingMode[keyof typeof SeatingMode]

/**
 * Optional zone or gate assigned to a tier on open-seating events. The label is folded into
 * every ticket's commitment as location text — a `section` labelled `A` mints tickets whose
 * `seat` reads `sA`, a `gate` labelled `1` reads `g1` — so a tier's area is verifiable from the
 * UTXO alone. Assigned seating ignores it, because those tickets carry a seat instead.
 */
export type TicketTierZone = {
    kind: 'section' | 'gate'
    label: string
}

export type TicketTier = {
    /** 1-byte integer (0–255) that maps to the hex key on the bottom of the altstack */
    type: number;
    name: string;
    description: string;
    fields: string[];
    /** Ticket price in satoshis; carried by each ticket's fungible token amount. */
    priceSats: number;
    /** Maximum number of tickets this tier can ever mint. */
    maxQuantity: number;
    /** Optional zone or gate for open seating; ignored when the event assigns seats. */
    zone?: TicketTierZone;
}

/**
 * Event capacity metadata published in `registry.extensions.cashtokensStudio`.
 *
 * `totalCapacity` includes the unsold buffer: `totalCapacity = sellable + bufferCount`.
 * The fungible genesis supply is always `MAX_VM_NUMBER`, so capacity is the only real limit.
 */
export type EventSupplyMetadata = {
    seatingMode: SeatingMode;
    totalCapacity: number;
    bufferCount: number;
    waitlist: boolean;
    /** Address of the tier-minter contract that guards every tier counter. */
    minterAddress?: string;
    /** Address of the seller contract that holds minted inventory. */
    sellerAddress?: string;
    /** Address of the cashier contract that receives sale proceeds. */
    cashierAddress?: string;
    /** Public key hash of the organizer, used by the seller contract's reclaim path. */
    ownerPkh?: string;
}

/** Stable hex key for a tier, matching the BCMR `types` keys and the extension maps. */
export function tierKey(type: number): string {
    return binToHex(bigIntToVmNumber(BigInt(type)))
}

/**
 * Default tiers helper.
 * Tier type should be 1 byte and becomes the nft type, i.e. the bottomAltStackHex
 */
export const tiers: TicketTier[] = structuredClone(
    [
        {
            type: TicketTierType.General,
            name: 'General admission ticket',
            description: 'General admission ticket, with designated seats or area',
            fields: getTicketFields(),
            priceSats: 0,
            maxQuantity: 100,
        },
        {
            type: TicketTierType.VIP,
            name: 'VIP Pass',
            description: 'VIP access ticket',
            fields: getTicketFields(),
            priceSats: 0,
            maxQuantity: 10,
        }
    ]
)

/**
 * Helper to avoid duplicate type
 */
export function addTier(tiers: TicketTier[], newTier: TicketTier) {
    if ((new Set(tiers.map(t => t.type))).has(newTier.type)) {
        throw new Error('Duplicate type')
    }
    tiers.push(newTier)
    return tiers
}

export function tiersToNftTypes(tiers: TicketTier[]): ParsableNftCollection['types'] {
    const types: NftTypesMap = {}
    tiers.forEach((tier: TicketTier) => {
        types[tierKey(tier.type)] = {
            name: tier.name,
            description: tier.description,
            fields: tier.fields,
        }
    })
    return types
}

/** Returns the first unused 1-byte tier value, or `undefined` when all 255 tiers are taken. */
export function nextTierType(tiers: TicketTier[]): number | undefined {
    const used = new Set(tiers.map((tier) => tier.type))
    for (let type = 1; type <= 255; type += 1) {
        if (!used.has(type)) return type
    }
    return undefined
}

export function createEventTicketRegistryTemplate(
    options: CreateBcmrOptions & { tiers: TicketTier[]; supply: EventSupplyMetadata }
) {
    const template = createTokenRegistry(options)
    const timestamp = Object.keys(template.registry.identities![options.authbase]!)[0]!
    if (!template.registry.identities![options.authbase]![timestamp]!.token!.nfts) {
        throw new Error('NftCategory required')
    }
    template.registry.identities![options.authbase]![timestamp]!.token!.nfts!.fields = fields
    const collection = template.registry.identities![options.authbase]![timestamp]!.token!.nfts!.parse as ParsableNftCollection
    collection.bytecode = bytecode
    collection.types = tiersToNftTypes(options.tiers)

    const cashtokensStudio = template.registry.extensions!.cashtokensStudio! as Record<string, unknown>
    cashtokensStudio.t = templateId
    cashtokensStudio.contractVersion = CONTRACT_VERSION
    cashtokensStudio.seatingMode = options.supply.seatingMode
    cashtokensStudio.totalCapacity = String(options.supply.totalCapacity)
    cashtokensStudio.bufferCount = String(options.supply.bufferCount)
    cashtokensStudio.waitlist = String(options.supply.waitlist)
    cashtokensStudio.maxQuantity = Object.fromEntries(
        options.tiers.map((tier) => [tierKey(tier.type), String(tier.maxQuantity)])
    )
    cashtokensStudio.priceSats = Object.fromEntries(
        options.tiers.map((tier) => [tierKey(tier.type), String(tier.priceSats)])
    )
    const zones = Object.fromEntries(
        options.tiers
            .filter((tier) => tier.zone?.label?.trim())
            .map((tier) => [tierKey(tier.type), { kind: tier.zone!.kind, label: tier.zone!.label.trim() }])
    )
    if (Object.keys(zones).length > 0) cashtokensStudio.zone = zones
    if (options.supply.minterAddress) cashtokensStudio.minterAddress = options.supply.minterAddress
    if (options.supply.sellerAddress) cashtokensStudio.sellerAddress = options.supply.sellerAddress
    if (options.supply.cashierAddress) cashtokensStudio.cashierAddress = options.supply.cashierAddress
    if (options.supply.ownerPkh) cashtokensStudio.ownerPkh = options.supply.ownerPkh

    // `createTokenRegistry` hashes the registry before the template fields are applied, so the
    // content hash has to be recomputed from the finished document.
    template.contentHash = binToHex(sha256.hash(utf8ToBin(JSON.stringify(template.registry))))
    return template
}

export type EventMetadata = EventSupplyMetadata & {
    /** Contract version recorded when the event was created; absent on pre-versioning events. */
    contractVersion?: string
    maxQuantity: Record<string, number>
    priceSats: Record<string, number>
    /** Per-tier zone/gate label keyed by tier key; empty unless the event uses open seating. */
    zone: Record<string, TicketTierZone>
}

function readNumberRecord(value: unknown): Record<string, number> {
    if (!value || typeof value !== 'object') return {}
    const result: Record<string, number> = {}
    for (const [key, raw] of Object.entries(value)) {
        const parsed = Number(raw)
        if (Number.isFinite(parsed) && parsed >= 0) result[key] = parsed
    }
    return result
}

function readZoneRecord(value: unknown): Record<string, TicketTierZone> {
    if (!value || typeof value !== 'object') return {}
    const result: Record<string, TicketTierZone> = {}
    for (const [key, raw] of Object.entries(value)) {
        if (!raw || typeof raw !== 'object') continue
        const entry = raw as Record<string, unknown>
        const label = typeof entry.label === 'string' ? entry.label.trim() : ''
        if ((entry.kind === 'section' || entry.kind === 'gate') && label) {
            result[key] = { kind: entry.kind, label }
        }
    }
    return result
}

/**
 * Reads the CashPass event metadata from the registry extension written by the event wizard.
 * Returns `undefined` for any registry that is not a CashPass event ticket (`t !== templateId`),
 * so generic BCMR registries keep working untouched.
 */
export function readEventMetadata(extension: unknown): EventMetadata | undefined {
    if (!extension || typeof extension !== 'object') return undefined
    const source = extension as Record<string, unknown>
    if (source.t !== templateId) return undefined

    const seatingMode = source.seatingMode === SeatingMode.Assigned ? SeatingMode.Assigned : SeatingMode.Open
    const totalCapacity = Number(source.totalCapacity)
    const bufferCount = Number(source.bufferCount)

    return {
        seatingMode,
        totalCapacity: Number.isFinite(totalCapacity) && totalCapacity >= 0 ? totalCapacity : 0,
        bufferCount: Number.isFinite(bufferCount) && bufferCount >= 0 ? bufferCount : 0,
        waitlist: source.waitlist === 'true' || source.waitlist === true,
        contractVersion: typeof source.contractVersion === 'string' ? source.contractVersion : undefined,
        maxQuantity: readNumberRecord(source.maxQuantity),
        priceSats: readNumberRecord(source.priceSats),
        zone: readZoneRecord(source.zone),
        minterAddress: typeof source.minterAddress === 'string' ? source.minterAddress : undefined,
        sellerAddress: typeof source.sellerAddress === 'string' ? source.sellerAddress : undefined,
        cashierAddress: typeof source.cashierAddress === 'string' ? source.cashierAddress : undefined,
        ownerPkh: typeof source.ownerPkh === 'string' ? source.ownerPkh : undefined,
    }
}
