import { setSessionCookie } from "@/lib/auth/session";
import { normalizeHandle } from "@/lib/auth/webauthn";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await readBody<{ displayName?: string; handle?: string }>(request);
    const handle = normalizeHandle(body.handle?.trim() ? body.handle : "tucara");
    if (!handle) {
      return json({ ok: false, message: "Usa un nombre corto: letras, números o guion bajo." }, 400);
    }
    const displayName = (body.displayName?.trim() || (handle === "tucara" ? "Tucara" : handle)).slice(0, 48);
    const protocol = getProtocol();
    const artist = await protocol.ensureArtist({ displayName, handle });
    const session = await protocol.createSession(artist.id, true);
    await setSessionCookie(session.token);
    return json({
      ok: true,
      demo: true,
      artist: { displayName: artist.displayName, handle: artist.handle },
    });
  } catch (error) {
    return fail(error);
  }
}
