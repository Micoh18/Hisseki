import { currentArtist } from "@/lib/auth/session";
import { fail, json, readBody } from "@/lib/http";
import { getProtocol } from "@/lib/protocol";
import type { ChallengeKind } from "@/lib/protocol/types";

export const dynamic = "force-dynamic";

type Parts = { params: Promise<{ id: string[] }> };

async function owned(parts: string[]) {
  const artist = await currentArtist();
  if (!artist) return { response: json({ ok: false, message: "Entra para continuar." }, 401) };
  if (parts.length < 2 || parts.length > 3) {
    return { response: json({ ok: false, message: "No encontramos esta obra." }, 404) };
  }
  const action = parts.length === 3 ? parts[2] : null;
  if (action && action !== "challenge" && action !== "milestone" && action !== "seal") {
    return { response: json({ ok: false, message: "No encontramos esta obra." }, 404) };
  }
  const id = parts.slice(0, 2).map(decodeURIComponent).join("/");
  const protocol = getProtocol();
  const work = await protocol.getWork(id);
  if (!work || work.artistId !== artist.id) {
    return { response: json({ ok: false, message: "No encontramos esta obra." }, 404) };
  }
  return { artist, id, action, protocol, work };
}

export async function GET(_request: Request, context: Parts) {
  try {
    const { id: parts } = await context.params;
    const found = await owned(parts);
    if ("response" in found && found.response) return found.response;
    if (found.action) return json({ ok: false, message: "No encontramos esta obra." }, 404);
    const reports = await found.protocol.reportsFor(found.id);
    return json({ ok: true, work: found.work, reportCount: reports.length });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, context: Parts) {
  try {
    const { id: parts } = await context.params;
    const found = await owned(parts);
    if ("response" in found && found.response) return found.response;
    const { artist, id, action, protocol } = found;

    if (action === "challenge") {
      const body = await readBody<{ kind?: ChallengeKind; windowSeconds?: number }>(request);
      const issued = await protocol.issueChallenge(id, {
        caller: artist.handle,
        kind: body.kind,
        windowSeconds: body.windowSeconds,
      });
      return json({ ok: true, ...issued });
    }

    if (action === "milestone") {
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
        { artist: artist.handle, fileName: body.fileName },
      );
      const updated = await protocol.getWork(id);
      return json({ ok: true, ...recorded, work: updated });
    }

    if (action === "seal") {
      const body = await readBody<{
        exportHash?: string;
        timelapseHash?: string;
        challengeId?: string;
        closingChallenge?: string;
      }>(request);
      const sealed = await protocol.sealWork(id, body.exportHash ?? "", body.timelapseHash || undefined, {
        artist: artist.handle,
        challengeId: body.challengeId ?? "",
        closingChallenge: body.closingChallenge || undefined,
      });
      const updated = await protocol.getWork(id);
      return json({ ok: true, ...sealed, work: updated });
    }

    return json({ ok: false, message: "No encontramos esta obra." }, 404);
  } catch (error) {
    return fail(error);
  }
}
