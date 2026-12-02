import { currentArtist } from "@/lib/auth/session";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";
import type { ChallengeKind } from "@/lib/protocol/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const artist = await currentArtist();
    if (!artist) return json({ ok: false, message: "Entra para emitir un desafío." }, 401);
    const protocol = getProtocol();
    const work = await protocol.getWork(id);
    if (!work || work.artistId !== artist.id) {
      return json({ ok: false, message: "No encontramos esta obra." }, 404);
    }
    const body = await readBody<{ kind?: ChallengeKind; windowSeconds?: number }>(request);
    const issued = await protocol.issueChallenge(id, {
      kind: body.kind,
      windowSeconds: body.windowSeconds,
    });
    return json({ ok: true, ...issued });
  } catch (error) {
    return fail(error);
  }
}
