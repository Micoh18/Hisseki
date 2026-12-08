# Hisseki 筆跡

**Proof of human creative process, on Stellar.**

Hisseki lets an artist record the process behind a work while they make it. While they work, they write short, ledger-issued codes on the canvas, and Hisseki anchors the fingerprints of their captures on Stellar. When the work is done they seal it and share a public page that anyone can check from a phone, without an account. The same protocol ships as an open TypeScript SDK, so any creative app can issue challenges, record milestones and verify works.

## The problem

An AI model makes a finished-looking illustration in seconds. A human takes days. Once both are JPEGs nobody can tell them apart, so clients, contests and galleries start treating every artist as a suspect, and artists have no way to show the days of work behind a piece.

What a human has and a generator does not is a **process spread over time**: sketch, color, details, often days apart. Hisseki turns that process into a public, tamper-evident record. The artist does not change how they draw, install a wallet or pay a fee.

## How the proof works

```
challenge  →  canvas  →  hash  →  seal
```

1. **Challenge.** The artist asks for a code. The contract derives `HK-XXXX` from a fresh 16-byte salt and the ledger the transaction lands in, so nobody could know it before that moment. A code lives 30 minutes and works once.
2. **Canvas.** The artist writes the code on a layer or a corner of the canvas and exports a capture.
3. **Hash.** The browser computes the capture's SHA-256 and the contract records it as a milestone, consuming the challenge. The ledger's close time becomes the milestone's time. Milestones are append-only: nobody, including Hisseki, can edit or delete them.
4. **Seal.** With one last challenge the artist seals the final export's hash and, optionally, the timelapse's. The public page `/w/<artist>/<slug>` shows every milestone with its ledger, its code and its files, and checks each published image against the fingerprint anchored on-chain.

**What it proves:**
- each capture existed when its ledger closed;
- a capture that shows a code was made after that code was issued;
- the stages happened in this order and this far apart;
- the same account recorded all of them;
- the published files match the sealed fingerprints byte for byte.

**What it does not prove:** that a human made every stroke. Someone could stage codes on AI images over several days: Hisseki makes faking slow, not impossible. It also does not prove who the artist is, or that the work is original. The app says this on `/how-it-works`.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    A["Studio and public page<br/>(Next.js 16)"] -->|passkey signs auth entries| W["Passkey smart wallet<br/>(passkey-kit)"]
    A --> SDK["@hisseki/sdk"]
  end
  SDK -->|simulate, verify: read-only| RPC[("Stellar RPC")]
  A -->|signed call| R["/api/relay"]
  R -->|fee paid by| CH["OpenZeppelin Channels"]
  CH --> C[["Hisseki Soroban contract"]]
  RPC --- C
  A -->|captures, timelapse, title| API["/api/* route handlers"]
  API --> S[("Supabase<br/>Postgres + Storage")]
  API -->|re-hash and compare| RPC
