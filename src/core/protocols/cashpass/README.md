# CashPass

CashPass is an event-ticketing protocol built on Bitcoin Cash CashTokens. Every ticket is an
NFT whose commitment encodes the ticket tier, the event time and the ticket's location in the
venue. Nothing about the ticket is stored off-chain except the usual BCMR metadata registry,
so a ticket can be verified and rendered from the UTXO alone.

This directory implements the CashPass event-ticket template: the commitment layout, the
parsing bytecode, the BCMR registry wiring, a decoder for reading tickets back, and the three
CashScript contracts that mint, sell and settle tickets.

## Ticket model

- **Tier** — the NFT type. It is the bottom item on the altstack, not a declared field.
- **Price** — carried by the **fungible token amount** of the ticket UTXO, which makes every
  ticket a Mixed CashToken (NFT + amount). The commitment has no price bytes.
- **Capacity** — enforced per tier by a dedicated tier-minter contract. The fungible genesis
  supply is `MAX_VM_NUMBER`; the real limit is each minter's remaining counter.
- **Identity / metadata** — published through a BCMR registry (`createEventTicketRegistryTemplate`).

## Commitment layout

Since the 2026 network upgrade the NFT commitment limit is **128 bytes** (previously 40), which
leaves up to **120 bytes** of location text.

| Bytes | Field | Encoding |
| --- | --- | --- |
| `0` | `tier` | 1-byte unsigned integer, `1`–`255`. Becomes the NFT type. |
| `1`–`6` | `eventTime` | 6-byte **big-endian** Unix timestamp (seconds). |
| `7` | `seatMode` | 1-byte bitmask of the location segments the ticket carries. |
| `8`–`127` | `seat` | UTF-8 location text. Omitted (or ignored) when the ticket has no assigned place. |

Example — a VIP ticket for 2024-05-28T14:56:32Z, seat `g1-s123-r12-x10B`:

```
02 00006655f0a0 0f 67312d733132332d7231322d78313042
│  │             │  └ "g1-s123-r12-x10B"
│  │             └ seatMode 0b1111 (gate, section, row, seat)
│  └ eventTime 0x6655f0a0 = 1716908192
└ tier 2 = VIP
```

`encodeTicketCommitment()` builds this layout and `decodeTierMinterCommitment()` /
`encodeTierMinterCommitment()` handle the separate `tier | remaining` counter used by the tier
minter (see below).

### `seatMode` flags

| Flag | Value | Meaning |
| --- | --- | --- |
| `Gate` | `0b1000` | ticket carries a gate |
| `Section` | `0b0100` | ticket carries a section |
| `Row` | `0b0010` | ticket carries a row |
| `Seat` | `0b0001` | ticket carries a seat |

The `SeatMode` enum enumerates the 16 combinations (`None`, `SeatOnly`, … `GateSectionRowSeat`).
The flags are informational: the parser does not cross-check them against the location text.

## Seat text

```
g<gate>-s<section>-r<row>-x<seat>
```

- Fixed order: gate, section, row, seat.
- A segment is omitted when the ticket does not carry that part: `g1-s123`, `x10B`, or empty.
- Segment values are `[A-Za-z0-9]+`. `-` is the separator and must not appear in a value.
- Case is preserved (`x10B` is not `x10b`).
- The whole text is **ignored when `seatMode` is `0`**, so producers may leave stale or padding
  bytes there; the parser discards them and reports an empty seat.

`seatToLocation()` / `seatToSeatMode()` build the text and bitmask from a `VenueSeat`, and
`validateVenueMap()` / `validateVenueSeat()` reject malformed segments, out-of-range coordinates,
over-long locations and duplicates.

### Open and zoned seating conventions

A tier is either **assigned** or **open**, and the two use the location half differently:

- **Assigned seating** — every ticket carries a seat pinned to the venue map. The issuer picks a
  seat (or a run of seats) at mint time and the ticket stores the full `g…-s…-r…-x…` text.
- **Open / zoned seating** — tickets are general admission. A tier may still declare a single
  zone or gate, which is folded into the commitment automatically:
  `{ kind: 'section', label: 'A' }` → `seatMode = SectionOnly`, `seat = 'sA'`;
  `{ kind: 'gate', label: '1' }` → `seatMode = GateOnly`, `seat = 'g1'`.
  The tier publishes its zone in the registry (below), and `zoneToSeat()` performs the fold.
  `isTicketTierZoneValid()` enforces `[A-Za-z0-9]+` and the commitment size limit.

There is no separate zone picker or seat map for open seating: the zone is derived from the tier
configuration, so a buyer can still tell which area their ticket belongs to from the UTXO alone.

## Parsing bytecode

```
00cf517f7c0051807e816b567f7cbc816b517f7c76816b81636b6775006b68
```

Evaluated by the standard BCMR parsing transaction (`parseNft` / `parseNftState`), it:

