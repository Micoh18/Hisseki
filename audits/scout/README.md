# Scout static analysis

[Scout](https://github.com/CoinFabrik/scout-audit) (CoinFabrik) is a static analyzer for Soroban contracts. It reads the Rust source, unlike [Kuyfi](../kuyfi), which fuzzes the deployed WASM from outside.

| | |
| --- | --- |
| Tool | `cargo-scout-audit` 0.3.19, default detectors |
| Date | 2026-12-19 |
| Source | `contracts/hisseki` at commit `73b1ed0`, the source of the current testnet deployment (WASM `76dc6fb0…a3d382`) |
| Command | `cargo scout-audit -o json --output-path report.json` |
| Report | [`scout-report-2026-12-19.json`](scout-report-2026-12-19.json), with local paths removed |

Scout reported 27 items: 3 critical, 17 medium, 7 enhancement. Each one was read against the source. **None is an exploitable defect. Three are real improvements, and they are not in the deployed contract.**

## Triage

| Detector | Severity | Count | Verdict |
| --- | --- | :-: | --- |
| `integer_overflow_or_underflow` | Critical | 3 | **Not reachable.** `milestone_count - 1` at lines 438 and 592 only runs after a `milestone_count > 0` check, and `3 + i` at line 935 has `i` in `0..4`. The release profile also sets `overflow-checks = true`. |
| `unsafe_unwrap` | Medium | 12 | **Invariants, not inputs.** Eight read seal fields of a work whose status is `Sealed`, which `seal_work` writes in the same call as the status. Four read instance values the constructor always sets. A broken invariant would trap the call, it would not corrupt state. Returning a typed error instead is a possible hardening. |
| `dos_unbounded_operation` | Medium | 2 | **Bounded.** Both loops run `milestone_count` times and `record_milestone` caps it at 64. |
| `dos_unexpected_revert_with_storage` | Medium | 1 | **Not applicable.** Line 583 pushes to an in-memory vector inside the read-only `verify`. Nothing is written to storage. |
| `avoid_vec_map_input` | Medium | 1 | **Validated.** `evidence_hashes` is checked for 1 to 8 entries and every hash is rejected if it is all zeros. |
| `ineffective_extend_ttl` | Medium | 1 | **By design.** A challenge is a temporary entry whose storage TTL is set once to its lifetime. Expiry does not depend on that TTL: `expires_at` is stored in the value and compared with the ledger time. |
| `storage_change_events` | Enhancement | 6 | **Two are real.** `set_challenge_ttl` and `set_min_milestone_interval` change the configuration without emitting an event. The other four (`open_work`, `issue_challenge`, `record_milestone`, `seal_work`) do publish a typed event. |
| `soroban_version` | Enhancement | 1 | **Real.** The contract pins soroban-sdk 30.0.0 and 30.1.0 is out. |

## What is left

These need a new WASM, so a new deployment with a new contract id. They are open, not fixed:

- emit an event when the admin changes the challenge TTL or the milestone interval;
- move to soroban-sdk 30.1.0;
- optionally, replace the `unwrap` calls on seal fields and configuration with typed errors.

## Limits

Scout matches patterns in the source. It does not execute the contract or reason about its logic, and a clean triage is not a formal audit. The verdicts above are a manual reading of each flagged line, not a second tool's result.
