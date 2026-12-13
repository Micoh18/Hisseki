import type { NextRequest } from "next/server";
import type { VerificationTimeline } from "@hisseki/sdk";
import { lookupWork } from "@/lib/hisseki";
import { errorResponse, json, route } from "@/lib/server/http";
import { serviceSupabase } from "@/lib/server/supabase";
import { address } from "@/lib/server/validate";
import { RateLimiter, clientIp, envLimit, waitPhrase } from "@/lib/wallet/rate-limit";

/** Chain reads run with this much parallelism. */
const CHAIN_CONCURRENCY = 6;
const MAX_WORKS = 200;

// No proof is asked here (the list is public data), and one request can cost a
// database read plus MAX_WORKS chain reads. Per IP and per server instance,
// like the relay limits; the studio calls this once per visit to the list.
const limiter = new RateLimiter(envLimit("STUDIO_WORKS_PER_10_MIN", 120), 10 * 60 * 1000);

type ChainState =
  | { state: "found"; status: VerificationTimeline["status"]; milestoneCount: number; openedAt: number; lastMilestoneAt: number | null; sealedAt: number | null; spanSeconds: number }
  | { state: "not_found" }
  | { state: "unavailable" };

async function chainState(artist: string, slug: string): Promise<ChainState> {
  try {
    const result = await lookupWork(artist, slug);
    if (result.kind !== "found") return { state: "not_found" };
    const { timeline } = result;
    return {
      state: "found",
      status: timeline.status,
      milestoneCount: timeline.milestoneCount,
      openedAt: timeline.work.openedAt,
      lastMilestoneAt: timeline.milestones.at(-1)?.timestamp ?? null,
      sealedAt: timeline.seal?.sealedAt ?? null,
      spanSeconds: timeline.spanSeconds,
    };
  } catch {
    return { state: "unavailable" };
  }
}

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * GET /api/studio/works?artist=G…|C…
 * The artist's registered works, newest first, each merged with its on-chain
 * status. Works opened on-chain but never registered here are not listed:
 * the contract cannot be enumerated by artist.
 *
 * 429 rate_limited (with Retry-After) over the per-IP limit.
 */
export const GET = route("GET /api/studio/works", async (request: NextRequest) => {
  const wait = limiter.take(clientIp(request.headers));
  if (wait > 0) {
    return errorResponse(429, "rate_limited", `Too many requests from this connection. Try again in ${waitPhrase(wait)}.`, {
      "retry-after": String(wait),
    });
  }
  const artist = address(request.nextUrl.searchParams.get("artist"), "artist");

  const { data, error } = await serviceSupabase()
    .from("works")
    .select("slug, title, medium, moderation_state, created_at, evidence_files(kind, milestone_index), timelapse_markers(id)")
    .eq("artist_address", artist)
    .order("created_at", { ascending: false })
    .limit(MAX_WORKS);
  if (error) throw new Error(`works read failed: ${error.message}`);

  const chain = await mapLimited(data, CHAIN_CONCURRENCY, (row) => chainState(artist, row.slug));

  return json({
    works: data.map((row, i) => ({
      artist,
      slug: row.slug,
      title: row.title,
      medium: row.medium,
      moderation: row.moderation_state,
      createdAt: row.created_at,
      evidence: {
        captures: row.evidence_files
          .filter((file) => file.kind === "milestone_capture")
          .map((file) => file.milestone_index)
          .sort((a, b) => (a ?? 0) - (b ?? 0)),
        finalExport: row.evidence_files.some((file) => file.kind === "final_export"),
        timelapse: row.evidence_files.some((file) => file.kind === "timelapse"),
      },
      markerCount: row.timelapse_markers.length,
      chain: chain[i],
    })),
  });
});
