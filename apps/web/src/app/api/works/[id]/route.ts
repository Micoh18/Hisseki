import { currentArtist } from "@/lib/auth/session";
import { json } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const artist = await currentArtist();
  if (!artist) return json({ ok: false, message: "Entra para ver la obra." }, 401);
  const work = await getProtocol().getWork(id);
  if (!work || work.artistId !== artist.id) {
    return json({ ok: false, message: "No encontramos esta obra." }, 404);
  }
  const reports = await getProtocol().reportsFor(id);
  return json({ ok: true, work, reportCount: reports.length });
}
