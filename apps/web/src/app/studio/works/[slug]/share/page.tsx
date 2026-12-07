import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoading } from "../../../_components/shell";
import { safeDecode } from "../../../_lib/params";
import { ShareView } from "./share-view";

export const metadata: Metadata = { title: "Share" };

export default function SharePage({ params }: PageProps<"/studio/works/[slug]/share">) {
  return (
    <Suspense fallback={<StudioLoading label="Opening your work…" />}>
      {params.then(({ slug }) => (
        <ShareView slug={safeDecode(slug)} />
      ))}
    </Suspense>
  );
}
