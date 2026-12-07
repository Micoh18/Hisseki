# Hisseki web

Next.js 16 (App Router, Cache Components) + Tailwind 4, using the "Sumi & Archive" design tokens and `@hisseki/sdk` from this monorepo.

## Run

From the repo root:

```sh
npm install
npm run dev        # builds the SDK, then starts next dev
```

Copy `apps/web/.env.example` to `apps/web/.env.local` to override defaults. With no env at all the app reads the audited testnet contract.

## Routes

| Route | Status |
| --- | --- |
| `/` | Minimal landing with "Verify a work" |
| `/w/:artist/:slug` | Public verification page, read walletless from Stellar |
| `/login`, `/studio/**`, `/admin/reports`, `/how-it-works`, `/compare` | Not built yet |

## Data

- **On-chain** (always): milestones, challenge codes, ledgers, seal and hashes, via `HissekiClient.verify`.
- **Off-chain** (Supabase, optional until provisioned): title, artist alias, evidence files, timelapse markers, moderation. Schema in `supabase/migrations`. Without Supabase the page shows the on-chain record only.

Published evidence images are re-hashed on the server and compared with the SHA-256 anchored on Stellar; the stored `sha256` column is never trusted for that check.
