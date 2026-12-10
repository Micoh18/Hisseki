// Probe for audit item 18: GET /api/studio/works is limited per client IP.
//
// Asks for the (empty) list of an address that has no works, so no chain read
// happens, one request more than the limit allows. The requests carry their
// own x-forwarded-for value, so the probe does not use up the limit of the
// machine it runs on; a deployment behind a proxy overwrites that header.
//
//   node --env-file=.env.local scripts/probes/studio-works-rate-limit.mjs
//   (LIMIT=<n> when the server runs with STUDIO_WORKS_PER_10_MIN=<n>)

import { randomBytes } from "node:crypto";
import { Keypair } from "@hisseki/sdk/stellar";
import { api, check, finish } from "./lib.mjs";

const LIMIT = Number(process.env.LIMIT ?? process.env.STUDIO_WORKS_PER_10_MIN ?? 120);
const address = Keypair.random().publicKey();
const ip = (tag) => ({ "x-forwarded-for": `203.0.113.${tag}, 10.0.0.${randomBytes(1)[0]}` });
const one = ip(1 + (randomBytes(1)[0] % 100));
const other = ip(101 + (randomBytes(1)[0] % 100));

const list = (headers) => api(`/api/studio/works?artist=${address}`, { headers });

const statuses = [];
for (let i = 0; i < LIMIT; i += 10) {
  const batch = await Promise.all(Array.from({ length: Math.min(10, LIMIT - i) }, () => list(one)));
  statuses.push(...batch.map((answer) => answer.status));
}
check(`the first ${LIMIT} requests are answered`, statuses.every((status) => status === 200), `${statuses.filter((s) => s === 200).length} × 200`);

const over = await list(one);
const retryAfter = Number(over.headers.get("retry-after"));
check("the next one is refused with 429 rate_limited", over.status === 429 && over.code === "rate_limited", `HTTP ${over.status} ${over.code}`);
check("it says when to come back", retryAfter > 0 && retryAfter <= 600, `Retry-After: ${retryAfter}`);

const neighbour = await list(other);
check("another client IP is still served", neighbour.status === 200, `HTTP ${neighbour.status}`);

finish();