1. `OP_0 OP_UTXOTOKENCOMMITMENT` — reads the commitment of input 0, the NFT being parsed.
2. Splits the tier byte, appends `0x00`, and runs `OP_BIN2NUM` so tiers `1`–`255` become
   canonical VM numbers (`128` → `8000`, `200` → `c800`).
3. Splits the 6-byte event time, reverses it and runs `OP_BIN2NUM`, producing the minimal
   little-endian VM number a BCMR client expects for a `number` field.
4. Splits `seatMode` and pushes it as a VM number.
5. If `seatMode != 0`, pushes the remaining bytes as the seat text; if `seatMode == 0`, drops
   them and pushes an empty item.
6. Leaves exactly one truthy item on the main stack.

Resulting altstack, bottom first:

```
[tier, eventTime, seatMode, seat]
```

`tier` is the NFT type key; the rest map positionally onto the type's `fields`.

## BCMR registry

`createEventTicketRegistryTemplate()` fills a registry identity's NFT category with:

- `fields`: `eventTime` (number), `seatMode` (number), `seat` (utf8).
- `parse.bytecode`: the bytecode above.
- `parse.types`: one entry per tier, keyed by the tier's canonical VM number hex.
- `extensions.cashtokensStudio`: the event metadata (below).

The identity itself publishes the event start in `identities[authbase][timestamp].extensions.eventTime`
(a decimal Unix timestamp string), so a client that only has the registry can show the event date
without decoding a ticket. Use `withEventTime()` / `readEventTime()` for that extension.

The venue schematics image, when the issuer uploads one, is published in
`identities[authbase][timestamp].uris.eventVenueSchematics` as an `ipfs://` URI, so the map travels
with the registry. Use `withVenueSchematics()` / `readVenueSchematics()` for it. Ticket minting
reads that map back (seats live in the local venue-map record) so the issuer can assign a seat,
which is encoded into the ticket's `seatMode` and `seat` fields.

Default tiers are `TicketTierType.General = 1` and `TicketTierType.VIP = 2`; use `addTier()` to
add more (types are unique and 1-byte). `tiersToNftTypes()` converts them to the `types` map.

### `extensions.cashtokensStudio`

All numeric values are stored as decimal strings, matching the BCMR `Extensions` shape (strings,
one-level maps, or two-level maps of strings). `readEventMetadata()` decodes them back.

| Key | Type | Meaning |
| --- | --- | --- |
| `t` | string | Template id. `'1'` marks a CashPass event ticket; `'0'` is a generic Cashtokens Studio registry. |
| `contractVersion` | string | Contract version the event was created with, e.g. `'0.14.0'`. |
| `seatingMode` | string | `'open'` or `'assigned'`. |
| `totalCapacity` | string | `sellable + bufferCount`. |
| `bufferCount` | string | Capacity held back for tiers added after publication. |
| `waitlist` | string | `'true'` / `'false'`. |
| `maxQuantity` | `{ [tierKey]: string }` | Per-tier ticket cap. |
| `priceSats` | `{ [tierKey]: string }` | Per-tier price in satoshis. |
| `zone` | `{ [tierKey]: { kind, label } }` | Optional per-tier zone/gate for open seating (`kind` is `'section'` or `'gate'`). |
| `minterAddress` | string | Address of the tier-minter contract. |
| `sellerAddress` | string | Address of the seller contract. |
| `cashierAddress` | string | Address of the cashier contract. |
| `ownerPkh` | string | Organizer public key hash, used by the seller's reclaim path. |

`readEventMetadata()` returns `undefined` unless `t === '1'`, so a generic BCMR registry (no
`t`, or `t === '0'`) is never treated as a CashPass event and ordinary minting is unaffected.

### Contract versioning

`CONTRACT_VERSION` (`template.ts`) is the version this build targets and is written into every
new event as `contractVersion`. `isSupportedContractVersion()` compares **major.minor** only, so
patch releases of a supported contract stay compatible. Minting and adding tiers are **disabled**
(not hidden) when an event records a missing or unsupported version, so a contract change can
never mint against stale bytecode. Generic collections carry no `contractVersion` and are never
gated.

## API

```ts
import { parseEventTicket, SeatMode, TicketTierType } from 'src/core/protocols/cashpass'

const result = parseEventTicket(commitmentBytes)

if (result.success) {
    const { typeKey, type, eventTime, seatMode, seat } = result.ticket
    // typeKey: '02', type.name: 'VIP Pass', eventTime: 1716908192n, seatMode: 15, seat: 'g1-s123-r12-x10B'
} else {
    // result.error: parse failure, unknown tier, or malformed commitment
}
```

`parseEventTicket(commitment, ticketTypes = tiers)` accepts a custom tier list when the
collection does not use the defaults. Failures are returned as
`{ success: false, error: string }` rather than thrown.

## Constraints and gotchas

- **128-byte commitment cap** (2026 upgrade) → 120 bytes of location text. Anything longer
  cannot be broadcast.
