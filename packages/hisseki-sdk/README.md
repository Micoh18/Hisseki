# `@hisseki/sdk`

Standalone TypeScript SDK for **Hisseki (筆跡)** — proof of human creative process on Stellar. Third-party builders can open works, issue ledger-anchored challenges, record milestones, seal, and verify a timeline without depending on the Hisseki web app.

`verify` is a public, walletless read (`simulateTransaction` on Stellar RPC). State-changing calls go through a `RelayerAdapter`, so the artist does not pay the fee.

## Install

```sh
npm install @hisseki/sdk @stellar/stellar-sdk
```

This package already depends on `@stellar/stellar-sdk`.

## Quickstart — offline

`InMemoryMockTransport` enforces the same `HK-XXXX` alphabet, 16-byte salt, one live challenge per work, 60..=7200s TTL, single-use challenges, seal challenge, and milestone-interval rules as the contract. The mock requires `caller` on `issueChallenge` and `artist` on `recordMilestone` and `sealWork`. `minMilestoneIntervalSecs` defaults to `0` (no gap). Set it to mirror an on-chain deployment.

```ts
import { HissekiClient, InMemoryMockTransport, sha256Hex } from '@hisseki/sdk';

const artist = 'G...ARTIST';
const transport = new InMemoryMockTransport({ network: 'testnet' });
const hisseki = new HissekiClient({ transport });

const opened = await hisseki.openWork(artist, {
  workId: 'studio-sketch-01', // local slug; stored id is artist/slug
  medium: 'digital',
});
const workId = opened.work.workId;

const challenge = await hisseki.issueChallenge(workId, { caller: artist });
// challenge.challenge.code is HK-XXXX. challenge.challenge.salt lets anyone recompute it.

const evidence = [await sha256Hex(pngBytes)];
await hisseki.recordMilestone(workId, challenge.challenge.challengeId, evidence, 'underdrawing', {
  artist,
});

const closing = await hisseki.issueChallenge(workId, { caller: artist });
await hisseki.sealWork(
  workId,
  closing.challenge.challengeId,
  await sha256Hex(finalPng),
  await sha256Hex(timelapseMp4),
  { artist },
);

const timeline = await hisseki.verify(workId);
console.log(timeline.summary);
console.log(timeline.explorer.contractUrl);
```

`transport.advance(seconds, ledgers)` moves the simulated clock. The default TTL is 1800 seconds. The default milestone interval is 0. `transport.setMinMilestoneInterval(admin, seconds)` changes it (`0..=604800`). A second milestone before that gap throws `MilestoneTooSoon` and leaves the challenge unused.

## Quickstart — gasless on testnet

Artists authorize the call (classic account or passkey smart account). The relayer pays the fee.

```ts
import { HissekiClient, OpenZeppelinRelayerAdapter } from '@hisseki/sdk';

const hisseki = new HissekiClient({
  contractId: 'CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA',
  network: 'testnet',
  sourceAccount: 'G...SIMULATION_SOURCE',
  signerSecret: process.env.ARTIST_SECRET, // or supply auth from a passkey wallet
  relayer: new OpenZeppelinRelayerAdapter({
    apiKey: process.env.CHANNELS_API_KEY!,
    baseUrl: 'https://channels.openzeppelin.com/testnet', // mainnet: https://channels.openzeppelin.com
  }),
});

await hisseki.openWork(artistAddress, { workId: 'studio-sketch-01', medium: 'digital' });
```

### Passkey and other external signers

Pass `authSigner` instead of `signerSecret` to sign with a smart wallet (passkey) or any signer that lives outside the SDK. It receives every auth entry the simulation recorded plus `{ validUntilLedger, networkPassphrase }`, and must return the same entries in the same order, with its own signed. The SDK then simulates again in enforcing mode, so the footprint includes the reads the account's `__check_auth` makes, and submits the signed entries. Set it on the client or per call (`openWork(artist, { authSigner })`); a per-call signer wins over the client defaults.

```ts
const hisseki = new HissekiClient({
  contractId,
  network: 'testnet',
  authSigner: async (entries, { validUntilLedger }) =>
    Promise.all(entries.map((entry) => wallet.signIfMine(entry, validUntilLedger))),
  relayer,
});
```

`@hisseki/sdk/stellar` re-exports the exact `@stellar/stellar-sdk` build the SDK uses, so an app that hoists a different stellar-sdk version can still create XDR values that interoperate with it.

