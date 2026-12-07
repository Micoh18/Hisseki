"use server";

import { EVIDENCE_BUCKET, lookupOffchainWork, type EvidenceFile, type TimelapseMarker } from "@/lib/offchain";
import { serviceSupabase } from "@/lib/server/supabase";

/*
 * Read-only server functions for the studio. Everything returned here is
 * already public (the public page shows it); nothing is written.
 */

const ADDRESS_RE = /^[GC][A-Z2-7]{55}$/;
const IMAGE_MIME = /^image\//;

/** The display name the artist registered, to restore it on a new device. */
export async function loadArtistAlias(address: string): Promise<string | null> {
  if (!ADDRESS_RE.test(address)) return null;
  try {
    const { data } = await serviceSupabase().from("artists").select("alias").eq("address", address).maybeSingle();
    return data?.alias ?? null;
  } catch {
    return null;
  }
}

export interface WorkFiles {
  title: string | null;
  evidence: EvidenceFile[];
  markers: TimelapseMarker[];
}

/** Published files of one work, or null when the work is not registered off-chain. */
export async function loadWorkFiles(artist: string, slug: string): Promise<WorkFiles | null> {
  if (!ADDRESS_RE.test(artist) || !slug || slug.length > 64) return null;
  const result = await lookupOffchainWork(artist, slug);
  if (result.kind !== "found") return null;
  return { title: result.work.title, evidence: result.work.evidence, markers: result.work.markers };
}

/** slug → cover image URL: the final export, else the latest capture. */
export async function loadCovers(artist: string): Promise<Record<string, string>> {
  if (!ADDRESS_RE.test(artist)) return {};
  try {
    const supabase = serviceSupabase();
    const { data, error } = await supabase
      .from("works")
      .select("slug, evidence_files(kind, milestone_index, storage_path, mime_type)")
      .eq("artist_address", artist)
      .limit(200);
    if (error || !data) return {};
    const storage = supabase.storage.from(EVIDENCE_BUCKET);
    const covers: Record<string, string> = {};
    for (const work of data) {
      const images = work.evidence_files.filter((file) => IMAGE_MIME.test(file.mime_type));
      const finalExport = images.find((file) => file.kind === "final_export");
      const latestCapture = images
        .filter((file) => file.kind === "milestone_capture")
        .sort((a, b) => (b.milestone_index ?? 0) - (a.milestone_index ?? 0))[0];
      const pick = finalExport ?? latestCapture;
      if (pick) covers[work.slug] = storage.getPublicUrl(pick.storage_path).data.publicUrl;
    }
    return covers;
  } catch {
    return {};
  }
}
