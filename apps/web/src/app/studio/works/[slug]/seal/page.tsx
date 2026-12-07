import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoading } from "../../../_components/shell";
import { safeDecode } from "../../../_lib/params";
import { SealFlow } from "./seal-flow";

export const metadata: Metadata = { title: "Seal" };

export default function SealPage({ params }: PageProps<"/studio/works/[slug]/seal">) {
  return (
    <Suspense fallback={<StudioLoading label="Opening your work…" />}>
      {params.then(({ slug }) => (
        <SealFlow slug={safeDecode(slug)} />
      ))}
    </Suspense>
  );
}
