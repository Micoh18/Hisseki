# Kuyfi on the redeployed contract, 2026-12-15

The [deep run](../deep-2026-12-15/README.md) showed that the contract accepted all-zero hashes. The check was added to the source, and the contract was built and deployed again. This folder is Kuyfi 0.2.0 (seed `2026`) against that new build.

> Kuyfi is automated black-box testing. It is **not** a formal audit or a certification, and zero findings does not prove the absence of vulnerabilities.

## The new deployment

| | |
| --- | --- |
| Contract | `CD5HRTAU74RL4LOAM7IFC5V3ULPZRQDV7WG73PQWEHDE7KP6CU34DGQW` (testnet) |
| WASM hash | `76dc6fb0d108a1c168348086de5e9076dfc92ee69be41d2c327511dca8a3d382`, 21581 bytes |
| Upload / deploy | [`825bd58c…`](https://stellar.expert/explorer/testnet/tx/825bd58c079cbdd3c6df8ba41f83dd9b4b0948fe4f3f19b42ba88f3f9c5753ce) / [`f98be851…`](https://stellar.expert/explorer/testnet/tx/f98be851717545201209dec6f8d337bce3c3d79b1edb1c57beed5f245e17cfe3) |
| Admin | `GBUJEX7PEDSLR6ZM6BPA2IF4FFDY2W2OYPVA3IHQXVE4OUZO3XIDKGJZ`, the same address as the previous deployment |
| Constructor | challenge TTL 1800 s, milestone interval 0 (`get_config` read back from the chain) |

The site reads this deployment since the same day. Works recorded before it stay in the previous one, `CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA`: a contract cannot move its works to a new id.

## Result

| Pass | Target | Calls | On-chain | Result |
| --- | --- | :-: | :-: | --- |
| Surface scan | new contract, simulate-only | 51 vectors | 0 | 0 findings ([json](surface/kuyfi-report-kyf-20261215T150256Z-8a76dbed.json) · [pdf](surface/kuyfi-report-kyf-20261215T150256Z-8a76dbed.pdf)) |
| Authorization matrix | new contract, simulate-only | 7 cases | 0 | 0 unexpected acceptances ([matrix](authz/authz-matrix.json) · [evidence](authz/kuyfi-authz-hisseki-testnet-redeploy-20261215T150314Z.json)) |
| `seal_work` campaign | audit instance of the new WASM, broadcast | 9 vectors | 1 | 0 findings ([json](campaigns/seal/kuyfi-report-kyf-20261215T150224Z-6131ac72.json) · [pdf](campaigns/seal/kuyfi-report-kyf-20261215T150224Z-6131ac72.pdf)) |
| `record_milestone` campaign | audit instance of the new WASM, broadcast | 10 vectors | 0 | 0 findings ([json](campaigns/record/kuyfi-report-kyf-20261215T150158Z-48bdcbd1.json) · [pdf](campaigns/record/kuyfi-report-kyf-20261215T150158Z-48bdcbd1.pdf)) |

The two broadcast campaigns ran against `CAIMI5ZOUPYZSOWIBAMEIQ25ISH2YMURRNKZRBGIWIGW57CPYZPC5NR4`, a second instance created from the same WASM hash (deploy [`7dd7c98f…`](https://stellar.expert/explorer/testnet/tx/7dd7c98f543366a478a5631f154807e7982f3cc1c663b88ce2414f90c7a7b496)), prepared like campaigns 3 and 4 of the deep run: a work owned by Kuyfi's account, with a milestone and a live challenge. The new contract itself got no test data.

## The fix, seen from outside

On the old WASM, `seal_work` with `final_export_hash::ZERO_BYTES_N` was **accepted** and sealed the work. On the new one the same vector returns `InvalidInput` (#7), and the next vector, an all-`0xff` hash, seals it ([`3b27ee83…`](https://stellar.expert/explorer/testnet/tx/3b27ee831bb285590cf6e4588dd9cd3bcd755ebf1fb40a80f25c92750aa53499)).

`record_milestone` with a one-element vector of an all-zero hash was accepted before and now returns `InvalidInput`.

## What Kuyfi can no longer reach

Kuyfi's neutral value for a hash is all zeros, and its context cannot supply a `BytesN<32>` or a `Vec`. With the new check, every `record_milestone` vector and every `seal_work` vector except the `0xff` one carries a zero hash somewhere and stops at `InvalidInput`, before the challenge and state checks that the deep run exercised. Those paths are unchanged in the source and are covered by the deep run on the previous WASM and by the contract's tests, not by this run.
