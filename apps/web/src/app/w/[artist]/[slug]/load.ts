import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { lookupWork } from "@/lib/hisseki";
import { lookupOffchainWork } from "@/lib/offchain";
import { checkViewFiles } from "@/lib/verification-checks";
import { buildVerificationView, type VerificationView } from "@/lib/verification-view";
import { workTag } from "@/lib/work-tag";

export type Params = { artist: string; slug: string };

/**
 * Sample params for `generateStaticParams` (Cache Components needs at least
 * one). This is the sealed end-to-end work on the testnet deployment; it is
 * prerendered at build time. On another network it is simply a 404 page.
 */
export const SAMPLE_WORK: Params = {
  artist: "GDFFZX5TIO44HXSWTZ2TT2BF3M7VHNL4M3NV5Q6BZWAG4LLYYPE6OYBO",
  slug: "e2e-check",
};

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function readParams(params: Promise<Params>): Promise<Params> {
  const raw = await params;
  return { artist: decodeSegment(raw.artist), slug: decodeSegment(raw.slug) };
}

/**
 * Chain + off-chain read for the public page, or null when the work does not
 * exist publicly.
 *
 * It is cached ("minutes": revalidated every minute, never served older than
 * an hour) so that the page awaits it *before* the response starts: with Cache
 * Components a params value first seen at request time is prerendered on that
 * request, and a `notFound()` thrown during that prerender keeps its 404
 * status. A shorter profile would turn this into a request-time hole and the
 * status would fall back to 200. RPC failures throw and are not cached.
 *
 * Every route that writes (the relay and the off-chain API) calls
 * `refreshPublicWork`, so a new milestone or the seal shows on the next visit.
 */
async function readVerification(artist: string, slug: string): Promise<VerificationView | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(workTag(artist, slug));

  const [chain, offchain] = await Promise.all([lookupWork(artist, slug), lookupOffchainWork(artist, slug)]);
  if (chain.kind !== "found") return null;
  if (offchain.kind === "found" && offchain.work.moderation === "hidden") return null;
  // Every published file is re-hashed before the page renders, so a mismatch can
  // be shown at the top and a mismatching file is never used as the artwork.
  return checkViewFiles(buildVerificationView(chain.timeline, artist, slug, offchain));
}

/** Same as `readVerification`, but answers 404 for missing, invalid or hidden works. */
export async function loadVerification(artist: string, slug: string): Promise<VerificationView> {
  const view = await readVerification(artist, slug);
  if (!view) notFound();
  return view;
}

export function publicPath(artist: string, slug: string): string {
  return `/w/${artist}/${encodeURIComponent(slug)}`;
}
