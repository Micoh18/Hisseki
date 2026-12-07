# Studio components (Contract C)

Presentational only: no network, wallet or Supabase. Import from `@/components/studio`.

| Component | Key props | Notes |
| --- | --- | --- |
| `StudioNav` | `alias`, `address?`, `active?`, `showNewWork?` | Links: `/studio`, `/developers`, `/studio/new`, `/studio/account`. |
| `Stepper` | `steps: { label, status: "complete" \| "active" \| "pending" }[]` | Desktop: circles + connectors. Mobile: segmented bar. Vermilion only on the active step. |
| `WorkCard` | `title`, `href`, `mediumLabel`, `status`, `milestoneCount`, `openedAt`, `lastMilestoneAt?`, `sealedAt?`, `spanSeconds?`, `coverUrl?`, `shareUrl?`, `qrHref?` | Shows "n/3 steps" (Start · Progress · Seal). 0 milestones renders as "Draft". |
| `MilestoneList` | `items: MilestoneListItem[]`, `emptyText?` | Item status: `anchoring` (optimistic), `verified`, `sealed`, `attention` (+ `note`, `action` for a retry button), `next`. |
| `ChallengeCard` | `code`, `ledger`, `issuedAt`, `expiresAt`, `ledgerUrl?`, `onRequestNew?`, `requestingNew?` | Live countdown, expired state with "Get a new code", copy code, stamp PNG download, wake lock while live. |
| `CanvasStamp` / `renderStampPng(code, ledger, scale = 4)` | | The PNG is drawn from the same metrics as the component. White card, transparent outside the rounded corners. |
| `Dropzone` | `kind: "image" \| "video"`, `title`, `hint`, `expectedCode?`, `onHashed(result)`, `onCleared?`, `allowCamera?`, `accept?`, `maxBytes?`, `disabled?` | `onHashed` gets `{ file, sha256, width, height, durationSeconds }`. Default limits follow Contract B (images 25 MB, video 200 MB). `expectedCode` turns on the zoomed corner comparison. To reset it, change its `key`. |
| `MarkerEditor` | `src: Blob \| string`, `targets: { milestoneIndex \| null, label }[]`, `markers`, `onChange` | `markers` is the `PUT /api/works/markers` shape. Pass the timelapse `File` so it plays locally. |
| `LocalTime` | `unixSeconds`, `format?` | Artist's time zone, rendered after hydration. |

## Hashing

`sha256File(file, onProgress?, { signal? })` in `@/lib/client/hash`:

- ≤ 32 MB: WebCrypto in one call.
- Larger: 4 MB chunks in a Web Worker (`hash.worker.ts`) using `@noble/hashes`, because `crypto.subtle.digest` cannot stream. The main-thread fallback uses 1 MB steps.
- Without a secure context (`crypto.subtle` undefined, e.g. plain-http LAN testing on a phone) the incremental path is used for every size.
- Abort with the `signal`; the worker is terminated.

Output is lowercase hex without a prefix, the same format the contract anchors.
