# Hisseki Soroban contract

On-chain proof of human creative process. An artist opens a work, receives ledger-anchored `HK-XXXX` challenges, records SHA-256 evidence for each milestone, and seals the work. Anyone can call `verify` with no account and no signature.

Records are `InProcess` or `Sealed`. Nothing is deleted. Milestones are append-only. Moderation flags stay off-chain.

## Toolchain

Verified in this repository with:

| Tool | Version |
| --- | --- |
| rustc | 1.100.1 (stable) |
| soroban-sdk | 30.0.0 |
| stellar-cli | 30.0.1 |
| Wasm target | `wasm32v1-none` |

Rust 1.84 or newer is required for `wasm32v1-none`. `soroban-sdk` 30 needs Rust 1.91 or newer, and the CLI major version must be at least 30.

```sh
rustup target add wasm32v1-none
curl -fsSL https://github.com/stellar/stellar-cli/raw/main/install.sh | sh
```

## Build and test

```sh
cd contracts/hisseki
cargo test
stellar contract build
```

`stellar contract build` writes `target/wasm32v1-none/release/hisseki.wasm`. Do not invoke `cargo build --target` directly; the CLI applies the Rust flags the Soroban runtime expects.

## Deploy to testnet

Fund a deployer account (Friendbot on testnet), then:

```sh
export STELLAR_ACCOUNT=my-identity   # or a secret key
export ADMIN=G...                    # protocol admin; may be the deployer
export CHALLENGE_TTL_SECS=1800       # optional, 60..=7200, default 1800
export MIN_MILESTONE_INTERVAL_SECS=0 # optional, 0..=604800, default 0
./scripts/deploy-testnet.sh
```

The script runs `stellar contract build` and `stellar contract deploy --network testnet`, passing `__constructor` arguments after `--`: `--admin`, `--challenge_ttl_secs`, and `--min_milestone_interval_secs`.

## Testnet deployment

Two deployments exist on Stellar Testnet. The site reads the current one. The current build, with the all-zero hash check (it came out of the [Kuyfi deep run](../../audits/kuyfi/deep-2026-12-15/README.md)), was deployed on 2026-12-15 and [scanned again](../../audits/kuyfi/redeploy-2026-12-15/README.md):

