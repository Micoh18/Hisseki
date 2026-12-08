import { EVIDENCE_BUCKET } from "@/lib/offchain";
import {
  anchoredDigests,
  deleteUnlessRegistered,
  digestStoredObject,
  parseEvidencePath,
} from "@/lib/server/evidence";
import { ApiError, json, readJsonObject, route } from "@/lib/server/http";
import { serviceSupabase } from "@/lib/server/supabase";
import { uploadTicketState } from "@/lib/server/uploads";
import type { Database } from "@/lib/server/database.types";
import {
  KIND_RULES,
  address,
  kind as parseKind,
  milestoneIndexFor,
  optionalDimension,
  slug,
} from "@/lib/server/validate";
import { requireChainWork, requireWritableWork } from "@/lib/server/works";
import { refreshPublicWork } from "@/lib/work-tag";

/** Hashing a 200 MB timelapse streamed from Storage. */
export const maxDuration = 120;

type EvidenceRow = Database["public"]["Tables"]["evidence_files"]["Row"];

function present(row: EvidenceRow) {
  const supabase = serviceSupabase();
  return {
    kind: row.kind,
    milestoneIndex: row.milestone_index,
    sha256: row.sha256,
    storagePath: row.storage_path,
    url: supabase.storage.from(EVIDENCE_BUCKET).getPublicUrl(row.storage_path).data.publicUrl,
    mimeType: row.mime_type,
    byteSize: row.byte_size,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
  };
}

/**
 * Deletes the uploaded object, then fails. Nothing unverified stays in the
 * public bucket, and nothing registered is ever deleted: a concurrent request
 * may have registered this very path since this one last looked.
 */
async function reject(path: string, status: number, code: string, message: string): Promise<never> {
  await deleteUnlessRegistered(path);
  throw new ApiError(status, code, message);
}

/**
 * POST /api/evidence { artist, slug, kind, milestoneIndex?, storagePath, width?, height? }
 *
 * Registers an uploaded file only if its SHA-256 equals a digest anchored on
 * Stellar for that slot. No `proof`: the chain is the authorization. The
 * server streams the stored bytes through SHA-256; the client-declared hash,
 * type and size are never trusted.
 *
 * 201 registered · 200 already registered (same path) · 404 object missing ·
 * 409 not anchored yet / slot taken / work not registered · 409 upload_expired
 * (the path's upload URL was issued too long ago, or not by this server; the
 * orphan sweep owns such objects, see lib/server/uploads.ts) · 413 too large ·
 * 415 not an accepted image/video · 422 bytes do not match the chain.
 */
export const POST = route("POST /api/evidence", async (request: Request) => {
  const body = await readJsonObject(request);
  const artist = address(body.artist, "artist");
  const workSlug = slug(body.slug);
  const evidenceKind = parseKind(body.kind);
  const milestoneIndex = milestoneIndexFor(evidenceKind, body.milestoneIndex);
  const { path, declaredMime } = parseEvidencePath(body.storagePath, artist, workSlug, evidenceKind, milestoneIndex);
  const width = optionalDimension(body.width, "width");
  const height = optionalDimension(body.height, "height");

  const work = await requireWritableWork(artist, workSlug);
  const supabase = serviceSupabase();

  // Retried registration of the same object: idempotent.
  const { data: samePath, error: samePathError } = await supabase
    .from("evidence_files")
    .select("*")
    .eq("storage_path", path)
    .maybeSingle();
  if (samePathError) throw new Error(`evidence read failed: ${samePathError.message}`);
  if (samePath) return json({ evidence: present(samePath) }, 200);

  let slotQuery = supabase.from("evidence_files").select("*").eq("work_id", work.id).eq("kind", evidenceKind);
  slotQuery = milestoneIndex === null ? slotQuery : slotQuery.eq("milestone_index", milestoneIndex);
  const { data: slot, error: slotError } = await slotQuery.maybeSingle();
  if (slotError) throw new Error(`evidence read failed: ${slotError.message}`);
  if (slot) {
    // Registered by a concurrent request between the two reads: same answer as above.
    if (slot.storage_path === path) return json({ evidence: present(slot) }, 200);
    return reject(path, 409, "already_registered", "A file is already registered for this slot.");
  }

  // Past the registration window the orphan sweep may delete the object at any
  // moment, so it is no longer registered. Not deleted here: the sweep does it.
  if ((await uploadTicketState(path)) !== "open") {
    throw new ApiError(
      409,
      "upload_expired",
      "This upload is no longer accepted. Ask for a new upload URL and upload the file again.",
    );
  }

  const timeline = await requireChainWork(artist, workSlug);
  const anchor = anchoredDigests(timeline, evidenceKind, milestoneIndex);
  if (anchor.kind === "not_yet") {
    // Keep the object: the chain may simply lag. Retry once the call is confirmed.
    throw new ApiError(409, "not_anchored_yet", anchor.reason);
  }
  if (anchor.digests.length === 0) {
    return reject(path, 422, "not_anchored", "The seal anchors no timelapse for this work.");
  }

  const rule = KIND_RULES[evidenceKind];
  const result = await digestStoredObject(path, rule.maxBytes);
  if (result.kind === "missing") {
    throw new ApiError(404, "object_missing", "Nothing was uploaded at storagePath. Upload the file first.");
  }
  if (result.kind === "too_large") {
    return reject(path, 413, "file_too_large", `${evidenceKind} files must be at most ${rule.maxBytes / 1024 / 1024} MB.`);
  }
  const { digest } = result;
  if (!digest.mimeType || !(rule.mimeTypes as readonly string[]).includes(digest.mimeType)) {
    return reject(path, 415, "unsupported_file", `The uploaded bytes are not one of ${rule.mimeTypes.join(", ")}.`);
  }
  if (digest.mimeType !== declaredMime) {
    return reject(path, 415, "unsupported_file", `The uploaded bytes are ${digest.mimeType}, not ${declaredMime}.`);
  }
  if (!anchor.digests.includes(digest.sha256)) {
    return reject(
      path,
      422,
      "hash_mismatch",
      `The uploaded file hashes to ${digest.sha256}, which is not the fingerprint anchored on Stellar for this slot.`,
    );
  }

  const { data, error } = await supabase
    .from("evidence_files")
    .insert({
      work_id: work.id,
      kind: evidenceKind,
      milestone_index: milestoneIndex,
      sha256: digest.sha256,
      storage_path: path,
      mime_type: digest.mimeType,
      byte_size: digest.byteSize,
      width: digest.dimensions?.width ?? width,
      height: digest.dimensions?.height ?? height,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") {
      const { data: raced, error: racedError } = await supabase
        .from("evidence_files")
        .select("*")
        .eq("storage_path", path)
        .maybeSingle();
      // Not knowing who won is not a reason to delete: the winner may be this path.
      if (racedError) throw new Error(`evidence read failed: ${racedError.message}`);
      if (raced) return json({ evidence: present(raced) }, 200);
      return reject(path, 409, "already_registered", "A file is already registered for this slot.");
    }
    throw new Error(`evidence insert failed: ${error.message}`);
  }
  refreshPublicWork(artist, workSlug);
  return json({ evidence: present(data) }, 201);
});
