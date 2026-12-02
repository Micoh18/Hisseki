import { notFound } from "next/navigation";
import { VerificationView } from "@/components/verification-view";
import { getProtocol } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export default async function WorkPage({ params }: { params: Promise<{ work_id: string }> }) {
  const { work_id: workId } = await params;
  const timeline = await getProtocol().verify(workId);
  if (!timeline) notFound();
  return <VerificationView timeline={timeline} />;
}
