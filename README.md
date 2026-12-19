<div align="center">

<img src="apps/web/public/og/hisseki-en.jpg" alt="Hisseki — The stroke can be imitated. The trail can't." width="100%" />

# Hisseki 筆跡

**Proof of human creative process, on Stellar.**

[**hisseki.ink**](https://hisseki.ink) · [Verified demo work](https://hisseki.ink/w/CCZNS5FTVJLBWZ5VNKQGWKCDKRCECR5JWWKXPHNWTBUGZ5DFA3KC3ESK/calle-calleroza) · [How it works](https://hisseki.ink/how-it-works) · [For developers](https://hisseki.ink/developers) · [Español](https://hisseki.ink/es)

![Stellar testnet](https://img.shields.io/badge/Stellar-testnet-141413?style=flat-square&logo=stellar&logoColor=white)
![Soroban](https://img.shields.io/badge/Soroban-Rust-c83e2b?style=flat-square)
![Passkeys](https://img.shields.io/badge/wallet-passkeys-1f6e58?style=flat-square)
![Next.js 16](https://img.shields.io/badge/Next.js-16-141413?style=flat-square&logo=nextdotjs&logoColor=white)
![SDK](https://img.shields.io/badge/@hisseki%2Fsdk-Apache--2.0-5e5d58?style=flat-square)
[![Kuyfi: 0 confirmed findings](https://img.shields.io/badge/Kuyfi-0%20confirmed%20findings-1f6e58?style=flat-square)](audits/kuyfi)

</div>

---

Hisseki lets an artist record the process behind a work **while they make it**. They write short, ledger-issued codes on the canvas, and Hisseki anchors the fingerprints of their captures on Stellar. When the work is done they seal it and share a public page anyone can check from a phone, without an account.

The same protocol ships as an open TypeScript SDK, so any creative app can issue challenges, record milestones and verify works.

> [!NOTE]
> No seed phrase, no extension, no fees for the artist. A passkey (Face ID, fingerprint, device PIN) signs every step, and the network fee is sponsored.

## The problem

An AI model makes a finished-looking illustration in seconds. A human takes days. Once both are JPEGs nobody can tell them apart, so clients, contests and galleries start treating every artist as a suspect, and artists have no way to show the work behind a piece.

What a human has and a generator does not is a **process spread over time**: sketch, color, details, often days apart. Hisseki turns that process into a public, tamper-evident record, without changing how the artist draws.

## How the proof works

```
 challenge  ──▶  canvas  ──▶  hash  ──▶  seal
  HK-7F2A        on a layer    SHA-256     final export
  from a ledger  or a corner   on-chain    + timelapse
```

| | Step | What happens |
| :-: | --- | --- |
| **1** | **Challenge** | The artist asks for a code. The contract derives `HK-XXXX` from a fresh 16-byte salt and the ledger the transaction lands in, so nobody could know it before that moment. A code lives 30 minutes and works once. |
| **2** | **Canvas** | The artist writes the code on a layer or a corner of the canvas and exports a capture. |
| **3** | **Hash** | The browser computes the capture's SHA-256 and the contract records it as a milestone. The ledger's close time becomes the milestone's time. Milestones are append-only: nobody, Hisseki included, can edit or delete them. |
| **4** | **Seal** | With one last challenge the artist seals the final export's hash and, optionally, the timelapse's. The public page `/w/<artist>/<slug>` shows every milestone with its ledger, code and files, and re-checks each image against its on-chain fingerprint. |

The artist decides how many milestones a work has and when to add them: an unsealed work stays as a draft in the studio, and the next milestone can come hours or days later. One milestone plus the seal is the minimum.

<table>
<tr>
<th width="50%">✅ What it proves</th>
<th width="50%">⚠️ What it does not prove</th>
</tr>
<tr valign="top">
<td>

- each capture existed when its ledger closed;
- a capture that shows a code was made after that code was issued;
- the stages happened in this order and this far apart;
- the same account recorded all of them;
- the published files match the sealed fingerprints byte for byte.

</td>
<td>

- that a human made every stroke: someone could stage codes on AI images over several days. Hisseki makes faking **slow**, not impossible;
- who the artist is;
- that the work is original.

The app says this openly on [`/how-it-works`](https://hisseki.ink/how-it-works).

</td>
</tr>
</table>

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

| Piece | Where | What it does |
| --- | --- | --- |
| **Soroban contract** | [`contracts/hisseki`](contracts/hisseki) | Works, challenges, milestones and seals, plus a public `verify`. Rust, soroban-sdk 30. |
| **SDK** | [`packages/hisseki-sdk`](packages/hisseki-sdk) | `openWork`, `issueChallenge`, `recordMilestone`, `sealWork`, `verify`. Relayer adapters, an offline mock that enforces the contract's rules, and `deriveChallengeCode`. |
| **Web app** | [`apps/web`](apps/web) | Next.js 16 with Cache Components: the bilingual landing, the artist studio (sign-up, drafts, milestones, seal, share), the public verification page with QR and Open Graph image, and `/developers`. |
| **Off-chain store** | Supabase | Titles, captures, exports, timelapses and timelapse markers. The chain is the authority: `POST /api/evidence` re-hashes each upload and stores it only if the digest matches the one anchored on-chain. |
| **Brand** | [`design/hisseki-fude`](design/hisseki-fude) | Hisseki Fude, the brush typeface, rebuilt from the Figma design system, with the script that generates it. |

## Built on Stellar

| Tool | How Hisseki uses it |
| --- | --- |
| **Soroban** smart contracts | The protocol contract: ledger-derived challenge codes, append-only milestones, seals and a public `verify` read. |
| **Passkey Kit / Smart Wallets** | [`passkey-kit`](https://github.com/stellar/passkey-kit) 0.20.1 deploys a smart-wallet contract per artist; their passkey authorizes every write. See [`apps/web/src/lib/wallet`](apps/web/src/lib/wallet/README.md). |
| **OpenZeppelin Channels** | `POST /api/relay` submits the artist-signed call through Channels, which pays the fee. The API key never leaves the server. |
| **Stellar RPC** | Simulation, inclusion polling, and the walletless `verify` read used by the public page and the SDK. |

<details>
<summary><b>Testnet contract</b></summary>

| | |
| --- | --- |
| Contract ID | `CD5HRTAU74RL4LOAM7IFC5V3ULPZRQDV7WG73PQWEHDE7KP6CU34DGQW` |
| Explorer | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD5HRTAU74RL4LOAM7IFC5V3ULPZRQDV7WG73PQWEHDE7KP6CU34DGQW) |
| WASM hash | `76dc6fb0d108a1c168348086de5e9076dfc92ee69be41d2c327511dca8a3d382` |
| Challenge TTL | 1800 s |

Deployed on 2026-12-15 with the all-zero hash check. Works recorded before that date live in the previous deployment, [`CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA`](https://stellar.expert/explorer/testnet/contract/CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA), which the site no longer reads. Details in [`contracts/hisseki`](contracts/hisseki/README.md#testnet-deployment).

</details>

## Security: scanned with Kuyfi

```text
      /\_/\               __ __  __  __  __  __  ____  ____               /\_/\
     ( o.o )             / // / / / / /  \ \/ / / __/ /  _/              ( o.o )
      > ^ <             / ,<   / /_/ /    \  / / _/  _/ /                 > ^ <
     /     \           /_/|_|  \____/     /_/ /_/   /___/                /     \
    (|     |)                                                           (|     |)
     \_____/                  [ CORE SECURITY MODULE ]                   \_____/
```

The deployed testnet contract was scanned with [**Kuyfi**](https://github.com/alex0tico/kuyfi), a black-box security terminal for Soroban. Kuyfi reads the contract's WASM from the chain, rebuilds its attack surface and fuzzes every function with type-aware vectors, without seeing the source.

| Pass | Target | Calls | On-chain | Result |
| --- | --- | :-: | :-: | --- |
| Surface scan, 2026-12-13 | first deployment, simulate-only | 51 vectors | 0 | **0** findings |
| Deep campaigns, 2026-12-15 | [audit instance](https://stellar.expert/explorer/testnet/contract/CACCEZBNZD5Y53427OCTLK345X23IWKEES3FNORPXI6TZ47TM3GIXTIG) of the same WASM | 79 vectors | 16 transactions | **0** confirmed, 1 hypothesis reviewed and dismissed |
| Authorization matrix, 2026-12-15 | audit instance and first deployment | 38 cases | 5 transactions | **0** unexpected acceptances |
| Redeploy check, 2026-12-15 | current deployment (simulate-only) and an audit instance of its WASM | 70 vectors, 7 cases | 1 transaction | **0** findings, **0** unexpected acceptances |

The deep run gave Kuyfi real works and challenges, sent real transactions and signed, corrupted and withheld authorization entries: nobody but the artist could record or seal, and nobody but the admin could change the configuration. It ran against a second instance of the same bytecode (WASM hash `13e2936d…dbecb4`), so the contract artists use got no test data. One thing it surfaced is fixed: the contract now rejects all-zero hashes. The build with that check is the one the site reads today, [deployed and scanned again](audits/kuyfi/redeploy-2026-12-15/README.md) the same day.

Reports (PDF and JSON), configurations, transaction links and the limits of each run are in [`audits/kuyfi`](audits/kuyfi). In Kuyfi's own words, it is automated black-box testing, not a formal audit or a certification: zero findings does not prove the absence of vulnerabilities.

The source was also run through [Scout](https://github.com/CoinFabrik/scout-audit), CoinFabrik's static analyzer, on 2026-12-19. It flagged 27 items and none is an exploitable defect; three are improvements that are still open (two admin functions emit no event, soroban-sdk 30.1.0 is out, some `unwrap` calls could return typed errors). The report and the reading of each item are in [`audits/scout`](audits/scout).

## Run it

You need **Node 20.9+** and npm. Everything runs against Stellar **testnet**.

```sh
git clone https://github.com/Micoh18/Hisseki.git
cd Hisseki
npm ci
npm test            # SDK test suite
npm run dev         # builds the SDK, then starts the app on http://localhost:3000
```

With no configuration the app reads the testnet contract directly: the landing page, `/how-it-works`, `/developers` and every public work page (`/w/<artist>/<slug>`) work with on-chain data only.

<details>
<summary><b>Run the artist studio</b> (sign-up, milestones, seal)</summary>

Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in:

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | A Supabase project with the migrations in [`supabase/migrations`](supabase/migrations) applied in order (`supabase link`, then `supabase db push`, or paste each file into the SQL editor). The service role key is secret and server-only. |
| `CHANNELS_API_KEY` | A free testnet key from [channels.openzeppelin.com/testnet/gen](https://channels.openzeppelin.com/testnet/gen). Secret and server-only. |
| `NEXT_PUBLIC_SITE_URL` | The public origin used in share links, QR codes and Open Graph. `http://localhost:3000` locally. |
| `NEXT_PUBLIC_DEMO_WORK` | Optional. `G…/slug` or `C…/slug` of a sealed work to feature on the landing. |

Passkeys only work in a secure context (`localhost` or HTTPS) and need a platform authenticator: Face ID, Touch ID, Windows Hello or Android.

</details>

<details>
<summary><b>Contract</b></summary>

```sh
cd contracts/hisseki
cargo test          # Rust 1.91+; see contracts/hisseki/README.md
```

</details>

<details>
<summary><b>Deploy</b></summary>

`apps/web/vercel.json` holds the Vercel settings. Set the Vercel project's root directory to `apps/web`; the build installs from the monorepo root and builds the SDK before the app. Set the variables above in the project; only the `NEXT_PUBLIC_*` ones are public.

The landing's ambient videos live in `apps/web/public/landing/`, which git ignores: they ship with a `vercel deploy` from a machine that has them.

</details>

## Honest limits

- **Testnet only.** The contract, wallets and fees all live on Stellar testnet.
- **It proves time and order, not authorship.** See "What it does not prove" above.
- **The SDK is not on npm yet.** Build it from `packages/hisseki-sdk`.
- **Sponsored fees depend on OpenZeppelin Channels testnet**, which sometimes answers late. The studio stops waiting after 30 s and checks the chain before allowing a retry, so a late answer never records anything twice.
- **The relay is rate limited** per IP on each server instance: 30 new accounts per hour and 300 signed calls per 10 minutes by default (`RELAY_ACCOUNTS_PER_HOUR`, `RELAY_CALLS_PER_10_MIN`). The counters live in memory, so they are not shared between instances.
- **Upload size:** captures and exports up to 25 MB. The app accepts timelapses up to 200 MB, but the hosted Supabase project currently rejects uploads over 50 MB.
- **Moderation is not built yet.** There is no report flow and no admin review.

## Roadmap

- [ ] A report and moderation flow for sealed works.
- [ ] Publish `@hisseki/sdk` to npm, plus a drop-in verify widget for galleries and contests.
- [ ] Plugins that issue challenges and capture milestones from inside drawing apps.
- [ ] Deploy the contract to mainnet.

## License

[Apache-2.0](LICENSE).

---

<div align="center">
<sub>Made in Chile for artists everywhere · Build Your Bridge 2026: Stellar Chile, Stellar Türkiye and Rise In</sub>
</div>
