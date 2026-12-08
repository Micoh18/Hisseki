import "server-only";
import { EVIDENCE_BUCKET } from "../offchain";
import { serviceSupabase } from "./supabase";

/**
 * Upload tickets and orphan sweeps (supabase/migrations/20261208130000_upload_tickets.sql).
 *
 * The evidence bucket is public-read, and a signed upload URL cannot enforce
 * the declared size or type. So an issued URL is a way to put bytes in a
 * public place before POST /api/evidence has checked them. Three rules keep
 * that small:
 *
 *  - a URL is issued only for a slot that is anchored on Stellar and not yet
 *    registered (POST /api/evidence/upload-url), and every URL is recorded;
 *  - a work may hold at most MAX_OPEN_UPLOADS_PER_WORK unregistered URLs
 *    issued within the token lifetime;
 *  - what was uploaded and never registered is deleted after ORPHAN_GRACE.
 *
 * Timeline of one URL, from the moment it is issued:
 *
 *   0 ............ 2 h          token valid: the object may appear
 *   0 ............ 2 h 30 min   POST /api/evidence may register it
 *   3 h ..........              the sweeps may delete it if unregistered
 *
 * Registration stops half an hour before any sweep may start, and a
 * registration takes at most two minutes, so a sweep never deletes an object
 * that a request is registering.
 */

/** Supabase Storage fixes signed upload tokens at 2 hours; it cannot be shortened per URL. */
export const SIGNED_UPLOAD_TTL_SECONDS = 2 * 60 * 60;

/**
 * Unregistered URLs a work may hold at once. An artist has at most two slots
 * in flight (final export and timelapse at the seal), and a failed upload
 * leaves its URL open until it expires: 8 is both slots failing three times
 * and still getting through. A real artist never reaches it.
 */
export const MAX_OPEN_UPLOADS_PER_WORK = 8;

/** POST /api/evidence registers an object only this long after its URL was issued. */
export const REGISTRATION_WINDOW_MS = 150 * 60 * 1000;

/** Unregistered objects older than this are deleted. Longer than the registration window. */
const ORPHAN_GRACE = "3 hours";
const ORPHAN_GRACE_MS = 3 * 60 * 60 * 1000;

const REMOVE_BATCH = 100;
/** Most objects one sweep deletes; the next run takes the rest. */
const MAX_SWEEP = 1000;

export type TicketClaim = "claimed" | "limit";

/**
 * Records a URL about to be issued for `storagePath`. The ticket is written
 * first and counted after, so concurrent requests cannot all slip under the
 * limit: whoever pushes the count over it gives its ticket back.
 */
export async function claimUploadTicket(workId: string, storagePath: string): Promise<TicketClaim> {
  const supabase = serviceSupabase();
  const { error } = await supabase.from("upload_tickets").insert({ storage_path: storagePath, work_id: workId });
  if (error) throw new Error(`upload ticket insert failed: ${error.message}`);
  const { data: open, error: countError } = await supabase.rpc("open_upload_tickets", { work: workId });
  if (countError) {
    await releaseUploadTicket(storagePath);
    throw new Error(`upload ticket count failed: ${countError.message}`);
  }
  if (open > MAX_OPEN_UPLOADS_PER_WORK) {
    await releaseUploadTicket(storagePath);
    return "limit";
  }
  return "claimed";
}

/** Gives back a ticket whose URL was never handed out. */
export async function releaseUploadTicket(storagePath: string): Promise<void> {
  const { error } = await serviceSupabase().from("upload_tickets").delete().eq("storage_path", storagePath);
  if (error) console.error("[api] upload ticket release failed:", error.message);
}

export type TicketState = "open" | "expired" | "unknown";

/**
 * Whether `storagePath` may still be registered: its URL was issued by this
 * server (`unknown` otherwise) within REGISTRATION_WINDOW_MS (`expired` after).
 */
export async function uploadTicketState(storagePath: string): Promise<TicketState> {
  const { data, error } = await serviceSupabase()
    .from("upload_tickets")
    .select("created_at")
    .eq("storage_path", storagePath)
    .maybeSingle();
  if (error) throw new Error(`upload ticket read failed: ${error.message}`);
  if (!data) return "unknown";
  return Date.now() - Date.parse(data.created_at) < REGISTRATION_WINDOW_MS ? "open" : "expired";
}

export interface SweepResult {
  /** Unregistered objects found past the grace period. */
  found: number;
  deleted: number;
  /** Tickets past the grace period, removed with them. */
  tickets: number;
}

/**
 * Deletes evidence objects that were uploaded and never registered, through
 * the Storage API (which removes the bytes, not only the metadata row), and
 * the tickets that are too old to matter. With `scope`, only one work's
 * folder and tickets; without, the whole bucket.
 */
export async function sweepOrphans(scope?: { workId: string; prefix: string }): Promise<SweepResult> {
  const supabase = serviceSupabase();
  const { data, error } = scope
    ? await supabase.rpc("evidence_orphans_under", { prefix: scope.prefix, older_than: ORPHAN_GRACE })
    : await supabase.rpc("evidence_orphans", { older_than: ORPHAN_GRACE });
  if (error) throw new Error(`orphan listing failed: ${error.message}`);

  const names = data.slice(0, MAX_SWEEP).map((row) => row.name);
  let deleted = 0;
  for (let i = 0; i < names.length; i += REMOVE_BATCH) {
    const batch = names.slice(i, i + REMOVE_BATCH);
    const { error: removeError } = await supabase.storage.from(EVIDENCE_BUCKET).remove(batch);
    if (removeError) throw new Error(`orphan delete failed after ${deleted} object(s): ${removeError.message}`);
    deleted += batch.length;
  }

  const cutoff = new Date(Date.now() - ORPHAN_GRACE_MS).toISOString();
  let stale = supabase.from("upload_tickets").delete({ count: "exact" }).lt("created_at", cutoff);
  if (scope) stale = stale.eq("work_id", scope.workId);
  const { count, error: ticketError } = await stale;
  if (ticketError) throw new Error(`upload ticket cleanup failed: ${ticketError.message}`);

  return { found: data.length, deleted, tickets: count ?? 0 };
}
