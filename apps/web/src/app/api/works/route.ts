import { ApiError, json, readJsonObject, route } from "@/lib/server/http";
import { assertProofOfControl } from "@/lib/server/proof";
import { serviceSupabase } from "@/lib/server/supabase";
import { address, optionalTitle, proofString, slug } from "@/lib/server/validate";
import { findWorkRow, requireChainWork, type WorkRow } from "@/lib/server/works";
import { refreshPublicWork } from "@/lib/work-tag";

function present(row: WorkRow) {
  return {
    artist: row.artist_address,
    slug: row.slug,
    title: row.title,
    medium: row.medium,
    moderation: row.moderation_state,
    createdAt: row.created_at,
  };
}

/**
 * POST /api/works { artist, slug, title?, proof }
 * Registers an on-chain work in the off-chain store. 201 when created; 200
 * when it already existed (the title is updated when one is sent).
 */
export const POST = route("POST /api/works", async (request: Request) => {
  const body = await readJsonObject(request);
  const artist = address(body.artist, "artist");
  const workSlug = slug(body.slug);
  const title = optionalTitle(body.title);
  await assertProofOfControl(artist, proofString(body.proof));

  const timeline = await requireChainWork(artist, workSlug);
  const supabase = serviceSupabase();

  const { data: artistRow, error: artistError } = await supabase
    .from("artists")
    .select("address")
    .eq("address", artist)
    .maybeSingle();
  if (artistError) throw new Error(`artists read failed: ${artistError.message}`);
  if (!artistRow) {
    throw new ApiError(409, "artist_not_registered", "Register the artist with POST /api/artists first.");
  }

  const existing = await findWorkRow(artist, workSlug);
  if (existing) {
    if (existing.moderation_state === "hidden") {
      throw new ApiError(403, "work_hidden", "This work was hidden by moderation and cannot be changed.");
    }
    if (title === null || title === existing.title) return json({ work: present(existing) }, 200);
    const { data, error } = await supabase.from("works").update({ title }).eq("id", existing.id).select("*").single();
    if (error) throw new Error(`works update failed: ${error.message}`);
    refreshPublicWork(artist, workSlug);
    return json({ work: present(data) }, 200);
  }

  const { data, error } = await supabase
    .from("works")
    .insert({ artist_address: artist, slug: workSlug, title, medium: timeline.work.medium })
    .select("*")
    .single();
  if (error) {
    // Two concurrent registrations: the unique (artist_address, slug) key keeps one.
    if (error.code === "23505") {
      const row = await findWorkRow(artist, workSlug);
      if (row) return json({ work: present(row) }, 200);
    }
    throw new Error(`works insert failed: ${error.message}`);
  }
  refreshPublicWork(artist, workSlug);
  return json({ work: present(data) }, 201);
});
