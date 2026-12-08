import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cacheLife } from "next/cache";
import { supabaseEnv } from "./env";
import type { Database } from "./server/database.types";

export const EVIDENCE_BUCKET = "evidence";

export type ModerationState = Database["public"]["Enums"]["moderation_state"];
export type EvidenceKind = Database["public"]["Enums"]["evidence_kind"];

export interface EvidenceFile {
  kind: EvidenceKind;
  milestoneIndex: number | null;
  sha256: string;
  url: string;
  mimeType: string;
  byteSize: number;
  width: number | null;
  height: number | null;
}

export interface TimelapseMarker {
  /** 0-based on-chain milestone index, or null for the closing challenge. */
  milestoneIndex: number | null;
  atSeconds: number;
}

export interface OffchainWork {
  title: string | null;
  artistAlias: string | null;
  artistHandle: string | null;
  moderation: ModerationState;
  evidence: EvidenceFile[];
  markers: TimelapseMarker[];
}

/**
 * Result of reading the off-chain half of a work.
 * - `unconfigured`: Supabase is not provisioned yet; show on-chain data only.
 * - `missing`: the database has no row for this work (or it is hidden by RLS).
 */
export type OffchainLookup =
  | { kind: "unconfigured" }
  | { kind: "missing" }
  | { kind: "found"; work: OffchainWork };

let anonClient: SupabaseClient<Database> | undefined;

function readClient(): SupabaseClient<Database> | null {
  const env = supabaseEnv();
  if (!env) return null;
  anonClient ??= createClient<Database>(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return anonClient;
}

export async function lookupOffchainWork(artist: string, slug: string): Promise<OffchainLookup> {
  const supabase = readClient();
  if (!supabase) return { kind: "unconfigured" };

  const { data, error } = await supabase
    .from("works")
    .select(
      "id, title, moderation_state, artists(alias, handle), evidence_files(kind, milestone_index, sha256, storage_path, mime_type, byte_size, width, height), timelapse_markers(milestone_index, at_seconds)",
    )
    .eq("artist_address", artist)
    .eq("slug", slug)
    .maybeSingle();

  if (error) throw new Error(`Supabase read failed: ${error.message}`);
  if (!data) return { kind: "missing" };

  const storage = supabase.storage.from(EVIDENCE_BUCKET);
  return {
    kind: "found",
    work: {
      title: data.title,
      artistAlias: data.artists?.alias ?? null,
      artistHandle: data.artists?.handle ?? null,
      moderation: data.moderation_state,
      evidence: data.evidence_files.map((file) => ({
        kind: file.kind,
        milestoneIndex: file.milestone_index,
        sha256: file.sha256,
        url: storage.getPublicUrl(file.storage_path).data.publicUrl,
        mimeType: file.mime_type,
        byteSize: file.byte_size,
        width: file.width,
        height: file.height,
      })),
      markers: data.timelapse_markers
        .map((marker) => ({ milestoneIndex: marker.milestone_index, atSeconds: Number(marker.at_seconds) }))
        .sort((a, b) => a.atSeconds - b.atSeconds),
    },
  };
}

/** Images above this size are not re-hashed on the server; the verifier can hash them in the browser. */
const MAX_SERVER_HASH_BYTES = 25 * 1024 * 1024;

export type HashCheck = "match" | "mismatch" | "unavailable";

/**
 * Downloads a public evidence file and compares its SHA-256 with the digest
 * anchored on-chain. The stored `sha256` column is never trusted for this:
 * only the bytes and the chain are.
 */
export async function checkEvidenceHash(url: string, anchoredSha256: string): Promise<HashCheck> {
  "use cache";
  // Same lifetime as the public page: a replaced object must not keep a stale "match".
  cacheLife("minutes");

  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return "unavailable";
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > MAX_SERVER_HASH_BYTES) return "unavailable";
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength > MAX_SERVER_HASH_BYTES) return "unavailable";
    const digest = createHash("sha256").update(bytes).digest("hex");
    return digest === anchoredSha256.toLowerCase() ? "match" : "mismatch";
  } catch {
    return "unavailable";
  }
}
