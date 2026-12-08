import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { ApiError } from "@/lib/server/http";
import { ADDRESS_RE } from "@/lib/server/validate";

/**
 * Moderator access
 * ================
 *
 * Moderators are 1–2 Stellar addresses listed in `HISSEKI_MODERATORS`. They
 * sign in with the same passkey account and the same proof of control as
 * artists (`GET /api/proof`, signed by the passkey). `POST /api/admin/session`
 * verifies that proof once and sets an HttpOnly, SameSite=Strict cookie signed
 * with `HISSEKI_ADMIN_SESSION_SECRET`. Every admin page and route re-reads the
 * cookie and re-checks the allowlist, so removing an address from the env
 * revokes access on the next request.
 */

export const SESSION_COOKIE = "hisseki_mod";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;
const VERSION = "v1";

export function moderatorAllowlist(): string[] {
  return (process.env.HISSEKI_MODERATORS ?? "")
    .split(/[\s,]+/)
    .map((value) => value.trim())
    .filter((value) => ADDRESS_RE.test(value));
}

export function isModerator(address: string): boolean {
  return moderatorAllowlist().includes(address);
}

function sessionSecret(): string | null {
  const secret = process.env.HISSEKI_ADMIN_SESSION_SECRET ?? "";
  return secret.length >= 32 ? secret : null;
}

/** True when moderation can be used at all on this server. */
export function moderationConfigured(): boolean {
  return sessionSecret() !== null && moderatorAllowlist().length > 0;
}

function mac(secret: string, payload: string): Buffer {
  return createHmac("sha256", secret).update(payload).digest();
}

export function issueSessionValue(address: string): string {
  const secret = sessionSecret();
  if (!secret) throw new ApiError(503, "moderation_unconfigured", "Moderation is not configured on this server.");
  const payload = `${VERSION}.${address}.${Date.now() + SESSION_TTL_SECONDS * 1000}`;
  return `${payload}.${mac(secret, payload).toString("base64url")}`;
}

/** The moderator address in a cookie value, or null if it is forged, expired or no longer allowlisted. */
export function readSessionValue(value: string | undefined): string | null {
  const secret = sessionSecret();
  if (!secret || !value) return null;
  const parts = value.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) return null;
  const [, address, expires, signature] = parts as [string, string, string, string];
  const expected = mac(secret, `${VERSION}.${address}.${expires}`);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (!/^\d+$/.test(expires) || Number(expires) <= Date.now()) return null;
  if (!isModerator(address)) return null;
  return address;
}

export interface ModeratorSession {
  /** The moderator address, or null when the request carries no valid session. */
  address: string | null;
  /** A cookie was sent but it is not (or no longer) a valid moderator session. */
  rejected: boolean;
}

/** For Server Components: request-time read, so callers must sit inside <Suspense>. */
export async function currentModerator(): Promise<ModeratorSession> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  const address = readSessionValue(value);
  return { address, rejected: Boolean(value) && !address };
}

/**
 * For admin Route Handlers. Anything but a valid, allowlisted moderator
 * session gets 403, whether the cookie is missing, forged, expired or belongs
 * to an address that was removed from the allowlist.
 */
export async function requireModerator(): Promise<string> {
  const address = readSessionValue((await cookies()).get(SESSION_COOKIE)?.value);
  if (!address) throw new ApiError(403, "forbidden", "Moderators only. Sign in with an allowlisted passkey account.");
  return address;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}
