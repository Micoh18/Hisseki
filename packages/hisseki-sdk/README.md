# `@hisseki/sdk`

Standalone TypeScript SDK for **Hisseki (筆跡)** — proof of human creative process on Stellar. Third-party builders can open works, issue ledger-anchored challenges, record milestones, seal, and verify a timeline without depending on the Hisseki web app.

`verify` is a public, walletless read (`simulateTransaction` on Stellar RPC). State-changing calls go through a `RelayerAdapter`, so the artist does not pay the fee.

## Install

```sh
npm install @hisseki/sdk @stellar/stellar-sdk
```

This package already depends on `@stellar/stellar-sdk`.

## Quickstart — offline

`InMemoryMockTransport` enforces the same `HK-XXXX` alphabet, 60..=7200s TTL, single-use challenges, and seal rules as the contract.

```ts
import { HissekiClient, InMemoryMockTransport, sha256Hex } from '@hisseki/sdk';

const transport = new InMemoryMockTransport({ network: 'testnet' });
const hisseki = new HissekiClient({ transport });

const opened = await hisseki.openWork('G...ARTIST', {
  workId: 'studio-sketch-01',
  medium: 'digital',
});

const challenge = await hisseki.issueChallenge(opened.work.workId);
// challenge.challenge.code is HK-XXXX. Draw it into a canvas layer.

const evidence = [await sha256Hex(pngBytes)];
await hisseki.recordMilestone(opened.work.workId, challenge.challenge.challengeId, evidence, 'underdrawing');

await hisseki.sealWork(opened.work.workId, await sha256Hex(finalPng), await sha256Hex(timelapseMp4));

const timeline = await hisseki.verify(opened.work.workId);
console.log(timeline.summary);
console.log(timeline.explorer.contractUrl);
```

`transport.advance(seconds, ledgers)` moves the simulated clock. The default TTL is 1800 seconds.

## Quickstart — gasless on testnet

Artists authorize the call (classic account or passkey smart account). The relayer pays the fee.

```ts
import { HissekiClient, OpenZeppelinRelayerAdapter } from '@hisseki/sdk';

const hisseki = new HissekiClient({
  contractId: 'C...HISSEKI',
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

Self-hosted sponsors can use `FeeBumpRelayerAdapter` (fee-bump around a signed inner transaction) or `DirectSubmissionAdapter` (the caller pays; handy for CLI tests).

Challenge codes are derived from the **inclusion** ledger. When `confirmed` is false, the returned code is from simulation — read `verify` (or the transaction result) before drawing it. The preimage matches the contract; `deriveChallengeCode` reproduces `HK-XXXX` for a known ledger.

## Quickstart — walletless verify

```ts
import { HissekiClient } from '@hisseki/sdk';

const hisseki = new HissekiClient({
  contractId: process.env.HISSEKI_CONTRACT_ID!,
  network: 'testnet',
  // Any existing account can source the simulation. It is not charged.
  sourceAccount: 'G...PUBLIC_READER',
});

const timeline = await hisseki.verify('studio-sketch-01');
// timeline.summary, timeline.intervals[].human, timeline.explorer.transactions
```

No relayer, no secret, no `require_auth`. The same call exists as `verify(workId)` after `configureHisseki(config)`.

## Public API

Class: `HissekiClient`

| Method | Role |
| --- | --- |
| `openWork(artist, options?)` | Artist opens a work. |
| `issueChallenge(workId, options?)` | Artist or protocol admin mints `HK-XXXX`. |
| `recordMilestone(workId, challengeId, evidenceHashes, label, options?)` | Artist consumes the challenge. |
| `sealWork(workId, finalExportHash, timelapseHash?, options?)` | Artist seals. At least one milestone. |
| `verify(workIdOrSealRef)` | Public timeline. |

The same five functions are exported at the package root and use the client from `configureHisseki`.

Also exported: `sha256Hex`, `isValidChallengeCode`, `deriveChallengeCode`, `formatWorkExplorerUrl`, `formatDuration`, the relayer classes, `InMemoryMockTransport`, and the record types (`WorkRecord`, `ChallengeRecord`, `MilestoneRecord`, `SealRecord`, `VerificationTimeline`, `HissekiNetwork`, …).

## Challenge code

`HK-` plus four characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no `0`, `O`, `1`, `I`). SHA-256 over the same length-prefixed preimage as `contracts/hisseki`. Fixed vector: work `work-1`, ledger `100`, time `1700000000`, nonce `1`, contract `CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR` → `HK-UA7K`.

## Develop

```sh
cd packages/hisseki-sdk
npm install
npm test
npm run build
```

Node 20+ (WebCrypto `subtle.digest`). The build emits `dist/` with `.d.ts` declarations.
