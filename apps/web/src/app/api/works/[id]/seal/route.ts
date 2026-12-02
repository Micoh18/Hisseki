import { currentArtist } from "@/lib/auth/session";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const artist = await currentArtist();
    if (!artist) return json({ ok: false, message: "Entra para sellar la obra." }, 401);
    const protocol = getProtocol();
    const work = await protocol.getWork(id);
    if (!work || work.artistId !== artist.id) {
      return json({ ok: false, message: "No encontramos esta obra." }, 404);
    }
    const body = await readBody<{
      exportHash?: string;
      timelapseHash?: string;
      closingChallenge?: string;
    }>(request);
    const sealed = await protocol.sealWork(
      id,
      body.exportHash ?? "",
      body.timelapseHash || undefined,
      body.closingChallenge || undefined,
    );
    const updated = await protocol.getWork(id);
    return json({ ok: true, ...sealed, work: updated });
  } catch (error) {
    return fail(error);
  }
}
