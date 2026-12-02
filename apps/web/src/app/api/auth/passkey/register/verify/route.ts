import { verifyRegistrationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/types";
import { setSessionCookie } from "@/lib/auth/session";
import { bytesToBase64Url, expectedOrigin, rpID } from "@/lib/auth/webauthn";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

function challengeFrom(response: RegistrationResponseJSON): string | null {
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
    const body = await readBody<{ artistId?: string; response?: RegistrationResponseJSON }>(request);
    if (!body.artistId || !body.response) {
      return json({ ok: false, message: "Faltan datos del acceso." }, 400);
    }
    const challenge = challengeFrom(body.response);
    if (!challenge) return json({ ok: false, message: "No pudimos leer la respuesta del dispositivo." }, 400);

    const protocol = getProtocol();
    const pending = await protocol.takePendingChallenge(challenge);
    if (!pending || pending.kind !== "registration" || pending.artistId !== body.artistId) {
      return json({ ok: false, message: "La solicitud venció. Vuelve a continuar con Passkey." }, 400);
    }

    const verified = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: pending.challenge,
      expectedOrigin: expectedOrigin(),
      expectedRPID: rpID(),
    });
    if (!verified.verified || !verified.registrationInfo) {
      return json({ ok: false, message: "El dispositivo no confirmó el acceso." }, 400);
    }

    const credential = verified.registrationInfo.credential;
    await protocol.saveCredential({
      id: credential.id,
      artistId: body.artistId,
      publicKey: bytesToBase64Url(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports ? [...credential.transports] : undefined,
      deviceType: verified.registrationInfo.credentialDeviceType,
      backedUp: verified.registrationInfo.credentialBackedUp,
    });
    const session = await protocol.createSession(body.artistId, false);
    await setSessionCookie(session.token);
    const artist = await protocol.getArtist(body.artistId);
    return json({
      ok: true,
      artist: artist
        ? { displayName: artist.displayName, handle: artist.handle }
        : null,
    });
  } catch (error) {
    return fail(error);
  }
}