```

- **Soroban contract** ([`contracts/hisseki`](contracts/hisseki)): works, challenges, milestones and seals, plus a public `verify`. Rust, soroban-sdk 30.
- **SDK** ([`packages/hisseki-sdk`](packages/hisseki-sdk)): `openWork`, `issueChallenge`, `recordMilestone`, `sealWork` and `verify`. It also ships relayer adapters, an offline mock that enforces the contract's rules, and `deriveChallengeCode`.
- **Web app** ([`apps/web`](apps/web)): Next.js 16 with Cache Components. It includes the artist studio (sign-up, works, milestones, seal and share), the public verification page with a QR code and Open Graph image, and `/developers`.
- **Off-chain store** (Supabase): titles, captures, exports, timelapses and timelapse markers. The chain is the authority: `POST /api/evidence` downloads each uploaded file, hashes it, and stores it only if the digest equals the one anchored on-chain.

## Stellar tools used

| Tool | How Hisseki uses it |
| --- | --- |
| **Soroban** smart contracts | The Hisseki protocol contract: ledger-derived challenge codes, append-only milestones, seals and a public `verify` read. |
| **Passkey Kit / Smart Wallets** | Artists sign up with Face ID, a fingerprint or a device PIN. [`passkey-kit`](https://github.com/stellar/passkey-kit) 0.20.1 deploys a smart-wallet contract for each artist, and the artist's passkey authorizes every write. There is no seed phrase, no extension and no XLM to hold. See [`apps/web/src/lib/wallet`](apps/web/src/lib/wallet/README.md). |
| **OpenZeppelin Channels** (sponsored fees) | `POST /api/relay` submits the artist-signed call through Channels, which pays the network fee. The API key never leaves the server. |
| **Stellar RPC** | Simulation, inclusion polling, and the walletless `verify` read used by the public page and the SDK. |

### Testnet contract

| | |
| --- | --- |
| Contract ID | `CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA` |
| Explorer | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA) |
| WASM hash | `13e2936d1426eed61cc67de457efa6b41b92ab54c30e5ae079091c7b65dbecb4` |
| Challenge TTL | 1800 s |

## Run it

You need Node 20.9 or later and npm. Everything runs against Stellar **testnet**.

```sh
git clone https://github.com/Micoh18/Hisseki.git
cd Hisseki
npm ci
npm test            # SDK test suite
npm run dev         # builds the SDK, then starts the app on http://localhost:3000
```

With no configuration the app reads the testnet contract directly. The landing page, `/how-it-works`, `/developers` and every public work page (`/w/<artist>/<slug>`) work, showing on-chain data only.

To run the artist studio (sign-up, milestones, seal), copy `apps/web/.env.example` to `apps/web/.env.local` and fill in:

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | A Supabase project with the migrations in [`supabase/migrations`](supabase/migrations) applied in order (`supabase link`, then `supabase db push`, or paste each file into the SQL editor). The service role key is secret and server-only. |
| `CHANNELS_API_KEY` | A free testnet key from [channels.openzeppelin.com/testnet/gen](https://channels.openzeppelin.com/testnet/gen). Secret and server-only. |
| `NEXT_PUBLIC_SITE_URL` | The public origin used in share links, QR codes and Open Graph. `http://localhost:3000` when running locally. |

Passkeys only work in a secure context (`localhost` or HTTPS) and need a platform authenticator: Face ID, Touch ID, Windows Hello or Android.

### Contract

```sh
cd contracts/hisseki
cargo test          # Rust 1.91+; see contracts/hisseki/README.md
```

### Deploy

`apps/web/vercel.json` holds the Vercel settings. Set the Vercel project's root directory to `apps/web`; the build installs from the monorepo root and builds the SDK before the app. Set the variables above in the project. Only the `NEXT_PUBLIC_*` variables are public.

## Honest limits

- **Testnet only.** The contract, wallets and fees all live on Stellar testnet.
- **It proves time and order, not authorship.** See "What it does not prove" above.
- **The SDK is not on npm yet.** Build it from `packages/hisseki-sdk` in this repository.
- **Sponsored fees depend on OpenZeppelin Channels testnet**, which sometimes answers late. The studio stops waiting after 30 s and checks the chain before allowing a retry, so a late answer never records anything twice.
- **The relay is rate limited** per IP on each server instance: 30 new accounts per hour and 300 signed calls per 10 minutes by default (`RELAY_ACCOUNTS_PER_HOUR`, `RELAY_CALLS_PER_10_MIN`). The counters live in memory, so they are not shared between instances.
- **Upload size:** captures and exports can be up to 25 MB. The app accepts timelapses up to 200 MB, but the hosted Supabase project currently rejects any upload over 50 MB.
- **Moderation is not built yet.** There is no report flow and no admin review.

## Roadmap

- A report and moderation flow for sealed works.
- Publishing `@hisseki/sdk` to npm, plus a drop-in verify widget for galleries and contests.
- Plugins that issue challenges and capture milestones from inside drawing apps.
- Deploying the contract to mainnet.
