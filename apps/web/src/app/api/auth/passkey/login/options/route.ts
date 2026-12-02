import { generateAuthenticationOptions } from "@simplewebauthn/server";
import type { AuthenticatorTransportFuture } from "@simplewebauthn/types";
import { normalizeHandle, rpID } from "@/lib/auth/webauthn";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await readBody<{ handle?: string }>(request);
    const protocol = getProtocol();
    let artistId: string | null = null;
    let allowCredentials: { id: string; transports?: AuthenticatorTransportFuture[] }[] | undefined;

    if (body.handle?.trim()) {
      const handle = normalizeHandle(body.handle);
      if (!handle) {
        return json({ ok: false, message: "Revisa el nombre. Letras, números o guion bajo." }, 400);
      }
      const artist = await protocol.findArtistByHandle(handle);
      const credentials = artist ? await protocol.credentialsFor(artist.id) : [];
      if (!artist || credentials.length === 0) {
        return json(
          {
            ok: false,
            message: "Ese nombre todavía no tiene Passkey. Créala, o entra en modo demo.",
          },
          400,
        );
      }
      artistId = artist.id;
      allowCredentials = credentials.map((credential) => ({
        id: credential.id,
        transports: credential.transports as AuthenticatorTransportFuture[] | undefined,
      }));
    }

    const options = await generateAuthenticationOptions({
      rpID: rpID(),
      allowCredentials,
      userVerification: "preferred",
    });
    await protocol.savePendingChallenge({
      artistId,
      challenge: options.challenge,
      kind: "authentication",
    });
    return json({ ok: true, options });
  } catch (error) {
    return fail(error);
  }
}
