// Shared helpers for the server-safety probes in this folder.
//
// Each probe runs against a running app (BASE_URL, default http://localhost:3000)
// and the real testnet contract. It creates a throwaway classic account, funds
// it with friendbot, opens a real work and deletes every off-chain row and
// object it created before exiting. On-chain records cannot be deleted; they
// belong to the throwaway account and are never listed anywhere.
//
// Run from apps/web so the workspace packages resolve:
//   node --env-file=.env.local scripts/probes/<name>.mjs

import { createHash, randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { DirectSubmissionAdapter, HissekiClient, networkDefaults } from "@hisseki/sdk";
import { Keypair, authorizeEntry, xdr } from "@hisseki/sdk/stellar";

export const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
export const NETWORK = process.env.HISSEKI_NETWORK ?? "testnet";
export const CONTRACT_ID =
  process.env.HISSEKI_CONTRACT_ID ?? "CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA";
const defaults = networkDefaults(NETWORK);
export const RPC_URL = process.env.HISSEKI_RPC_URL || defaults.rpcUrl;
export const PASSPHRASE = defaults.passphrase;

const results = [];

export function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

/** Prints the tally and sets the exit code. Call last. */
export function finish() {
  const failed = results.filter((result) => !result.ok).length;
  console.log(`${results.length - failed}/${results.length} checks passed`);
  process.exitCode = failed ? 1 : 0;
}

export function service() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function api(path, { method = "GET", body, headers } = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => null);
  return { status: response.status, body: json, code: json?.error?.code ?? null, headers: response.headers };
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function chunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

/** A valid 8×8 PNG with random pixels: a different file, and digest, on every call. */
export function randomPng() {
  const size = 8;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const rows = Buffer.concat(
    Array.from({ length: size }, () => Buffer.concat([Buffer.from([0]), randomBytes(size * 3)])),
  );
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A funded throwaway classic account and a client that signs and pays with it. */
export async function newArtist() {
  const keypair = Keypair.random();
  const funded = await fetch(`https://friendbot.stellar.org/?addr=${keypair.publicKey()}`);
  if (!funded.ok) throw new Error(`friendbot answered HTTP ${funded.status}`);
  const client = new HissekiClient({
    contractId: CONTRACT_ID,
    network: NETWORK,
    rpcUrl: RPC_URL,
    sourceAccount: keypair.publicKey(),
    signerSecret: keypair.secret(),
    relayer: new DirectSubmissionAdapter({
      signerSecret: keypair.secret(),
      rpcUrl: RPC_URL,
      networkPassphrase: PASSPHRASE,
    }),
    confirmationAttempts: 30,
  });
  return { keypair, address: keypair.publicKey(), client };
}

/** Signs a fresh proof of control (see src/lib/server/proof.ts). */
export async function proofFor(artist) {
  const challenge = await api(`/api/proof?address=${artist.address}`);
  if (challenge.status !== 200) throw new Error(`GET /api/proof answered ${challenge.status}`);
  const entry = xdr.SorobanAuthorizationEntry.fromXDR(challenge.body.entry, "base64");
  const signed = await authorizeEntry(entry, artist.keypair, challenge.body.validUntilLedger, PASSPHRASE);
  return signed.toXDR("base64");
}

/** Opens a work on-chain and registers the artist and the work off-chain. */
export async function openRegisteredWork(artist, slug = `probe-${Date.now().toString(36)}`) {
  await artist.client.openWork(artist.address, { workId: slug, medium: "digital" });
  const proof = await proofFor(artist);
  const registeredArtist = await api("/api/artists", {
    method: "POST",
    body: { address: artist.address, alias: "Server probe", proof },
  });
  if (registeredArtist.status > 201) throw new Error(`POST /api/artists answered ${registeredArtist.status}`);
  let registeredWork;
  // The server may read a node that has not seen the new ledger yet.
  for (let attempt = 0; attempt < 10; attempt += 1) {
    registeredWork = await api("/api/works", { method: "POST", body: { artist: artist.address, slug, proof } });
    if (registeredWork.code !== "work_not_on_chain") break;
    await sleep(1500);
  }
  if (registeredWork.status > 201) throw new Error(`POST /api/works answered ${registeredWork.status}`);
  return { slug, workId: `${artist.address}/${slug}`, proof };
}

/** Anchors one milestone whose capture is `png`. Returns its 0-based index. */
export async function recordMilestone(artist, work, png, label = "start") {
  const { challenge } = await artist.client.issueChallenge(work.workId, { caller: artist.address });
  const { milestone } = await artist.client.recordMilestone(work.workId, challenge.challengeId, [sha256(png)], label);
  return milestone.index;
}

export function uploadUrl(artist, work, milestoneIndex, bytes, proof = work.proof) {
  return api("/api/evidence/upload-url", {
    method: "POST",
    body: {
      artist: artist.address,
      slug: work.slug,
      kind: "milestone_capture",
      milestoneIndex,
      mimeType: "image/png",
      byteSize: bytes.length,
      proof,
    },
  });
}

/** Like `uploadUrl`, waiting out a server node that has not seen the milestone yet. */
export async function uploadUrlWhenAnchored(artist, work, milestoneIndex, bytes) {
  let ticket;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    ticket = await uploadUrl(artist, work, milestoneIndex, bytes);
    if (ticket.code !== "not_anchored_yet") break;
    await sleep(1500);
  }
  return ticket;
}

export async function putObject(ticket, bytes) {
  const response = await fetch(ticket.body.uploadUrl, {
    method: "PUT",
    headers: { "content-type": "image/png", "x-upsert": "false" },
    body: bytes,
  });
  if (!response.ok) throw new Error(`Storage answered HTTP ${response.status}`);
}

export function register(artist, work, milestoneIndex, storagePath) {
  return api("/api/evidence", {
    method: "POST",
    body: { artist: artist.address, slug: work.slug, kind: "milestone_capture", milestoneIndex, storagePath },
  });
}

export async function objectExists(storagePath) {
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/evidence/${storagePath}`,
    { method: "HEAD", cache: "no-store" },
  );
  return response.ok;
}

/** Deletes every off-chain row and stored object of this throwaway artist. */
export async function cleanup(artist) {
  const supabase = service();
  const leftovers = [];
  const { data: folders } = await supabase.storage.from("evidence").list(artist.address);
  for (const folder of folders ?? []) {
    const { data: files } = await supabase.storage.from("evidence").list(`${artist.address}/${folder.name}`);
    for (const file of files ?? []) leftovers.push(`${artist.address}/${folder.name}/${file.name}`);
  }
  if (leftovers.length > 0) await supabase.storage.from("evidence").remove(leftovers);
  // works cascade to evidence_files, timelapse_markers and upload_tickets.
  await supabase.from("works").delete().eq("artist_address", artist.address);
  await supabase.from("artists").delete().eq("address", artist.address);
  console.log(`cleanup: removed ${leftovers.length} object(s) and the rows of ${artist.address}`);
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
