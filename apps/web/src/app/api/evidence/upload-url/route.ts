import { EVIDENCE_BUCKET } from "@/lib/offchain";
import { evidencePath } from "@/lib/server/evidence";
import { json, readJsonObject, route } from "@/lib/server/http";
import { assertProofOfControl } from "@/lib/server/proof";
import { serviceSupabase } from "@/lib/server/supabase";
import {
  address,
  byteSizeFor,
  kind as parseKind,
  milestoneIndexFor,
  mimeTypeFor,
  proofString,
  slug,
} from "@/lib/server/validate";
import { requireWritableWork } from "@/lib/server/works";

/** Supabase Storage fixes signed upload tokens at 2 hours; it cannot be shortened per URL. */
const SIGNED_UPLOAD_TTL_SECONDS = 2 * 60 * 60;

/**
 * POST /api/evidence/upload-url { artist, slug, kind, milestoneIndex?, mimeType, byteSize, proof }
 * Returns a signed upload URL bound to one fresh object key. Upload the file
 * there (PUT with the file as the body, or `uploadToSignedUrl(storagePath, token, file)`),
 * then register it with POST /api/evidence.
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
  await requireWritableWork(artist, workSlug);

  const storagePath = evidencePath(artist, workSlug, evidenceKind, milestoneIndex, mimeType);
  const { data, error } = await serviceSupabase().storage.from(EVIDENCE_BUCKET).createSignedUploadUrl(storagePath);
  if (error) throw new Error(`signed upload URL failed: ${error.message}`);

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
