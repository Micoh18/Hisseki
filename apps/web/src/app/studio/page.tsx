import { redirect } from "next/navigation";
import { StudioBoard } from "@/components/studio-board";
import { currentSession } from "@/lib/auth/session";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const session = await currentSession();
  if (!session) redirect("/studio/login");
  const protocol = getProtocol();
  const works = await protocol.listWorks(session.artist.id);
  return (
    <StudioBoard
      artist={{ displayName: session.artist.displayName, handle: session.artist.handle }}
      demo={session.demo}
      works={works}
      now={Date.now()}
      mode={protocol.transportMode()}
    />
  );
}
