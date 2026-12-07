import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoading } from "../../_components/shell";
import { safeDecode } from "../../_lib/params";
import { WorkHub } from "./work-hub";

export const metadata: Metadata = { title: "Work" };

/** Work hub and milestone loop (Figma 22:987). */
export default function WorkPage({ params }: PageProps<"/studio/works/[slug]">) {
  return (
    <Suspense fallback={<StudioLoading label="Opening your work…" />}>
      {params.then(({ slug }) => (
        <WorkHub slug={safeDecode(slug)} />
      ))}
    </Suspense>
  );
}
