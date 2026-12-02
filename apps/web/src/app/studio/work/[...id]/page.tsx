import { notFound, redirect } from "next/navigation";
import { WorkStudio } from "@/components/work-studio";
import { currentSession } from "@/lib/auth/session";
import { getProtocol } from "@/lib/protocol";
import { canonicalWorkId } from "@/lib/protocol/ids";

export const dynamic = "force-dynamic";

export default async function StudioWorkPage({ params }: { params: Promise<{ id: string[] }> }) {
  const session = await currentSession();
  if (!session) redirect("/studio/login");
  const { id: parts } = await params;
  if (parts.length !== 2) notFound();
  const id = canonicalWorkId(parts[0]!, parts[1]!);
  const protocol = getProtocol();
  const work = await protocol.getWork(id);
  if (!work || work.artistId !== session.artist.id) notFound();
  const reports = await protocol.reportsFor(id);
  return <WorkStudio initial={work} demo={session.demo} reportCount={reports.length} />;
}
