# Kuyfi black-box security scan

[Kuyfi](https://github.com/alex0tico/kuyfi) fuzzes a **deployed** Soroban contract from the outside: it reads the WASM and its `contractspecv0` from the chain, rebuilds the attack surface, and runs type-aware attack vectors against every function. It never sees the Rust source.

> Kuyfi is automated black-box testing. It is **not** a formal audit or a certification, and zero findings does not prove the absence of vulnerabilities.

Two runs are recorded here: the surface scan below (2026-12-13), and a [deep run](deep-2026-12-15/README.md) (2026-12-15) with real context, on-chain transactions against an audit instance of the same WASM, and the authorization matrix. A [third folder](redeploy-2026-12-15/README.md) covers the contract redeployed with the fix that run led to.

## Surface scan, 2026-12-13

| | |
| --- | --- |
| Contract | `CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA` (testnet) |
| WASM | hash `13e2936d1426eed61cc67de457efa6b41b92ab54c30e5ae079091c7b65dbecb4`, 21288 bytes: the size in the report's `target.bytecodeSize` and the hash in the [contract README](../../contracts/hisseki/README.md), both read back from the chain |
| Date | 2026-12-13 (report `kyf-20261213T162004Z-1755c656`) |
| Tool | Kuyfi 0.2.0, built from the `v0.2.0` tag |
| Mode | `simulate-only`: every vector is simulated, nothing is broadcast, so the live contract that the site reads gets no test data |
| Seed | `2026` |

```sh
kuyfi CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA \
  --config kuyfi.config.json --json --pdf
```

## Result

| | |
| --- | --- |
| Functions scanned | 10 (`open_work`, `issue_challenge`, `record_milestone`, `seal_work`, `verify`, `get_config`, `extend_work_ttl`, `set_challenge_ttl`, `set_min_milestone_interval`, `__constructor`) |
| Vectors executed | 51 (boundary values per type, and access-control calls with unauthorized addresses) |
| Findings | **0** (critical 0 · high 0 · medium 0 · low 0) |
| Broadcast transactions | 0 |

All 50 vectors that ran were classified `SECURE`: the contract or the host rejected the input the way it should, or the input was harmless (Kuyfi's taxonomy, based on each call's diagnostic events).

Three coverage notes from the report:

- `get_config` takes no parameters, so Kuyfi generates no vectors for it. It is a read-only getter.
- One `open_work` vector (`OVERSIZE_SYMBOL`) is listed as an operational error: Kuyfi could not encode a 64-byte `Symbol` (the limit is 32), so that call was never built or sent. It is a limit of the test input, not a contract response.
- Simulation records the authorization a call needs instead of enforcing it, so this run does not exercise `require_auth`. The two `set_min_milestone_interval` vectors (`0` and `1`) show as `accepted` for that reason: the values are valid, and a real transaction would still need the admin's signature. The unauthorized-address vectors on `open_work` and `issue_challenge` were rejected by input validation (`Contract#7`, `InvalidInput`) before reaching an authorization check. Access control is exercised by the [deep run](deep-2026-12-15/README.md), not by this scan.

## Files

- [`kuyfi-report-kyf-20261213T162004Z-1755c656.pdf`](kuyfi-report-kyf-20261213T162004Z-1755c656.pdf): the readable report.
- [`kuyfi-report-kyf-20261213T162004Z-1755c656.json`](kuyfi-report-kyf-20261213T162004Z-1755c656.json): the full `SecurityReport` (schema 1.0.0) with every vector, its classification and its diagnostic trace.
- [`kuyfi.config.json`](kuyfi.config.json): the campaign configuration used.
