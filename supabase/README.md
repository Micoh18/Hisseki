# Supabase: Hisseki off-chain store

Stellar stores only hashes. This project stores what the chain cannot: display names, work titles, the evidence files whose SHA-256 is anchored on-chain, timelapse markers, reports and moderation.

Project: `vxskoqynowqmafchlhzd` (us-west-2).

## Migrations

| File | What |
| --- | --- |
| `20261205000000_init.sql` | Tables, enums, RLS policies, public `evidence` bucket |
| `20261207000000_grants.sql` | Explicit grants: anon/authenticated read the public tables, service_role full access |
| `20261207120000_hardening.sql` | Advisor fixes: revoke API execute on `rls_auto_enable()`, primary key on `timelapse_markers`, explicit deny policies on `reports`/`moderation_actions`, bucket size/MIME limits, `evidence_orphans()`, unique `storage_path` |
| `20261207130000_replace_markers.sql` | `replace_timelapse_markers()` for atomic marker replacement |

Never edit a migration that has been applied. Add a new file instead:

```sh
supabase link --project-ref vxskoqynowqmafchlhzd   # once per checkout (needs `supabase login`)
supabase migration new <name>                     # creates supabase/migrations/<timestamp>_<name>.sql
supabase db push --linked --dry-run               # shows what would apply
supabase db push --linked                         # applies pending migrations
supabase db advisors --linked --level info        # security + performance lints
```

After a schema change, regenerate the types the app uses:

```sh
supabase gen types typescript --linked --schema public > apps/web/src/lib/server/database.types.ts
```

## Access model

- **anon / authenticated** (the browser key) can read `artists`, `works`, and the `evidence_files` / `timelapse_markers` of works that are not hidden. They cannot insert, update or delete anything, cannot read `reports` or `moderation_actions`, cannot call the functions, and cannot upload to or delete from Storage.
- **service_role** is used only by the route handlers in `apps/web/src/app/api` (through `apps/web/src/lib/server/supabase.ts`, which imports `server-only`). The handlers validate input, check the caller's proof of control where needed, and for evidence check the bytes against the chain before writing.
- The `evidence` bucket is public-read, because the files are the public proof. Its limits: 200 MB, `image/png|jpeg|webp|tiff` and `video/mp4|quicktime`. The API enforces the stricter per-kind limits (images 25 MB). Hiding a work must also delete its objects, since public URLs bypass RLS.

## Environment variables (apps/web/.env.local)

| Variable | Where | Use |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | server + browser | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | server + browser | Read-only public client (`src/lib/offchain.ts`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only, secret** | Route handlers and the orphan sweep. Never prefix it with `NEXT_PUBLIC_`. |

The Supabase CLI keeps its link state in `supabase/.temp/` (git-ignored).

## Evidence upload flow

1. `GET /api/proof?address=` → sign the returned entry → `proof`.
2. `POST /api/evidence/upload-url` → `{ uploadUrl, token, storagePath }`. The key is `<artist>/<slug>/<kind>[-<index>]-<random>.<ext>` inside the `evidence` bucket. Slugs outside `[A-Za-z0-9._-]` use `_h_<sha256(slug)[:32]>` as the folder, because Storage keys are ASCII-only.
3. `PUT` the file to `uploadUrl` (or `supabase.storage.from("evidence").uploadToSignedUrl(storagePath, token, file)`).
4. `POST /api/evidence` → the server streams the object through SHA-256 and inserts the row only if the digest is anchored on-chain for that slot. On mismatch it deletes the object and returns 422.

Signed upload URLs: Supabase Storage fixes their lifetime at 2 hours and ignores shorter requests. Each URL is bound to one random key and cannot overwrite (no upsert), so it works once. Nothing it uploads is public evidence until step 4 accepts it, and step 4 re-checks size, type (magic bytes) and hash.

## Orphan cleanup

Objects uploaded but never registered (abandoned uploads, or a failed delete after a rejection) are listed by `public.evidence_orphans(older_than interval)` (service role only) and removed through the Storage API:

```sh
cd apps/web
node --env-file=.env.local ../../supabase/scripts/cleanup-orphans.mjs             # dry run
node --env-file=.env.local ../../supabase/scripts/cleanup-orphans.mjs --delete    # delete
```

The default grace period is 3 hours, longer than a signed upload token, so an upload in progress is never swept. Run it hourly from any scheduler (Vercel Cron calling a protected route, a CI schedule, or a crontab). It is idempotent.
