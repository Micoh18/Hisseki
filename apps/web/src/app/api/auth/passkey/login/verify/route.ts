import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON, AuthenticatorTransportFuture } from "@simplewebauthn/types";
import { setSessionCookie } from "@/lib/auth/session";
import { base64UrlToBytes, expectedOrigin, rpID } from "@/lib/auth/webauthn";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

function challengeFrom(response: AuthenticationResponseJSON): string | null {
  try {
    const jsonText = Buffer.from(response.response.clientDataJSON, "base64url").toString("utf8");
    const parsed = JSON.parse(jsonText) as { challenge?: string };
    return parsed.challenge ?? null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const body = await readBody<{ response?: AuthenticationResponseJSON }>(request);
    if (!body.response) return json({ ok: false, message: "Faltan datos del acceso." }, 400);
    const challenge = challengeFrom(body.response);
    if (!challenge) return json({ ok: false, message: "No pudimos leer la respuesta del dispositivo." }, 400);

    const protocol = getProtocol();
    const pending = await protocol.takePendingChallenge(challenge);
    if (!pending || pending.kind !== "authentication") {
      return json({ ok: false, message: "La solicitud venció. Vuelve a entrar con Passkey." }, 400);
    }
    const stored = await protocol.findCredential(body.response.id);
    if (!stored) return json({ ok: false, message: "No reconocemos ese acceso en este dispositivo." }, 400);

    const verified = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: pending.challenge,
      expectedOrigin: expectedOrigin(),
      expectedRPID: rpID(),
      credential: {
        id: stored.id,
        publicKey: base64UrlToBytes(stored.publicKey),
        counter: stored.counter,
        transports: stored.transports as AuthenticatorTransportFuture[] | undefined,
      },
    });
    if (!verified.verified) {
      return json({ ok: false, message: "El dispositivo no confirmó el acceso." }, 400);
    }
    await protocol.updateCredentialCounter(stored.id, verified.authenticationInfo.newCounter);
    const session = await protocol.createSession(stored.artistId, false);
    await setSessionCookie(session.token);
    const artist = await protocol.getArtist(stored.artistId);
    return json({
      ok: true,
      artist: artist ? { displayName: artist.displayName, handle: artist.handle } : null,
    });
  } catch (error) {
    return fail(error);
  }
}
