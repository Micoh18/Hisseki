import { generateRegistrationOptions } from "@simplewebauthn/server";
import { normalizeHandle, PASSKEY_COSE_ALGORITHMS, rpID, rpName, userIdBytes } from "@/lib/auth/webauthn";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await readBody<{ displayName?: string; handle?: string }>(request);
    const handle = normalizeHandle(body.handle ?? "");
    if (!handle) {
      return json(
        { ok: false, message: "Usa un nombre corto: letras, números o guion bajo." },
        400,
      );
    }
    const displayName = (body.displayName?.trim() || handle).slice(0, 48);
    const protocol = getProtocol();
    const artist = await protocol.ensureArtist({ displayName, handle });
    const existing = await protocol.credentialsFor(artist.id);
    const options = await generateRegistrationOptions({
      rpName: rpName(),
      rpID: rpID(),
      userName: artist.handle,
      userID: userIdBytes(artist.id),
      userDisplayName: artist.displayName,
      attestationType: "none",
      excludeCredentials: existing.map((credential) => ({ id: credential.id })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
      supportedAlgorithmIDs: [...PASSKEY_COSE_ALGORITHMS],
    });
    await protocol.savePendingChallenge({
      artistId: artist.id,
      challenge: options.challenge,
      kind: "registration",
    });
    return json({ ok: true, options, artistId: artist.id });
  } catch (error) {
    return fail(error);
  }
}
