import { json } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ work_id: string }> }) {
  const { work_id: workId } = await context.params;
  const timeline = await getProtocol().verify(workId);
  if (!timeline) return json({ ok: false, message: "No encontramos esta obra." }, 404);
  return json({ ok: true, timeline });
}
