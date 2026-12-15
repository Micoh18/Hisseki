# Kuyfi deep run, 2026-12-15

The [first scan](../README.md) only simulated calls with made-up values, so most vectors stopped at input validation. This run goes as deep as Kuyfi 0.2.0 allows: campaigns with real context, real transactions, and the authorization matrix in enforcing mode.

> Kuyfi is automated black-box testing. It is **not** a formal audit or a certification, and zero findings does not prove the absence of vulnerabilities.

## Result

| Pass | Target | Calls | On-chain transactions | Result |
| --- | --- | :-: | :-: | --- |
| 7 broadcast campaigns | audit instance | 79 vectors | 16 | 0 confirmed findings, 1 hypothesis reviewed and dismissed |
| Authorization matrix | audit instance | 31 cases | 5 | 0 unexpected acceptances, 0 unexpected rejections |
| Authorization matrix | live contract, simulate-only | 7 cases | 0 | 0 unexpected acceptances, 0 unexpected rejections |

## Setup

Broadcast campaigns write test data, so they ran against a second instance of the same bytecode, not the contract the site reads.

| | |
| --- | --- |
| Audit instance | `CACCEZBNZD5Y53427OCTLK345X23IWKEES3FNORPXI6TZ47TM3GIXTIG` (testnet) |
| Deploy transaction | [`6822ed7a…`](https://stellar.expert/explorer/testnet/tx/6822ed7afcd5a9851b7feb2ac84fe0032fdea6be8240389855b117ccc694bb84) |
| WASM hash | `13e2936d1426eed61cc67de457efa6b41b92ab54c30e5ae079091c7b65dbecb4`, read back from the chain: the same hash as the live contract `CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA` |
| Constructor | same values as the live contract: challenge TTL 1800 s, milestone interval 0 |
| Tool | Kuyfi 0.2.0, built from the `v0.2.0` tag (commit `ff51d4a`) |
| Seed | `2026` |
| Accounts | throwaway testnet keys: an admin, an artist, and Kuyfi's own seeded account `GBLYZX2F75KXJDNKKPYP7HJ7DCDJV4QGHURZ7VSX7HTXIOYANR4KZGPO` |

Each campaign is limited to the functions it prepares state for, because one accepted call changes the state the next vectors see (a sealed work rejects everything after it). Before each campaign a work was opened, and where needed a milestone recorded and a challenge issued, so that Kuyfi's baseline values are real: an existing `work_id`, the live `challenge_id`, a valid `label`.

## Campaigns

"Insider" means Kuyfi's account is the artist of the work under test, so its calls pass `require_auth` and reach the contract logic. "Outsider" means the work belongs to another account.

| Campaign | Functions | Vectors | Sent | What it showed | Report |
| --- | --- | :-: | :-: | --- | --- |
| 1 insider-open | `open_work` | 8 | 3 | A 32-character medium is accepted ([`820296f1…`](https://stellar.expert/explorer/testnet/tx/820296f10e534acc6e88f3ea903ee1e70932c7a6d695f7646c157341bcd4b00b)). Another artist's address fails authorization on-chain ([`341e8b2c…`](https://stellar.expert/explorer/testnet/tx/341e8b2c2606a5707a13ad335e72e2c6f683e5562490487f4bd5bc35ef38eae0)). A repeated slug returns `WorkAlreadyExists`. | [json](campaigns/1-insider-open/kuyfi-report-kyf-20261215T131859Z-524a49cb.json) · [pdf](campaigns/1-insider-open/kuyfi-report-kyf-20261215T131859Z-524a49cb.pdf) |
| 2 insider-issue | `issue_challenge` | 5 | 1 | A caller that is neither artist nor admin gets `Unauthorized` (#4). One hypothesis, see below. | [json](campaigns/2-insider-issue/kuyfi-report-kyf-20261215T131919Z-99ec5631.json) · [pdf](campaigns/2-insider-issue/kuyfi-report-kyf-20261215T131919Z-99ec5631.pdf) |
| 3 insider-record | `record_milestone` | 10 | 1 | A wrong `challenge_id` (0, 1, max) returns `ChallengeNotFound` (#5). One milestone is recorded ([`ad85077b…`](https://stellar.expert/explorer/testnet/tx/ad85077b2375ff24fccca15714b44d1257943805957ffa09acb31737fc639b25)) and the consumed challenge cannot be reused. | [json](campaigns/3-insider-record/kuyfi-report-kyf-20261215T131935Z-eb27c40d.json) · [pdf](campaigns/3-insider-record/kuyfi-report-kyf-20261215T131935Z-eb27c40d.pdf) |
| 4 insider-seal | `seal_work` | 9 | 1 | A wrong `challenge_id` returns `ChallengeNotFound`. The work seals once ([`a080cbac…`](https://stellar.expert/explorer/testnet/tx/a080cbaca82018bb8d60a4275c6827472654004e172c220b8fbe4e831b224868)) and every later seal returns `WorkAlreadySealed` (#3). | [json](campaigns/4-insider-seal/kuyfi-report-kyf-20261215T131959Z-f4a426d7.json) · [pdf](campaigns/4-insider-seal/kuyfi-report-kyf-20261215T131959Z-f4a426d7.pdf) |
| 5 insider-read | `verify`, `extend_work_ttl`, `get_config` | 4 | 0 | Empty and oversized ids return `InvalidInput` (#7). | [json](campaigns/5-insider-read/kuyfi-report-kyf-20261215T132002Z-049040cf.json) · [pdf](campaigns/5-insider-read/kuyfi-report-kyf-20261215T132002Z-049040cf.pdf) |
| 6 insider-admin | `set_challenge_ttl`, `set_min_milestone_interval`, `__constructor` | 15 | 2 | A non-admin sending valid values to `set_min_milestone_interval` fails authorization on-chain ([`426582ef…`](https://stellar.expert/explorer/testnet/tx/426582ef36441fd9cd2e121515d408de75d51804e10538b393a0b72dda1d99ec)). Out-of-range values return `InvalidInput` in the preflight simulation, which records authorization instead of enforcing it, so those calls were never sent. The constructor cannot be called again. | [json](campaigns/6-insider-admin/kuyfi-report-kyf-20261215T132014Z-624bc61a.json) · [pdf](campaigns/6-insider-admin/kuyfi-report-kyf-20261215T132014Z-624bc61a.pdf) |
| 7 outsider | `issue_challenge`, `record_milestone`, `seal_work`, `extend_work_ttl`, `verify` | 28 | 8 | With a real work, its live challenge and valid inputs, an account that is not the artist cannot record a milestone, seal, or ask for a challenge in the artist's name: all 8 transactions fail authorization on-chain (sample [`7b7f49d8…`](https://stellar.expert/explorer/testnet/tx/7b7f49d8ed86dfad0e9e8c08b9f01e84dbd1ca982490209e15c6ce8f8f1a0136)). | [json](campaigns/7-outsider/kuyfi-report-kyf-20261215T132120Z-3a202b0a.json) · [pdf](campaigns/7-outsider/kuyfi-report-kyf-20261215T132120Z-3a202b0a.pdf) |

Signals over the 79 vectors: 66 `SECURE`, 11 `PRECONDITION_FAIL` (authorization rejections), 1 `POTENTIAL_VULN` (the hypothesis), 1 `OPERATIONAL_ERROR` (the same 64-byte `Symbol` that Kuyfi cannot encode, as in the first scan). Each report lists its own sample of transaction hashes under `execution.verificationTransactions`; the hashes linked above were checked against the testnet RPC after the run.

### The hypothesis (KYF-001, dismissed)

Campaign 2 reports `UNAUTHORIZED_ADDR_CALL` on `issue_challenge` as `POTENTIAL_VULN`, severity high, status `hypothesis`: the call was accepted ([`a8022f66…`](https://stellar.expert/explorer/testnet/tx/a8022f66344351d2d89a7bc9dd777cf4698e298e4987717aba8ecccba1496363)).

It is an artifact of the insider setup, not a gap. That vector calls the function with the baseline address, signed by Kuyfi's account. In this campaign the configured `caller` role **is** Kuyfi's account, and that account is the artist of the work, so the accepted call is the artist asking for a challenge on their own work. The report's provenance shows it (`caller` comes from `roles.caller`). The same vector in campaign 7, where the caller is another account's address, is rejected for authorization, and so are the two random-address vectors in campaign 2 (`Unauthorized`, #4).

## Authorization matrix

`kuyfi authz` simulates in enforcing mode: an account authorizes only through a signed entry, and Kuyfi varies that entry. Every rejection is paired with a control case that succeeds.

**Audit instance, 31 cases** ([matrix](authz/audit-instance/authz-matrix.json), [evidence](authz/audit-instance/kuyfi-authz-hisseki-audit-instance-20261215T132520Z.json)): 8 expected successes, 23 expected rejections.

| Function | Accepted | Rejected |
| --- | --- | --- |
| `set_challenge_ttl` | admin, on-chain ([`71181d2c…`](https://stellar.expert/explorer/testnet/tx/71181d2cc59b66a37c19178f1e89fecc2ee5fb5fc3514bedb1b3183d2adc6249)) | no entry, corrupted signature, another key's signature, expired entry, a stranger's entry; admin with a value below the minimum (#7) |
| `set_min_milestone_interval` | admin, on-chain ([`d49bd6a4…`](https://stellar.expert/explorer/testnet/tx/d49bd6a410163bf8fb893d801910bf85eb926f39eb49da650da05c7c56685801)) | the same five; admin with a value above the maximum (#7) |
| `open_work` | artist, on-chain ([`858034e5…`](https://stellar.expert/explorer/testnet/tx/858034e519ddf626ff374fd1cd4157e6d2672c220a9123685e33d2fdf02e5580)) | the same five |
| `issue_challenge` | artist, on-chain ([`f8f2a40a…`](https://stellar.expert/explorer/testnet/tx/f8f2a40a38567dcedc343ae6e15c32923dd93bb5553fe32fb040b04a7226a938)); admin as relayer | no entry, corrupted, foreign, expired; a stranger authorizing itself (`Unauthorized`, #4); a sealed work (`WorkAlreadySealed`, #3) |
| `extend_work_ttl` | anyone, no authorization, on-chain ([`d6fcdcb9…`](https://stellar.expert/explorer/testnet/tx/d6fcdcb944dc3d3acedacf36774e20e1a421ef18aad2424b5db0923e13277269)) | |
| `verify` | anyone, no authorization | |

**Live contract, 7 cases, simulate-only** ([matrix](authz/live-contract/authz-matrix.json), [evidence](authz/live-contract/kuyfi-authz-hisseki-live-testnet-20261215T132540Z.json)): `open_work` is accepted with a valid entry and rejected for the same five variants; `get_config` reads without authorization. Nothing was sent, so the live contract got no test data.

`record_milestone` and `seal_work` are not in the matrix: its arguments only take scalar types, and those functions need `Vec<BytesN<32>>` and `BytesN<32>`. Their authorization is covered on-chain by campaign 7.

Kuyfi counts 12 of 31 (and 2 of 7) cases as "accepted", its word for "matched the expectation **and** the rejection stage was attributed". The other rejections happened as expected but are not attributed: the testnet RPC (30.0.1) returns a bare `Error(Auth, InvalidAction)` (or `Error(Auth, InvalidInput)` for the expired entries) without the event log that Kuyfi 0.2.0 parses to name the stage. A first pass that expected specific stages came back `inconclusive` for that reason, so the matrix here expects a rejection without naming the authorization stage. The raw error of every case is in the evidence file under `observed.diagnostic`.

## Observations and follow-up

Not findings; behaviour the run made visible, and what was done about each:

- **All-zero hashes were accepted.** `seal_work` took an all-zero `final_export_hash` and `record_milestone` an all-zero evidence hash: the contract checked the length and count of hashes, not their content. Only the artist can submit them, so nobody else's work was at risk, but a placeholder is not evidence. **Fixed in the source:** `record_milestone` and `seal_work` now return `InvalidInput` for an all-zero evidence, export or timelapse hash, without consuming the challenge, and the contract tests cover it. The contract was redeployed with the check the same day, as `CD5HRTAU74RL4LOAM7IFC5V3ULPZRQDV7WG73PQWEHDE7KP6CU34DGQW`, and Kuyfi confirmed it there: see the [redeploy run](../redeploy-2026-12-15/README.md). The reports in this folder describe the previous WASM.
- **`extend_work_ttl` needs no authorization.** Intended and documented in the contract: a gallery, a relayer or a verifier can pay to keep a proof alive. It changes no data.

## Limits of this run

- Kuyfi's context only takes scalar values, so `evidence_hashes` and the export hashes are always Kuyfi's own boundary values.
- For `verify` and `extend_work_ttl` the only parameter is the one under attack, so the fuzzer never calls them with a real work id. The matrix does (`VER-open`, `EXT-open`).
- The first accepted call of a campaign consumes the challenge, so later vectors of campaigns 3 and 4 meet `ChallengeNotFound` or `WorkAlreadySealed` before their own input is judged (an empty label, for one).
- Kuyfi's call-ordering, fee and liquidity families select functions by name (`withdraw`, `claim`, `swap`, `fee`) and match nothing in this contract.
- The configurations name works and challenges that this run consumed. Running them again repeats the rejections, not the accepted paths; a new run needs fresh state.
