import { currentArtist } from "@/lib/auth/session";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const artist = await currentArtist();
    if (!artist) return json({ ok: false, message: "Entra para registrar el hito." }, 401);
    const protocol = getProtocol();
    const work = await protocol.getWork(id);
    if (!work || work.artistId !== artist.id) {
      return json({ ok: false, message: "No encontramos esta obra." }, 404);
    }
    const body = await readBody<{
      challenge?: string;
      evidenceHashes?: string[];
      label?: string;
      fileName?: string;
    }>(request);
    const recorded = await protocol.recordMilestone(
      id,
      body.challenge ?? "",
      body.evidenceHashes ?? [],
      body.label ?? "",
      body.fileName,
    );
    const updated = await protocol.getWork(id);
    return json({ ok: true, ...recorded, work: updated });
  } catch (error) {
    return fail(error);
  }
}