- **`eventTime` must be positive.** It is stored as raw bytes in the commitment, but the
  altstack value is a signed VM number; a hand-built commitment with the top bit set decodes as
  negative.
- **`seatMode` is informational.** The bytecode does not validate the text against the flags.
- **Trailing bytes are ignored when `seatMode == 0`**, not rejected.
- **Commitments shorter than 8 bytes fail to parse** (the NFT falls back to showing the raw
  commitment).
- **Altstack numbers must be minimal.** The bytecode normalises with `OP_BIN2NUM`, so callers
  should not pre-pad values; `vmNumberToBigInt` rejects non-minimal encodings.
- **`OP_CAT` requires BCH 2025+ rules.** The app evaluates with `createVirtualMachineBch2026`
  (`src/core/bcmr/parsable-nft-helpers.ts`).
- **Tiers `1`–`255`** are supported; keys above `127` use two VM-number bytes (`c800`).

## Contracts

The on-chain side is three CashScript contracts under `contracts/`. They target
`pragma cashscript ^0.14.0` and are compiled with `cashc@0.14.0` (a devDependency) via:

```bash
yarn compile:contracts
```

which regenerates `contracts/*.json` in place.

| Contract | Holds | Purpose |
| --- | --- | --- |
| `CashpassTicketMinter` | One minting NFT per tier (`tier ‖ remaining`) | Mints ticket batches, decrementing the tier counter; the fungible supply lives in the authhead. |
| `CashpassTicketSeller` | Unsold ticket UTXOs | Sells one ticket per purchase, paying the cashier; burns leftovers on reclaim. |
| `CashpassCashier` | Sale proceeds | Releases the proceeds to the issuer once the event has ended. |

`createCashpassContracts()` derives all three from the ticket category, the authkey category, the
authguard locking bytecode, the owner key and the event end time. The seller takes the cashier
locking bytecode; the minter takes the authguard locking bytecode.

### Minting

`CashpassTicketMinter.mint(authguardInputIndex, newTierCommitment, ticketPrice, ticketRecipient)`:

- Input 0 is the AuthGuard authhead (`unlockWithNft(true)`), input 1 the AuthKey NFT (pinned by
  the AuthGuard), the active input is the tier minter, and any remaining inputs are funders.
- Output 0 keeps the authhead guarded with the **same commitment** and the supply reduced by the
  minted amount; output 1 returns the tier minter with `newTierCommitment`; output 2 returns the
  AuthKey NFT; outputs 3..n are the tickets; the last output may be tokenless BCH change.
- Every ticket must use the ticket category, carry `tokenAmount == ticketPrice`, a commitment of
  at least 8 bytes and the **same tier byte** as the minter. The contract loops over the outputs
  and requires `newRemaining == oldRemaining - mintedCount`, so per-tier capacity is enforced
  on-chain. The tier minter holds no fungible supply itself.

### Selling and proceeds

`CashpassTicketSeller.buy(recipientPkh)` sends the ticket's fungible amount in satoshis to the
cashier (output 0) and the ticket, unchanged, to the buyer's P2PKH (output 1). The price therefore
travels with the ticket, which lets tiers be priced independently. Any further outputs are the
buyer's change.

`CashpassCashier.withdraw(ownerSig, ownerPubKey)` is issuer-only and time-locked to `eventEndTime`;
many cashier UTXOs can be swept into a single owner output.

### Reclaim (burn in place)

`CashpassTicketSeller.reclaim(ownerSig, ownerPubKey)` is issuer-only. It burns the ticket **in
place**: the NFT and its fungible amount are simply never recreated in an output, so the supply is
destroyed, and the seller's satoshis are swept to the issuer in a single plain-BCH output. There
is no separate teardown step and no token output to sweep afterwards.

## Files

| File | Purpose |
| --- | --- |
| `template.ts` | Commitment layout, bytecode, enums, fields, tiers, registry template, contract version + gate. |
| `parser.ts` | `parseEventTicket()` — commitment → `EventTicket` (or a typed error). |
| `commitment.ts` | Ticket/tier-minter commitment codecs, zone helpers. |
| `venue-map.ts` | `VenueSeat`/`VenueMap`, location text, seat modes, validation. |
| `identity.ts` | Event-time and venue-schematics identity extensions. |
| `contracts.ts` | CashScript contract factories (`createCashpassContracts`). |
| `index.ts` | Barrel export. |
| `contracts/CashpassTicketMinter.cash` | Per-tier minting and counter. |
| `contracts/CashpassTicketSeller.cash` | Ticket sales and burn-in-place reclaim. |
| `contracts/CashpassCashier.cash` | Time-locked withdrawal of sale proceeds. |
| `contracts/*.json` | Compiled artifacts (regenerate with `yarn compile:contracts`). |
| `src/core/bcmr/parsable-nft-helpers-spec.ts` | Vitest coverage of the parsing contract. |