| Field | Value |
| --- | --- |
| Contract ID | `CD5HRTAU74RL4LOAM7IFC5V3ULPZRQDV7WG73PQWEHDE7KP6CU34DGQW` |
| Admin | `GBUJEX7PEDSLR6ZM6BPA2IF4FFDY2W2OYPVA3IHQXVE4OUZO3XIDKGJZ` |
| WASM hash | `76dc6fb0d108a1c168348086de5e9076dfc92ee69be41d2c327511dca8a3d382` |
| WASM size | 21581 bytes |
| Deploy transaction | [`f98be851717545201209dec6f8d337bce3c3d79b1edb1c57beed5f245e17cfe3`](https://stellar.expert/explorer/testnet/tx/f98be851717545201209dec6f8d337bce3c3d79b1edb1c57beed5f245e17cfe3) |
| WASM upload transaction | [`825bd58c079cbdd3c6df8ba41f83dd9b4b0948fe4f3f19b42ba88f3f9c5753ce`](https://stellar.expert/explorer/testnet/tx/825bd58c079cbdd3c6df8ba41f83dd9b4b0948fe4f3f19b42ba88f3f9c5753ce) |
| Stellar Expert | https://stellar.expert/explorer/testnet/contract/CD5HRTAU74RL4LOAM7IFC5V3ULPZRQDV7WG73PQWEHDE7KP6CU34DGQW |

Same constructor arguments as below. `get_config` returned this admin, a 1800-second challenge TTL, and a milestone interval of 0.

### Previous deployment

The site read this id until 2026-12-15. Works recorded before then stay here, readable with `verify`; a contract cannot move them to a new id. It runs the build without the all-zero hash check.

Verified live on Stellar Testnet. `get_config` returned this admin, a 1800-second challenge TTL, and a milestone interval of 0.

| Field | Value |
| --- | --- |
| Contract ID | `CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA` |
| Admin | `GBUJEX7PEDSLR6ZM6BPA2IF4FFDY2W2OYPVA3IHQXVE4OUZO3XIDKGJZ` |
| WASM hash | `13e2936d1426eed61cc67de457efa6b41b92ab54c30e5ae079091c7b65dbecb4` |
| WASM size | 21288 bytes (optimized) |
| Deploy transaction | [`d6b755b83160e4d9ddd19bb06ce8bbe8df7ee099ce4a19eb0cd67215589ad85d`](https://stellar.expert/explorer/testnet/tx/d6b755b83160e4d9ddd19bb06ce8bbe8df7ee099ce4a19eb0cd67215589ad85d) |
| WASM upload transaction | [`5a1e1ec5eb80a0d34b2109caff2112fc360fc1c2d94f9dbacc429477dcb12512`](https://stellar.expert/explorer/testnet/tx/5a1e1ec5eb80a0d34b2109caff2112fc360fc1c2d94f9dbacc429477dcb12512) |
| Stellar Expert | https://stellar.expert/explorer/testnet/contract/CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA |

Constructor arguments: `--admin GBUJEX7PEDSLR6ZM6BPA2IF4FFDY2W2OYPVA3IHQXVE4OUZO3XIDKGJZ --challenge_ttl_secs 1800 --min_milestone_interval_secs 0`.

## Entry points

| Function | Auth | Purpose |
| --- | --- | --- |
| `__constructor(admin, challenge_ttl_secs, min_milestone_interval_secs)` | deploy only | Sets admin, challenge TTL, milestone interval, and counters. Cannot be called again. Interval must be `0..=604800`. `0` disables the gap. |
| `open_work(artist, work_id, medium)` | `artist` | Opens an `InProcess` work. `work_id` is a local slug (1..=64 bytes, no `/`). The stored id is `artist/slug`. Empty `medium` is rejected. |
| `issue_challenge(work_id, caller)` | artist **or** admin | Mints one `HK-XXXX` challenge for the canonical id. Replaces any live challenge. Single-use, expires after the TTL. Still allowed after 64 milestones, so a full work can obtain the closing challenge. |
| `record_milestone(work_id, challenge_id, evidence_hashes, label)` | artist | Consumes the active challenge and appends an immutable milestone (max 64). Takes 1 to 8 evidence hashes; an all-zero hash returns `InvalidInput`. A 65th record returns `InvalidInput` and does not consume the challenge. When a previous milestone exists and the interval is non-zero, the ledger timestamp must be at least `previous.timestamp + min_milestone_interval_secs`. Otherwise `MilestoneTooSoon`. The challenge is not consumed on that error. |
| `seal_work(work_id, challenge_id, final_export_hash, timelapse_hash)` | artist | Seals the work with the live challenge. Requires at least one milestone. An all-zero `final_export_hash` or `timelapse_hash` returns `InvalidInput` and leaves the challenge live. Consumes that challenge and stores its id, code, salt, issued ledger, and issued timestamp on the persistent work and on `SealRecord`. Extends TTL on the work and every milestone. |
| `verify(work_id)` | none | Returns the work, every milestone, the seal if present (including the closing challenge), span, and count. `work_id` is the canonical `artist/slug`. |
| `get_config()` | none | Returns `Config { admin, challenge_ttl_secs, min_milestone_interval_secs }`. |
| `extend_work_ttl(work_id)` | none | Refreshes persistent TTL for the work, its milestones, and the instance. |
| `set_challenge_ttl(new_ttl_secs)` | admin | Updates the TTL. Bounded to 60..=7200 seconds. Extends instance TTL. |
| `set_min_milestone_interval(new_interval_secs)` | admin | Updates the milestone gap. Bounded to 0..=604800 seconds. Extends instance TTL. |

`Address` is account-agnostic. Classic `G...` accounts and contract accounts (`C...`, including passkey smart accounts via secp256r1) both satisfy `require_auth()`.

## Challenge codes

Codes are `HK-` plus four characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no `0`, `O`, `1`, or `I`).

The code is `SHA-256` of a canonical preimage. A 16-byte salt from `env.prng().gen()` is mixed in and stored on the challenge and the milestone, so the code cannot be precomputed before inclusion and can still be recomputed by anyone who can see the salt. The PRNG is not used for anything else.

```
u32be(len) || "HISSEKI/CHALLENGE/v2"
u32be(len) || canonical work_id utf-8
u32be(ledger_sequence)
u64be(ledger_timestamp)
u64be(nonce)
u32be(16) || salt
u32be(len) || contract address strkey
```

Character `i` is `ALPHABET[digest[i] & 31]`. The same function is implemented in `@hisseki/sdk` as `deriveChallengeCode`. A fixed vector:

- work `work-1`, ledger `100`, timestamp `1700000000`, nonce `1`
- salt `0102030405060708090a0b0c0d0e0f10`
- contract `CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR`
- code `HK-ULUF`

A work has at most one live challenge. Issuing another drops the previous temporary entry, so an artist can ask for a fresh code without waiting out the TTL and cannot grind several codes at once.

Validity for a milestone is `env.ledger().timestamp() < expires_at`, with `expires_at = issued_at + ttl`. `seal_work` accepts the closing challenge while `env.ledger().timestamp() <= expires_at`. The temporary storage entry is extended to at least that window in ledgers. Network minimum TTL can keep the entry longer; expiry is enforced by the timestamp, not by deletion. Consumed challenges are removed so they cannot be replayed. The code, salt, issued ledger, and issued timestamp are copied into the persistent milestone, and again onto `SealRecord` when that challenge closes the work.

`record_milestone` also enforces `min_milestone_interval_secs` from instance storage. The first milestone is exempt. Later milestones require `ledger.timestamp >= previous.timestamp + interval` when the interval is greater than zero. `set_min_milestone_interval` is admin-only and capped at 604800 seconds (7 days). `get_config` exposes the current admin, challenge TTL, and interval to verifiers and the SDK.

## Storage

| Namespace | Key | Contents |
| --- | --- | --- |
| instance | `Admin`, `ChallengeTtlSecs`, `MinMilestoneIntervalSecs`, `WorkCounter`, `ChallengeNonce` | Config and counters. TTL extended on every write, including both admin setters. |
| persistent | `Work(artist/slug)`, `Milestone(artist/slug, index)` | Audit trail. The sealed work stores the closing challenge (`seal_challenge_id`, code, salt, issued ledger, issued time) so `verify` can rebuild `SealRecord`. TTL extended on write, again on seal, and by `extend_work_ttl`. |
| temporary | `ActiveChallenge(work_id, challenge_id)` | The single live challenge. Removed when replaced, recorded, or sealed. An expired seal attempt leaves it in place. |

## Errors

`WorkAlreadyExists`, `WorkNotFound`, `WorkAlreadySealed`, `Unauthorized`, `ChallengeNotFound`, `ChallengeExpired`, `InvalidInput`, `NoMilestones`, `MilestoneTooSoon`.

`verify` returns `SealState::Unsealed` or `SealState::Sealed(SealRecord)`. Soroban cannot encode `Option<SealRecord>` (a custom struct), so the enum is the on-chain option. The SDK exposes this as `seal?: SealRecord`.

## Events

`WorkOpened`, `ChallengeIssued`, `MilestoneRecorded`, and `WorkSealed`. `work_id` is the topic. `WorkSealed` also carries `challenge_id` and `challenge_code` from the closing challenge.