Self-hosted sponsors can use `FeeBumpRelayerAdapter`. The inner transaction must already be signed by its source account, or pass `innerSigner` (a source keypair or a callback that signs that account). The sponsor key only signs the fee-bump envelope. `DirectSubmissionAdapter` is for builders and CLI tests where the caller pays.

Challenge codes mix a fresh 16-byte salt with the inclusion ledger. `issueChallenge` returns only a challenge read from the included transaction. If the relayer or RPC submission fails, or the transaction is not confirmed, it throws that error and does not substitute the simulated return value. `deriveChallengeCode` reproduces `HK-XXXX` from the published salt and ledger. `seal.challengeCode`, `seal.challengeSalt`, `seal.challengeId`, `seal.challengeIssuedLedger`, and `seal.challengeIssuedAt` are the closing challenge consumed by `sealWork`.

## Quickstart — walletless verify

```ts
import { HissekiClient } from '@hisseki/sdk';

const hisseki = new HissekiClient({
  contractId: process.env.HISSEKI_CONTRACT_ID!,
  network: 'testnet',
  // Any existing account can source the simulation. It is not charged.
  sourceAccount: 'G...PUBLIC_READER',
});

const timeline = await hisseki.verify('G...ARTIST/studio-sketch-01');
// timeline.summary, timeline.intervals[].human, timeline.explorer.transactions
```

No relayer, no secret, no `require_auth`. The same call exists as `verify(workId)` after `configureHisseki(config)`.

## Testnet contract

The audited build is deployed on Stellar Testnet. `get_config` on this id returns the admin below, challenge TTL `1800`, and `minMilestoneIntervalSecs` `0`.

| Field | Value |
| --- | --- |
| Contract ID | `CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA` |
| Admin | `GBUJEX7PEDSLR6ZM6BPA2IF4FFDY2W2OYPVA3IHQXVE4OUZO3XIDKGJZ` |
| WASM hash | `13e2936d1426eed61cc67de457efa6b41b92ab54c30e5ae079091c7b65dbecb4` |
| WASM size | 21288 bytes (optimized) |
| Stellar Expert | https://stellar.expert/explorer/testnet/contract/CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA |

`sealWork(workId, challengeId, finalExportHash, timelapseHash?, options?)` consumes the live challenge for that work. Pass the `challengeId` from a fresh `issueChallenge` that has not already been used for a milestone.

## Public API

Class: `HissekiClient`

| Method | Role |
| --- | --- |
| `openWork(artist, options?)` | Artist opens a work. `options.workId` is a slug. The result's `work.workId` is `artist/slug`. |
| `issueChallenge(workId, options?)` | Artist or protocol admin mints `HK-XXXX`. `options.caller` is required. A new challenge replaces the live one. Still allowed after 64 milestones so the work can be sealed. Submission failure throws; a simulated code is never returned. |
| `recordMilestone(workId, challengeId, evidenceHashes, label, options?)` | Artist consumes the active challenge. The mock requires `options.artist`. Honors `minMilestoneIntervalSecs`. |
| `sealWork(workId, challengeId, finalExportHash, timelapseHash?, options?)` | Artist seals with the live challenge. At least one milestone. The mock requires `options.artist`. The seal carries that challenge's id, code, salt, issued ledger, and issued time. |
| `verify(workIdOrSealRef)` | Public timeline for the canonical work id. |
| `getConfig()` | Public read of admin, challenge TTL, and `minMilestoneIntervalSecs`. |

The same functions are exported at the package root and use the client from `configureHisseki`.

Also exported: `sha256Hex`, `isValidChallengeCode`, `deriveChallengeCode`, `formatWorkExplorerUrl`, `formatDuration`, the relayer classes, `InMemoryMockTransport`, and the record types (`WorkRecord`, `ChallengeRecord`, `MilestoneRecord`, `SealRecord`, `VerificationTimeline`, `HissekiNetwork`, …).

## Challenge code

`HK-` plus four characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no `0`, `O`, `1`, `I`). SHA-256 over the same length-prefixed preimage as `contracts/hisseki`, including the 16-byte salt. Fixed vector: work `work-1`, ledger `100`, time `1700000000`, nonce `1`, salt `0102030405060708090a0b0c0d0e0f10`, contract `CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR` → `HK-ULUF`.

`openWork` takes a slug. Every later call, including walletless `verify`, takes the canonical `artist/slug` returned on `work.workId`. Two artists can use the same slug; neither can occupy the other's id. Also exported: `canonicalWorkId`.

## Develop

```sh
cd packages/hisseki-sdk
npm install
npm test
npm run build
```

Node 20+ (WebCrypto `subtle.digest`). The build emits `dist/` with `.d.ts` declarations.
