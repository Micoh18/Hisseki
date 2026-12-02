import { currentArtist } from "@/lib/auth/session";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function GET() {
  const artist = await currentArtist();
  if (!artist) return json({ ok: false, message: "Entra para ver tus obras." }, 401);
  const works = await getProtocol().listWorks(artist.id);
  return json({ ok: true, works });
}

export async function POST(request: Request) {
  try {
    const artist = await currentArtist();
    if (!artist) return json({ ok: false, message: "Entra para abrir una obra." }, 401);
    const body = await readBody<{ title?: string | null; medium?: string }>(request);
    const created = await getProtocol().openWork(
      { id: artist.id, displayName: artist.displayName, handle: artist.handle },
      { title: body.title, medium: body.medium },
    );
    return json({ ok: true, workId: created.workId });
  } catch (error) {
    return fail(error);
  }
}
