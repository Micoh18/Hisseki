import { connection } from "next/server";
import { cache } from "react";
import { demoEnv } from "@/lib/env";
import { lookupWork } from "@/lib/hisseki";
import { lookupOffchainWork } from "@/lib/offchain";
import { checkViewFiles } from "@/lib/verification-checks";
import { buildVerificationView, type VerificationView } from "@/lib/verification-view";

export type DemoWork =
  | { kind: "unconfigured" }
  | { kind: "not_found"; artist: string; slug: string }
  | { kind: "error"; artist: string; slug: string }
  | { kind: "found"; view: VerificationView; path: string };

export function workPath(artist: string, slug: string): string {
  return `/w/${artist}/${encodeURIComponent(slug)}`;
}

/** Link to the demo work's public page, or null when NEXT_PUBLIC_DEMO_WORK is unset. */
export function demoWorkHref(): string | null {
  const { work } = demoEnv();
  return work ? workPath(work.artist, work.slug) : null;
}

/**
 * Reads the demo work from Stellar at request time (never at build time), so
 * the numbers on the landing and /compare are always the chain's. Deduplicated
 * per request: several landing sections can await it.
 */
export const loadDemoWork = cache(async (): Promise<DemoWork> => {
  const { work } = demoEnv();
  if (!work) return { kind: "unconfigured" };
  await connection();

  const { artist, slug } = work;
  try {
    const [chain, offchain] = await Promise.all([
      lookupWork(artist, slug),
      // Titles and files are optional: an off-chain outage must not hide the on-chain record.
      lookupOffchainWork(artist, slug).catch(() => ({ kind: "unconfigured" }) as const),
    ]);
    if (chain.kind !== "found") return { kind: "not_found", artist, slug };
    if (offchain.kind === "found" && offchain.work.moderation === "hidden") return { kind: "not_found", artist, slug };
    const view = await checkViewFiles(buildVerificationView(chain.timeline, artist, slug, offchain));
    return { kind: "found", view, path: workPath(artist, slug) };
  } catch (error) {
    console.error("Demo work read failed", error instanceof Error ? error.message : error);
    return { kind: "error", artist, slug };
  }
});
