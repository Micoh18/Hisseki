import "server-only";
import type { VerificationTimeline } from "@hisseki/sdk";
import { lookupWork } from "../hisseki";
import type { Database } from "./database.types";
import { ApiError } from "./http";
import { serviceSupabase } from "./supabase";

export type WorkRow = Database["public"]["Tables"]["works"]["Row"];

/** Reads the on-chain record. 404 when the contract has no such work. */
export async function requireChainWork(artist: string, slug: string): Promise<VerificationTimeline> {
  let result: Awaited<ReturnType<typeof lookupWork>>;
  try {
    result = await lookupWork(artist, slug);
  } catch (error) {
    console.error("[api] chain read failed:", error instanceof Error ? error.message : error);
    throw new ApiError(502, "chain_unavailable", "Could not read the work from Stellar. Try again.");
  }
  if (result.kind === "invalid") throw new ApiError(400, "invalid_input", "artist/slug is not a valid work id.");
  if (result.kind === "not_found") {
    throw new ApiError(404, "work_not_on_chain", "This work does not exist on Stellar. Open it on-chain first.");
  }
  return result.timeline;
}

export async function findWorkRow(artist: string, slug: string): Promise<WorkRow | null> {
  const { data, error } = await serviceSupabase()
    .from("works")
    .select("*")
    .eq("artist_address", artist)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`works read failed: ${error.message}`);
  return data;
}

/** The registered work, refusing hidden ones (moderation removed their evidence). */
export async function requireWritableWork(artist: string, slug: string): Promise<WorkRow> {
  const row = await findWorkRow(artist, slug);
  if (!row) {
    throw new ApiError(409, "work_not_registered", "Register the work with POST /api/works first.");
  }
  if (row.moderation_state === "hidden") {
    throw new ApiError(403, "work_hidden", "This work was hidden by moderation and cannot be changed.");
  }
  return row;
}
