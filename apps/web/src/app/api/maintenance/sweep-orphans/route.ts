import { createHash, timingSafeEqual } from "node:crypto";
import { errorResponse, json, route } from "@/lib/server/http";
import { sweepOrphans } from "@/lib/server/uploads";

/** Deleting up to a thousand objects in batches of a hundred. */
export const maxDuration = 60;

function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * GET /api/maintenance/sweep-orphans
 * Deletes every evidence object that was uploaded and never registered, once
 * it is older than the grace period, and the upload tickets of that age
 * (lib/server/uploads.ts). Idempotent; meant for a scheduler.
 *
 * Needs `Authorization: Bearer <CRON_SECRET>`, which is what Vercel Cron sends
 * when the project defines CRON_SECRET. Without the variable the route is
 * closed (503), never open.
 *
 * 200 { found, deleted, tickets } · 401 unauthorized · 503 maintenance_unconfigured.
 */
export const GET = route("GET /api/maintenance/sweep-orphans", async (request: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return errorResponse(503, "maintenance_unconfigured", "CRON_SECRET is not set on this server.");
  }
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ") || !sameSecret(header.slice("Bearer ".length), secret)) {
    return errorResponse(401, "unauthorized", "This route is for the scheduler.");
  }
  return json(await sweepOrphans());
});
