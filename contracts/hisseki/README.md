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
./scripts/deploy-testnet.sh
```

The script runs `stellar contract build` and `stellar contract deploy --network testnet`, passing `__constructor` arguments after `--`.

## Entry points

| Function | Auth | Purpose |
| --- | --- | --- |
| `__constructor(admin, challenge_ttl_secs)` | deploy only | Sets admin, TTL, counters. Cannot be called again. |
| `open_work(artist, work_id, medium)` | `artist` | Opens an `InProcess` work. `work_id` is a local slug (1..=64 bytes, no `/`). The stored id is `artist/slug`. Empty `medium` is rejected. |
| `issue_challenge(work_id, caller)` | artist **or** admin | Mints one `HK-XXXX` challenge for the canonical id. Replaces any live challenge. Single-use, expires after the TTL. |
| `record_milestone(work_id, challenge_id, evidence_hashes, label)` | artist | Consumes the active challenge and appends an immutable milestone (max 64). |
| `seal_work(work_id, final_export_hash, timelapse_hash)` | artist | Seals the work and extends TTL on the work and every milestone. Requires at least one milestone. |
| `verify(work_id)` | none | Returns the work, every milestone, the seal if present, span, and count. `work_id` is the canonical `artist/slug`. |
| `extend_work_ttl(work_id)` | none | Refreshes persistent TTL for the work, its milestones, and the instance. |
| `set_challenge_ttl(new_ttl_secs)` | admin | Updates the TTL. Bounded to 60..=7200 seconds. |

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

Validity is `env.ledger().timestamp() < expires_at`, with `expires_at = issued_at + ttl`. The temporary storage entry is extended to at least that window in ledgers. Network minimum TTL can keep the entry longer; expiry is enforced by the timestamp, not by deletion. Consumed challenges are removed so they cannot be replayed. The code, salt, issued ledger, and issued timestamp are copied into the persistent milestone and stay there after seal.

## Storage

| Namespace | Key | Contents |
| --- | --- | --- |
| instance | `Admin`, `ChallengeTtlSecs`, `WorkCounter`, `ChallengeNonce` | Config and counters. TTL extended on every write. |
| persistent | `Work(artist/slug)`, `Milestone(artist/slug, index)` | Audit trail. TTL extended on write, again on seal, and by `extend_work_ttl`. |
| temporary | `ActiveChallenge(work_id, challenge_id)` | The single live challenge. Removed when replaced, recorded, or sealed. |

## Errors

`WorkAlreadyExists`, `WorkNotFound`, `WorkAlreadySealed`, `Unauthorized`, `ChallengeNotFound`, `ChallengeExpired`, `InvalidInput`, `NoMilestones`.

`verify` returns `SealState::Unsealed` or `SealState::Sealed(SealRecord)`. Soroban cannot encode `Option<SealRecord>` (a custom struct), so the enum is the on-chain option. The SDK exposes this as `seal?: SealRecord`.

## Events

`WorkOpened`, `ChallengeIssued`, `MilestoneRecorded`, and `WorkSealed`. `work_id` is the topic.
