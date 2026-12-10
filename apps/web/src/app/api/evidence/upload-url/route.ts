import { EVIDENCE_BUCKET } from "@/lib/offchain";
import { anchoredDigests, evidencePath } from "@/lib/server/evidence";
import { ApiError, json, readJsonObject, route } from "@/lib/server/http";
import { assertProofOfControl } from "@/lib/server/proof";
import { serviceSupabase } from "@/lib/server/supabase";
import {
  MAX_OPEN_UPLOADS_PER_WORK,
  SIGNED_UPLOAD_TTL_SECONDS,
  claimUploadTicket,
  releaseUploadTicket,
  sweepOrphans,
} from "@/lib/server/uploads";
import {
  address,
  byteSizeFor,
  kind as parseKind,
  milestoneIndexFor,
  mimeTypeFor,
  proofString,
  slug,
  storageSlug,
} from "@/lib/server/validate";
import { requireChainWork, requireWritableWork } from "@/lib/server/works";

/**
 * POST /api/evidence/upload-url { artist, slug, kind, milestoneIndex?, mimeType, byteSize, proof }
 * Returns a signed upload URL bound to one fresh object key. Upload the file
 * there (PUT with the file as the body, or `uploadToSignedUrl(storagePath, token, file)`),
 * then register it with POST /api/evidence.
 *
 * The bucket is public and the URL cannot enforce what is uploaded, so a URL
 * is issued only where a verified file can follow (see lib/server/uploads.ts):
 * 409 already_registered · 409 not_anchored_yet (the slot has no digest on
 * Stellar yet; anchor it first, or retry while the chain catches up) ·
 * 422 not_anchored (the seal anchors no timelapse) · 429 upload_limit (too
 * many unfinished uploads for this work).
 */
export const POST = route("POST /api/evidence/upload-url", async (request: Request) => {
  const body = await readJsonObject(request);
  const artist = address(body.artist, "artist");
  const workSlug = slug(body.slug);
  const evidenceKind = parseKind(body.kind);
  const milestoneIndex = milestoneIndexFor(evidenceKind, body.milestoneIndex);
  const mimeType = mimeTypeFor(evidenceKind, body.mimeType);
  const byteSize = byteSizeFor(evidenceKind, body.byteSize);
  await assertProofOfControl(artist, proofString(body.proof));
  const work = await requireWritableWork(artist, workSlug);
  const supabase = serviceSupabase();

  let slotQuery = supabase.from("evidence_files").select("id").eq("work_id", work.id).eq("kind", evidenceKind);
  slotQuery = milestoneIndex === null ? slotQuery : slotQuery.eq("milestone_index", milestoneIndex);
  const { data: slot, error: slotError } = await slotQuery.maybeSingle();
  if (slotError) throw new Error(`evidence read failed: ${slotError.message}`);
  if (slot) throw new ApiError(409, "already_registered", "A file is already registered for this slot.");

  const anchor = anchoredDigests(await requireChainWork(artist, workSlug), evidenceKind, milestoneIndex);
  if (anchor.kind === "not_yet") throw new ApiError(409, "not_anchored_yet", anchor.reason);
  if (anchor.digests.length === 0) {
    throw new ApiError(422, "not_anchored", "The seal anchors no timelapse for this work.");
  }

  // Clear this work's leftovers first. Best effort: a failed sweep must not block an upload.
  try {
    await sweepOrphans({ workId: work.id, prefix: `${artist}/${storageSlug(workSlug)}/` });
  } catch (error) {
    console.error("[api] orphan sweep failed:", error instanceof Error ? error.message : error);
  }

  const storagePath = evidencePath(artist, workSlug, evidenceKind, milestoneIndex, mimeType);
  if ((await claimUploadTicket(work.id, storagePath)) === "limit") {
    throw new ApiError(
      429,
      "upload_limit",
      `This work already has ${MAX_OPEN_UPLOADS_PER_WORK} unfinished uploads. Finish one, or wait for them to expire (2 hours).`,
    );
  }
  const { data, error } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUploadUrl(storagePath);
  if (error) {
    await releaseUploadTicket(storagePath);
    throw new Error(`signed upload URL failed: ${error.message}`);
  }

  return json(
    {
      uploadUrl: data.signedUrl,
      token: data.token,
      storagePath,
      bucket: EVIDENCE_BUCKET,
      mimeType,
      byteSize,
      expiresAt: new Date(Date.now() + SIGNED_UPLOAD_TTL_SECONDS * 1000).toISOString(),
    },
    201,
  );
});
