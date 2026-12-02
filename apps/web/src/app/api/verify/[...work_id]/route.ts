import { json } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";
import { canonicalWorkId, resolveWorkId } from "@/lib/protocol/ids";
import { isProtocolError } from "@/lib/protocol/errors";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ work_id: string[] }> }) {
  const { work_id: parts } = await context.params;
  try {
    const workId =
      parts.length === 1 ? resolveWorkId(parts[0]!) : parts.length === 2 ? canonicalWorkId(parts[0]!, parts[1]!) : null;
    if (!workId) return json({ ok: false, message: "No encontramos esta obra." }, 404);
    const timeline = await getProtocol().verify(workId);
    if (!timeline) return json({ ok: false, message: "No encontramos esta obra." }, 404);
    return json({ ok: true, timeline });
  } catch (error) {
    if (isProtocolError(error)) return json({ ok: false, message: error.message }, 400);
    return json({ ok: false, message: "No encontramos esta obra." }, 404);
  }
}
