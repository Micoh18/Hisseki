import { clearSessionCookie, currentArtist, currentSessionToken } from "@/lib/auth/session";
import { json } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function GET() {
  const artist = await currentArtist();
  if (!artist) return json({ ok: true, artist: null });
  return json({
    ok: true,
    artist: {
      id: artist.id,
      displayName: artist.displayName,
      handle: artist.handle,
    },
  });
}

export async function DELETE() {
  const token = await currentSessionToken();
  if (token) await getProtocol().deleteSession(token);
  await clearSessionCookie();
  return json({ ok: true });
}
