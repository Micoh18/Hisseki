import { checkEvidenceHash } from "./offchain";
import { applyFileChecks, type VerificationView } from "./verification-view";

/**
 * Re-hashes every published image of a work (milestone captures and the final
 * export) against the digest anchored on Stellar, and applies the results to
 * the view. Server only: it downloads the files.
 *
 * The timelapse is not re-hashed here (up to 200 MB); the page labels it as
 * anchored, never as verified.
 */
export async function checkViewFiles(view: VerificationView): Promise<VerificationView> {
  const checks = await Promise.all(
    view.entries.map((entry) => (entry.image ? checkEvidenceHash(entry.image.url, entry.hashes[0]!.sha256) : null)),
  );
  return applyFileChecks(view, checks);
}
