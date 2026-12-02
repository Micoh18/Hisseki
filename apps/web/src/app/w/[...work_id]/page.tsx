import { notFound, redirect } from "next/navigation";
import { VerificationView } from "@/components/verification-view";
import { getProtocol } from "@/lib/protocol";
import { DEMO_WORK_ALIAS, DEMO_WORK_ID } from "@/lib/protocol/ids";

export const dynamic = "force-dynamic";

export default async function WorkPage({ params }: { params: Promise<{ work_id: string[] }> }) {
  const { work_id: parts } = await params;
  if (parts.length === 1 && parts[0] === DEMO_WORK_ALIAS) redirect(`/w/${DEMO_WORK_ID}`);
  const timeline = await getProtocol().verify(parts.map(decodeURIComponent).join("/"));
  if (!timeline) notFound();
  return <VerificationView timeline={timeline} />;
}
