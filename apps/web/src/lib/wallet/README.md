# Artist wallet (Contract A)

An artist signs up with a passkey (Face ID, fingerprint, Windows Hello, or a phone) and gets a Stellar smart-wallet account. Every Hisseki write is authorized by that passkey and paid by OpenZeppelin Channels through `POST /api/relay`. The artist never sees a seed phrase, never installs an extension and never holds XLM.

Built on [passkey-kit](https://github.com/stellar/passkey-kit) `0.20.1` (`stellar/passkey-kit`; the `kalepail/passkey-kit` repo the hackathon links is archived). Wallet code: the canonical smart-wallet WASM `97ce0478…764e`, uploaded to testnet and mainnet on 2026-09-01.

## API

```ts
import { createAccount, signIn, currentSession, signOut, artistClient, signProof, WalletError } from "@/lib/wallet";
```

Browser only (client components). Nothing here runs on the server.

| Function | Prompts | What it does |
| --- | --- | --- |
| `createAccount(alias)` | 1 (create passkey) | Registers a discoverable passkey, deploys the wallet through the relay, verifies the deployment, stores the session. |
| `signIn()` | 1 (choose passkey) | Finds the wallet for the chosen passkey (this browser's verified record, or the public Mercury indexer on a new device), verifies it on-chain, stores the session. |
| `currentSession()` | 0 | The stored `{ address, alias, credentialId }`, or `null`. |
| `signOut()` | 0 | Forgets the session on this device. The passkey and the wallet are untouched. |
| `artistClient(session)` | 1 per write | A `HissekiClient` for `openWork`, `issueChallenge`, `recordMilestone`, `sealWork` (as in the SDK README). Reads (`verify`, `getConfig`) need no prompt. |
| `signProof(session, challenge)` | 1 | Proof of control for the off-chain API (below). |

`WalletSession` is `{ address, alias, credentialId }`. `address` is the wallet contract (`C…`) and is the on-chain `artist`. `credentialId` is the base64url passkey id. Contract A lists only `address` and `alias`; `credentialId` was added so a session can sign without another discovery prompt.

### Errors

- `HissekiProtocolError` with `.code` (`WorkNotFound`, `ChallengeExpired`, …) when the contract rejects a call, whether in simulation or at submission.
- `WalletError` with `.code`:
  - `cancelled`: the person dismissed the native prompt. Nothing was created or stored.
  - `unsupported`: no WebAuthn here (old browser, or not HTTPS/localhost), an invalid alias, or no Hisseki account uses the chosen passkey.
  - `relayer`: the relay refused or Channels failed. The message says why.
  - `network`: the relay or RPC was unreachable, or the indexer has not caught up with a just-created account yet. Retry later.

## How a write works

1. `HissekiClient` simulates the call (recording mode) from a fixed, keyless simulation source.
2. The SDK calls the wallet's `authSigner` with the recorded auth entries. The entry for the session address is signed with the passkey (one WebAuthn prompt; the challenge is the Soroban signature payload). passkey-kit upgrades it to address-bound V2 credentials.
3. The SDK simulates again in **enforcing** mode with the signed entry, so the footprint includes the wallet's `__check_auth` reads, and fails early on a bad signature.
4. The browser posts `{ func, auth }` to `/api/relay`. The server checks it and submits it to Channels. A Channels account is the transaction source and fee payer.
5. The SDK polls RPC for the included result. `issueChallenge` returns only a challenge read from the included transaction.

## `POST /api/relay`

Request (JSON, ≤ 64 KB):

```json
{ "func": "<base64 xdr.HostFunction>", "auth": ["<base64 xdr.SorobanAuthorizationEntry>"] }
```

Success `200`:

```json
{ "hash": "<64 hex>", "status": "success" }
```

`status` is `pending` if Channels answered before inclusion.

Failure: `{ "error": { "code", "message" } }`.

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `invalid_request` | Not JSON, not base64 XDR, more than 2 auth entries |
| 403 | `not_allowed` | Not one of the two shapes below |
| 403 | `not_authorized` | The enforcing simulation failed in `require_auth`: unsigned, signed by another key, expired, or a nonce already used |
| 413 | `invalid_request` | Body over 64 KB |
| 422 | a `HissekiErrorCode` | The contract rejected the call (e.g. `ChallengeExpired`), in the simulation or on submission |
| 422 | `simulation_failed` | The call fails when simulated for any other reason (e.g. the wallet already exists) |
| 429 | `rate_limited` | Over the per-IP limit (`Retry-After` set) |
| 502 | `relayer_failed` | Channels rejected or failed the transaction |
| 503 | `relayer_unconfigured` | `CHANNELS_API_KEY` missing |
| 503 | `auth_check_unavailable` | The RPC did not answer the simulation; nothing was submitted |
| 504 | `relayer_timeout` | Channels did not answer within the 30 s budget; the call may have landed |

What the relay pays for (`relay-policy.ts`); everything else gets a 403, so the key is not a free generic relayer:

- **Hisseki call:** `invokeContract` on the configured Hisseki contract, function `open_work`, `issue_challenge`, `record_milestone` or `seal_work` (never admin functions). There must be 1–2 address-credential auth entries, each rooted at exactly that call, with no sub-invocations.
- **Wallet deployment:** `createContractV2` from passkey-kit's canonical deployer (`sha256("kalepail")` seed) with the configured wallet WASM hash. There must be exactly one auth entry, from that deployer, covering exactly this deployment.

**Who signed** (`relay-auth.ts`): the shape checks above do not prove the named account signed. So before Channels is asked, the server simulates `{ func, auth }` unchanged in enforcing mode, where the host verifies every signature as it will on submission (ed25519 for `G…`, the wallet's `__check_auth` for passkeys). Only a call that passes is submitted. A failure is believed only after it repeats (retries after 0.7 s and 1.5 s), because an RPC node that has not yet seen the artist's previous ledger fails a valid call. The time spent comes out of the 30 s budget, and every response carries it as `Server-Timing: auth;dur=<ms>`.

Rate limits are per IP and per server instance: by default 300 calls per 10 minutes (`RELAY_CALLS_PER_10_MIN`) and 30 account creations per hour (`RELAY_ACCOUNTS_PER_HOUR`; a deployment costs about 0.5 testnet XLM in fees). A venue Wi-Fi puts every visitor behind one IP, so keep them high for a live demo. The 429 message and `Retry-After` say how long to wait. They live in memory, so N instances allow up to N times that. Put the platform firewall or a shared store in front for real traffic.

## Proof of control (Contract B `proof`)

Agreed with agent 02. The server issues an unsigned `SorobanAuthorizationEntry` for `issue_challenge("<address>/hisseki-proof-<hex>", <address>)` (`GET /api/proof?address=`). The browser signs it:

```ts
const challenge = await (await fetch(`/api/proof?address=${session.address}`)).json();
const proof = await signProof(session, challenge); // base64 signed entry
await fetch("/api/works", { method: "POST", body: JSON.stringify({ artist, slug, proof }) });
```

`challenge` is `{ entry, validUntilLedger, networkPassphrase }`. The server verifies the proof with an enforcing simulation. A valid signature passes the wallet's `__check_auth` and then fails with `WorkNotFound`, because the work does not exist; a bad one fails inside `require_auth`. The returned entry has V2 credentials. A proof is reusable until `validUntilLedger` (~10 min), so one prompt covers a studio step. Verified on testnet: a signed proof gives `Error(Contract, #2)`, and the same signature with a changed nonce gives `Error(Auth, InvalidAction)`.

## Environment

| Variable | Where | Default |
| --- | --- | --- |
| `CHANNELS_API_KEY` | server only, secret | required for `/api/relay` |
| `CHANNELS_BASE_URL` | server only | `https://channels.openzeppelin.com/testnet` |
| `NEXT_PUBLIC_HISSEKI_NETWORK` | browser | `testnet` |
| `NEXT_PUBLIC_HISSEKI_CONTRACT_ID` | browser | the testnet contract |
| `NEXT_PUBLIC_HISSEKI_RPC_URL` | browser | the network's public RPC |
| `NEXT_PUBLIC_PASSKEY_WALLET_WASM_HASH` | browser + relay | canonical passkey-kit WASM |

The relay validates calls against the server's `HISSEKI_CONTRACT_ID` (`chainEnv()`). Keep it equal to `NEXT_PUBLIC_HISSEKI_CONTRACT_ID`, or every write will get a 403.

## Dependency note

passkey-kit 0.20.1 is built on `@stellar/stellar-sdk` 16; `@hisseki/sdk` uses 17, whose XDR API is different. `apps/web` pins `@stellar/stellar-sdk@16.4.1` so the kit and its generated bindings (`passkey-kit-sdk`, `sac-sdk`, which take stellar-sdk as a peer) share one copy, and `@hisseki/sdk` keeps its own 17.4.0. Values cross between them only as base64 XDR. In `apps/web`, import stellar-sdk 17 types from `@hisseki/sdk/stellar`, not `@stellar/stellar-sdk`.

## Known limits

- **Browser support:** WebAuthn with discoverable credentials (current Safari, Chrome, Edge, Firefox) over HTTPS or `localhost`. The passkey is bound to this site's domain (the WebAuthn rpId): a passkey made on `localhost` does not work on the deployed domain, and moving domains means new accounts.
- **Device sync:** passkeys synced by iCloud Keychain, Google Password Manager or a password manager work on the person's other devices. `signIn()` finds the wallet through the public Mercury indexer, which lags the ledger by a few seconds to a minute, and `signIn` waits for it. A passkey kept only on a hardware key or one unsynced device works only there, unless the person scans the cross-device QR code with their phone.
- **Alias:** only the creating browser remembers the alias (and every browser where the person signed in after). On a new device `signIn()` returns `alias: ""` until the app restores it from its own records (e.g. `artists` via the off-chain API).
- **Lost passkey:** the wallet has one signer, that passkey. Losing it (device gone, nothing synced) means losing control of the account: its works stay published and verifiable forever, but nobody can add milestones or seal them. Recovery would need a second signer added beforehand (`kit.addSecp256r1` / `addEd25519` + `signAdmin`), which this module does not offer yet.
- **Abandoned sign-up:** if the relay fails after the passkey was created, the passkey stays in the person's keychain with no wallet behind it. Nothing is stored locally; trying again creates a new passkey.
- passkey-kit and its wallet contract are **unaudited** (see its README). The Hisseki wallet holds no funds.
