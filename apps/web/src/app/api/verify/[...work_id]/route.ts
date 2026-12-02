import { json } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";
import { isProtocolError } from "@/lib/protocol/errors";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ work_id: string[] }> }) {
  const { work_id: parts } = await context.params;
  try {
    const timeline = await getProtocol().verify(parts.map(decodeURIComponent).join("/"));
    if (!timeline) return json({ ok: false, message: "No encontramos esta obra." }, 404);
    return json({ ok: true, timeline });
  } catch (error) {
    if (isProtocolError(error)) return json({ ok: false, message: error.message }, 400);
    return json({ ok: false, message: "No encontramos esta obra." }, 404);
  }
}
