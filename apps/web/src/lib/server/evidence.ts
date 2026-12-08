import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { VerificationTimeline } from "@hisseki/sdk";
import { EVIDENCE_BUCKET } from "../offchain";
import { ApiError } from "./http";
import { serviceSupabase } from "./supabase";
import {
  EXTENSION,
  KIND_RULES,
  storageSlug,
  type EvidenceMimeType,
  type RegistrableKind,
} from "./validate";

/**
 * Object key inside the `evidence` bucket:
 * `<artist>/<slug>/<kind>[-<index>]-<random>.<ext>`.
 * The random part makes every signed upload URL single-use: the URL is bound
 * to this exact key and uploads never overwrite (no upsert).
 */
export function evidencePath(
  artist: string,
  slug: string,
  kind: RegistrableKind,
  milestoneIndex: number | null,
  mimeType: EvidenceMimeType,
): string {
  const label = milestoneIndex === null ? kind : `${kind}-${milestoneIndex}`;
  return `${artist}/${storageSlug(slug)}/${label}-${randomBytes(12).toString("hex")}.${EXTENSION[mimeType]}`;
}

const EXT_TO_MIME = Object.fromEntries(Object.entries(EXTENSION).map(([mime, ext]) => [ext, mime])) as Record<
  string,
  EvidenceMimeType
>;

/** Checks that `storagePath` is a key this server could have issued for exactly this work/kind/index. */
export function parseEvidencePath(
  storagePath: unknown,
  artist: string,
  slug: string,
  kind: RegistrableKind,
  milestoneIndex: number | null,
): { path: string; declaredMime: EvidenceMimeType } {
  if (typeof storagePath !== "string" || storagePath.length > 300) {
    throw new ApiError(400, "invalid_input", "storagePath: must be the path returned by /api/evidence/upload-url.");
  }
  const label = milestoneIndex === null ? kind : `${kind}-${milestoneIndex}`;
  const prefix = `${artist}/${storageSlug(slug)}/${label}-`;
  const rest = storagePath.startsWith(prefix) ? storagePath.slice(prefix.length) : "";
  const match = /^[0-9a-f]{24}\.([a-z0-9]+)$/.exec(rest);
  const declaredMime = match ? EXT_TO_MIME[match[1]] : undefined;
  if (!match || !declaredMime || !(KIND_RULES[kind].mimeTypes as readonly string[]).includes(declaredMime)) {
    throw new ApiError(
      400,
      "invalid_input",
      "storagePath: does not match this artist, slug, kind and milestone. Use the path returned by /api/evidence/upload-url.",
    );
  }
  return { path: storagePath, declaredMime };
}

