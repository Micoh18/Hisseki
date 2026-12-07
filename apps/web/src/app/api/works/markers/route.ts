import { ApiError, json, readJsonObject, route } from "@/lib/server/http";
import { assertProofOfControl } from "@/lib/server/proof";
import { serviceSupabase } from "@/lib/server/supabase";
import { MAX_MILESTONE_INDEX, address, proofString, slug } from "@/lib/server/validate";
import { requireChainWork, requireWritableWork } from "@/lib/server/works";
import { refreshPublicWork } from "@/lib/work-tag";

/** numeric(10, 3) in the schema. */
const MAX_AT_SECONDS = 9_999_999.999;
/** 64 milestones plus the closing challenge. */
const MAX_MARKERS = MAX_MILESTONE_INDEX + 2;

interface Marker {
  milestoneIndex: number | null;
  atSeconds: number;
}

function parseMarkers(value: unknown): Marker[] {
  if (!Array.isArray(value) || value.length > MAX_MARKERS) {
    throw new ApiError(400, "invalid_input", `markers: must be an array of at most ${MAX_MARKERS} items.`);
  }
  const seen = new Set<number | null>();
  return value.map((item, i) => {
    if (typeof item !== "object" || item === null) {
      throw new ApiError(400, "invalid_input", `markers[${i}]: must be an object.`);
    }
    const { milestoneIndex, atSeconds } = item as Record<string, unknown>;
    if (
      milestoneIndex !== null &&
      (typeof milestoneIndex !== "number" ||
        !Number.isInteger(milestoneIndex) ||
        milestoneIndex < 0 ||
        milestoneIndex > MAX_MILESTONE_INDEX)
    ) {
      throw new ApiError(
        400,
        "invalid_input",
        `markers[${i}].milestoneIndex: must be null (closing challenge) or 0 to ${MAX_MILESTONE_INDEX}.`,
      );
    }
    if (typeof atSeconds !== "number" || !Number.isFinite(atSeconds) || atSeconds < 0 || atSeconds > MAX_AT_SECONDS) {
      throw new ApiError(400, "invalid_input", `markers[${i}].atSeconds: must be a number from 0 to ${MAX_AT_SECONDS}.`);
    }
    if (seen.has(milestoneIndex)) {
      throw new ApiError(400, "invalid_input", `markers[${i}]: duplicate milestoneIndex.`);
    }
    seen.add(milestoneIndex);
    return { milestoneIndex, atSeconds: Math.round(atSeconds * 1000) / 1000 };
  });
}

/**
 * PUT /api/works/markers { artist, slug, markers: [{ milestoneIndex | null, atSeconds }], proof }
 * Replaces the work's timelapse markers atomically. Each milestoneIndex must
 * exist on Stellar; null marks the closing (seal) challenge.
 */
export const PUT = route("PUT /api/works/markers", async (request: Request) => {
  const body = await readJsonObject(request);
  const artist = address(body.artist, "artist");
  const workSlug = slug(body.slug);
  const markers = parseMarkers(body.markers);
  await assertProofOfControl(artist, proofString(body.proof));
  const work = await requireWritableWork(artist, workSlug);

  const timeline = await requireChainWork(artist, workSlug);
  const onChain = new Set(timeline.milestones.map((m) => m.index));
  for (const marker of markers) {
    if (marker.milestoneIndex !== null && !onChain.has(marker.milestoneIndex)) {
      throw new ApiError(
        422,
        "milestone_not_on_chain",
        `Milestone M${marker.milestoneIndex + 1} is not recorded on Stellar.`,
      );
    }
  }

  const { data, error } = await serviceSupabase().rpc("replace_timelapse_markers", {
    p_work_id: work.id,
    p_markers: markers.map((m) => ({ milestone_index: m.milestoneIndex, at_seconds: m.atSeconds })),
  });
  if (error) throw new Error(`markers replace failed: ${error.message}`);
  refreshPublicWork(artist, workSlug);

  return json({
    markers: data
      .map((row) => ({ milestoneIndex: row.milestone_index, atSeconds: Number(row.at_seconds) }))
      .sort((a, b) => a.atSeconds - b.atSeconds),
  });
});
