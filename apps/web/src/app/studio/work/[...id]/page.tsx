import { notFound, redirect } from "next/navigation";
import { WorkStudio } from "@/components/work-studio";
import { currentSession } from "@/lib/auth/session";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export default async function StudioWorkPage({ params }: { params: Promise<{ id: string[] }> }) {
  const session = await currentSession();
  if (!session) redirect("/studio/login");
  const { id: parts } = await params;
  const protocol = getProtocol();
  const work = await protocol.getWork(parts.map(decodeURIComponent).join("/"));
  if (!work || work.artistId !== session.artist.id) notFound();
  const reports = await protocol.reportsFor(work.id);
  return <WorkStudio initial={work} demo={session.demo} reportCount={reports.length} mode={protocol.transportMode()} />;
}
