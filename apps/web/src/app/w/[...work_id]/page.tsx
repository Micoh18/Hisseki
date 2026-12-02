import { notFound, redirect } from "next/navigation";
import { VerificationView } from "@/components/verification-view";
import { getProtocol } from "@/lib/protocol";
import { canonicalWorkId, DEMO_WORK_ALIAS, DEMO_WORK_ID } from "@/lib/protocol/ids";

export const dynamic = "force-dynamic";

export default async function WorkPage({ params }: { params: Promise<{ work_id: string[] }> }) {
  const { work_id: parts } = await params;
  if (parts.length === 1 && parts[0] === DEMO_WORK_ALIAS) redirect(`/w/${DEMO_WORK_ID}`);
  if (parts.length !== 2) notFound();
  const workId = canonicalWorkId(parts[0]!, parts[1]!);
  const timeline = await getProtocol().verify(workId);
  if (!timeline) notFound();
  return <VerificationView timeline={timeline} />;
}
