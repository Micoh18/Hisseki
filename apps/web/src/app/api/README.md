# Off-chain API (Contract B)

JSON in, JSON out. Errors are `{ "error": { "code", "message" } }` with a real HTTP status. Every response is `cache-control: no-store`.

## Proof of control

Routes marked **proof** need `proof`: a signed Soroban authorization entry (base64 XDR) for `issue_challenge("<address>/hisseki-proof-<32 hex>", <address>)` on the Hisseki contract. The server checks it with a read-only, enforcing-mode simulation. The account's own `__check_auth` (passkey smart wallet) or ed25519 check decides, and the call then fails with `WorkNotFound`, which shows that auth passed. The proof expires within 120 ledgers (about 10 minutes) and is reusable until then. Full rationale: `src/lib/server/proof.ts`.

```
GET /api/proof?address=C…   → 200 { entry, validUntilLedger, networkPassphrase, contractId, expiresAt }
```

Client: `signProof(session, challenge)` in `src/lib/wallet` (agent 01). For a classic key: `authorizeEntry(xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64"), keypair, validUntilLedger, networkPassphrase).toXdr("base64")`.

Proof errors: `401 proof_required`, `401 invalid_proof`.

## Routes

| Route | Body | Success | Notable errors |
| --- | --- | --- | --- |
| `POST /api/artists` **proof** | `{ address, alias, proof }` | 201 created / 200 updated: `{ artist }` | 400 invalid_input |
| `POST /api/works` **proof** | `{ artist, slug, title?, proof }` | 201 / 200: `{ work }` | 404 work_not_on_chain, 409 artist_not_registered, 403 work_hidden, 502 chain_unavailable |
| `POST /api/evidence/upload-url` **proof** | `{ artist, slug, kind, milestoneIndex?, mimeType, byteSize, proof }` | 201 `{ uploadUrl, token, storagePath, bucket, mimeType, byteSize, expiresAt }` | 400, 413 file_too_large, 409 work_not_registered, 409 not_anchored_yet, 409 already_registered, 422 not_anchored (clean_export, or a seal without timelapse), 429 upload_limit |
| `POST /api/evidence` | `{ artist, slug, kind, milestoneIndex?, storagePath, width?, height? }` | 201 `{ evidence }` / 200 same path already registered | 404 object_missing, 409 not_anchored_yet (object kept), 409 already_registered, 409 upload_expired, 413, 415 unsupported_file, 422 hash_mismatch (object deleted) |
| `PUT /api/works/markers` **proof** | `{ artist, slug, markers: [{ milestoneIndex \| null, atSeconds }], proof }` | 200 `{ markers }` | 400, 422 milestone_not_on_chain |
| `GET /api/maintenance/sweep-orphans` | — (`Authorization: Bearer <CRON_SECRET>`) | 200 `{ found, deleted, tickets }` | 401 unauthorized, 503 maintenance_unconfigured |
| `GET /api/studio/works?artist=` | — | 200 `{ works: [{ slug, title, medium, moderation, createdAt, evidence: { captures, finalExport, timelapse }, markerCount, chain }] }` | 400, 429 rate_limited (`Retry-After`) |

Rules:

- `artist`/`address`: `^[GC][A-Z2-7]{55}$`. `slug`: 1–64 UTF-8 bytes, no `/`, no control characters (the contract's rule).
- `kind`: `milestone_capture` (needs `milestoneIndex`, 0-based: 0 is M1), `final_export`, `timelapse`. `clean_export` is refused because nothing anchors it on-chain.
- Images (captures, final export): PNG, JPEG, WebP or TIFF, ≤ 25 MB. Timelapse: MP4 or MOV, ≤ 200 MB. The type is checked from the stored bytes, not the declared header.
- Anchors: capture `i` must hash to one of `milestones[i].evidenceHashes`; final export to `seal.finalExportHash`; timelapse to `seal.timelapseHash`.
- Uploads (`src/lib/server/uploads.ts`). The `evidence` bucket is public and a signed URL cannot enforce what is uploaded, so `upload-url` issues one only for a slot whose digest is already on Stellar and that has no registered file, records it in `upload_tickets`, and allows a work at most 8 unregistered URLs issued in the last 2 hours (the token lifetime). `POST /api/evidence` registers a path only within 2 h 30 min of its URL. Objects still unregistered after 3 hours are deleted: for that work whenever it asks for a URL, and for the whole bucket by `GET /api/maintenance/sweep-orphans` (run it from a scheduler; `supabase/scripts/cleanup-orphans.mjs` does the same by hand).
- `GET /api/studio/works` is limited per client IP and per server instance: 120 requests per 10 minutes by default (`STUDIO_WORKS_PER_10_MIN`). It needs no proof and reads the chain once per listed work.
- `chain` in the studio list is `{ state: "found", status, milestoneCount, openedAt, sealedAt, spanSeconds }`, `{ state: "not_found" }` or `{ state: "unavailable" }`. On-chain works that were never registered are not listed: the contract cannot be enumerated by artist.
