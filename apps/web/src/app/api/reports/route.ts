import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

const REASONS = new Set([
  "proceso-falso",
  "posible-ia",
  "copia",
  "suplantacion",
  "inapropiado",
  "otro",
]);

export async function POST(request: Request) {
  try {
    const body = await readBody<{
      workId?: string;
      reason?: string;
      detail?: string;
      evidenceUrl?: string;
      email?: string;
    }>(request);
    if (!body.workId || !body.reason || !REASONS.has(body.reason)) {
      return json({ ok: false, message: "Elige un motivo para el reporte." }, 400);
    }
    const detail = body.detail?.trim() ?? "";
    if ((body.reason === "otro" || body.reason === "proceso-falso") && detail.length < 8) {
      return json({ ok: false, message: "Cuéntanos qué viste, en una frase." }, 400);
    }
    await getProtocol().addReport({
      workId: body.workId,
      reason: body.reason,
      detail,
      evidenceUrl: body.evidenceUrl,
      email: body.email,
    });
    return json({ ok: true, message: "Gracias. Revisaremos el reporte." });
  } catch (error) {
    return fail(error);
  }
}
