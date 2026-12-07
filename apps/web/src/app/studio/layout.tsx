import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoading, StudioShell } from "./_components/shell";

export const metadata: Metadata = {
  title: "Studio",
  robots: { index: false, follow: false },
};

export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return (
    <div className="flex min-h-dvh flex-col bg-archive">
      <Suspense fallback={<StudioLoading />}>
        <StudioShell>{children}</StudioShell>
      </Suspense>
    </div>
  );
}
