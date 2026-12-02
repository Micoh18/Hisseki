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
| `open_work(artist, work_id, medium)` | `artist` | Opens an `InProcess` work. `work_id` is 1..=64 bytes and unique. |
| `issue_challenge(work_id, caller)` | artist **or** admin | Mints one `HK-XXXX` challenge. Single-use, expires after the TTL. |
| `record_milestone(work_id, challenge_id, evidence_hashes, label)` | artist | Consumes the challenge and appends an immutable milestone (max 64). |
| `seal_work(work_id, final_export_hash, timelapse_hash)` | artist | Seals the work. Requires at least one milestone. |
| `verify(work_id)` | none | Returns the work, every milestone, the seal if present, span, and count. |
| `set_challenge_ttl(new_ttl_secs)` | admin | Updates the TTL. Bounded to 60..=7200 seconds. |

`Address` is account-agnostic. Classic `G...` accounts and contract accounts (`C...`, including passkey smart accounts via secp256r1) both satisfy `require_auth()`.

## Challenge codes

Codes are `HK-` plus four characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no `0`, `O`, `1`, or `I`).

The contract hashes a canonical preimage with `env.crypto().sha256` — never `env.prng()`:

```
u32be(len) || "HISSEKI/CHALLENGE/v1"
u32be(len) || work_id utf-8
u32be(ledger_sequence)
u64be(ledger_timestamp)
u64be(nonce)
u32be(len) || contract address strkey
```

Character `i` is `ALPHABET[digest[i] & 31]`. The same function is implemented in `@hisseki/sdk` as `deriveChallengeCode`. A fixed vector:

- work `work-1`, ledger `100`, timestamp `1700000000`, nonce `1`
- contract `CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR`
- code `HK-UA7K`

The code is fixed when the transaction is included, because it depends on that ledger's sequence and timestamp. Read it back from the transaction result or from `verify` before drawing it into the canvas.

Validity is `env.ledger().timestamp() < expires_at`, with `expires_at = issued_at + ttl`. The temporary storage entry is extended to at least that window in ledgers. Network minimum TTL can keep the entry longer; expiry is enforced by the timestamp, not by deletion. Consumed challenges are removed so they cannot be replayed. The code, issued ledger, and issued timestamp are copied into the persistent milestone and stay there after seal.

## Storage

| Namespace | Key | Contents |
| --- | --- | --- |
| instance | `Admin`, `ChallengeTtlSecs`, `WorkCounter`, `ChallengeNonce` | Config and counters. TTL extended on every write. |
| persistent | `Work(work_id)`, `Milestone(work_id, index)` | Permanent audit trail. TTL extended on every write. |
| temporary | `ActiveChallenge(work_id, challenge_id)` | Live challenge only. Removed when recorded. |

## Errors

`WorkAlreadyExists`, `WorkNotFound`, `WorkAlreadySealed`, `Unauthorized`, `ChallengeNotFound`, `ChallengeExpired`, `InvalidInput`, `NoMilestones`.

`verify` returns `SealState::Unsealed` or `SealState::Sealed(SealRecord)`. Soroban cannot encode `Option<SealRecord>` (a custom struct), so the enum is the on-chain option. The SDK exposes this as `seal?: SealRecord`.

## Events

`WorkOpened`, `ChallengeIssued`, `MilestoneRecorded`, and `WorkSealed`. `work_id` is the topic.
