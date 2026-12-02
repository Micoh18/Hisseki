import "server-only";
import { cookies } from "next/headers";
import { getProtocol } from "@/lib/protocol";
import type { ArtistRecord } from "@/lib/protocol/types";

export const SESSION_COOKIE = "hisseki_session";

function secureCookie(): boolean {
  return (process.env.WEBAUTHN_ORIGIN ?? "").startsWith("https://");
}

export async function setSessionCookie(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: secureCookie(),
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

export async function currentSession(): Promise<{ artist: ArtistRecord; demo: boolean } | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const found = await getProtocol().readSession(token);
  if (!found) return null;
  return { artist: found.artist, demo: found.session.demo };
}

export async function currentArtist(): Promise<ArtistRecord | null> {
  const session = await currentSession();
  return session?.artist ?? null;
}

export async function currentSessionToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(SESSION_COOKIE)?.value ?? null;
}