/** Identifies the file type from its first bytes. The client-declared type is never trusted. */
export function sniffMime(head: Uint8Array): EvidenceMimeType | null {
  const at = (offset: number, bytes: number[]) => bytes.every((b, i) => head[offset + i] === b);
  const ascii = (offset: number, text: string) => at(offset, [...text].map((c) => c.charCodeAt(0)));
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (at(0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  if (at(0, [0x49, 0x49, 0x2a, 0x00]) || at(0, [0x4d, 0x4d, 0x00, 0x2a])) return "image/tiff";
  if (ascii(4, "ftyp")) return ascii(8, "qt  ") ? "video/quicktime" : "video/mp4";
  return null;
}

/** Reads width/height from a PNG IHDR chunk. Other formats keep the client-supplied hint. */
function pngDimensions(head: Uint8Array): { width: number; height: number } | null {
  if (head.length < 24) return null;
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

export interface StoredObjectDigest {
  sha256: string;
  byteSize: number;
  mimeType: EvidenceMimeType | null;
  dimensions: { width: number; height: number } | null;
}

export type DigestResult = { kind: "ok"; digest: StoredObjectDigest } | { kind: "missing" } | { kind: "too_large" };

/**
 * Streams the stored object through SHA-256 without buffering it: a 200 MB
 * timelapse costs one chunk of memory. Stops (and reports `too_large`) as soon
 * as the byte count passes `maxBytes`.
 */
export async function digestStoredObject(path: string, maxBytes: number): Promise<DigestResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new ApiError(503, "offchain_unconfigured", "The off-chain store is not configured.");

  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`${url}/storage/v1/object/authenticated/${EVIDENCE_BUCKET}/${encoded}`, {
    headers: { authorization: `Bearer ${key}`, apikey: key },
    cache: "no-store",
  });
  if (response.status === 400 || response.status === 404) {
    await response.body?.cancel();
    return { kind: "missing" };
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Storage download failed with HTTP ${response.status}`);
  }

  const hash = createHash("sha256");
  const head = new Uint8Array(32);
  let headLength = 0;
  let byteSize = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    byteSize += value.byteLength;
    if (byteSize > maxBytes) {
      await reader.cancel();
      return { kind: "too_large" };
    }
    if (headLength < head.length) {
      const take = value.subarray(0, head.length - headLength);
      head.set(take, headLength);
      headLength += take.byteLength;
    }
    hash.update(value);
  }
  if (byteSize === 0) return { kind: "missing" };

  const sniffed = sniffMime(head.subarray(0, headLength));
  return {
    kind: "ok",
    digest: {
      sha256: hash.digest("hex"),
      byteSize,
      mimeType: sniffed,
      dimensions: sniffed === "image/png" ? pngDimensions(head.subarray(0, headLength)) : null,
    },
  };
}

/**
 * Best-effort delete of an uploaded object that failed verification. It never
 * deletes an object an evidence row points at, and when that cannot be read it
 * deletes nothing. A leftover is caught by the orphan sweep.
 *
 * The check and the delete are two calls. That is safe here because every
 * caller rejects for a reason that holds for the stored bytes themselves
 * (wrong type, too large, digest not anchored) or for a slot taken by another
 * path, so no concurrent request can register this path in between.
 */
export async function deleteUnlessRegistered(path: string): Promise<void> {
  const supabase = serviceSupabase();
  const { data, error: readError } = await supabase
    .from("evidence_files")
    .select("id")
    .eq("storage_path", path)
    .maybeSingle();
  if (readError) {
    console.error("[api] evidence delete skipped, registration unknown:", readError.message);
    return;
  }
  if (data) return;
  const { error } = await supabase.storage.from(EVIDENCE_BUCKET).remove([path]);
  if (error) console.error("[api] evidence delete failed:", error.message);
}

export type AnchorLookup = { kind: "anchored"; digests: string[] } | { kind: "not_yet"; reason: string };

/**
 * The digests Stellar holds for this slot. Only these can authorize a file:
 * `milestones[i].evidenceHashes`, `seal.finalExportHash`, `seal.timelapseHash`.
 */
export function anchoredDigests(
  timeline: VerificationTimeline,
  kind: RegistrableKind,
  milestoneIndex: number | null,
): AnchorLookup {
  switch (kind) {
    case "milestone_capture": {
      const milestone = timeline.milestones.find((m) => m.index === milestoneIndex);
      if (!milestone) {
        return { kind: "not_yet", reason: `Milestone M${(milestoneIndex ?? 0) + 1} is not recorded on Stellar yet.` };
      }
      return { kind: "anchored", digests: milestone.evidenceHashes.map((h) => h.toLowerCase()) };
    }
    case "final_export":
      if (!timeline.seal) return { kind: "not_yet", reason: "The work is not sealed on Stellar yet." };
      return { kind: "anchored", digests: [timeline.seal.finalExportHash.toLowerCase()] };
    case "timelapse":
      if (!timeline.seal) return { kind: "not_yet", reason: "The work is not sealed on Stellar yet." };
      if (!timeline.seal.timelapseHash) {
        return { kind: "anchored", digests: [] };
      }
      return { kind: "anchored", digests: [timeline.seal.timelapseHash.toLowerCase()] };
  }
}
