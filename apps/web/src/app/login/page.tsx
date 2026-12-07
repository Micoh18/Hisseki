import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Lockup, Seal } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icon";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Artist access",
  description: "Create your Hisseki access in seconds and start recording the process of your work.",
  robots: { index: false, follow: false },
};

/** Artist access (Figma 20:827). */
export default function LoginPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-archive">
      <header className="flex items-center justify-between gap-4 px-4 py-4 md:px-12 md:py-6">
        <Link href="/" className="rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
          <Lockup />
        </Link>
        <Link
          href="/"
          className="hidden items-center gap-1 rounded-xs text-label-s text-ink hover:underline focus-visible:outline-2 focus-visible:outline-ink sm:inline-flex"
        >
          Jury, client or gallery? Verify a work
          <Icon name="arrow-right" size={14} />
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <section className="flex w-full max-w-[480px] flex-col items-center gap-6 rounded-xl border border-hairline bg-canvas px-6 py-10 shadow-[0_8px_24px_rgba(20,20,19,0.06)] md:px-12">
          <Seal size={64} />
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-overline text-vermilion">Artist access</p>
            <h1 className="text-display-l text-ink">Protect the process of your work.</h1>
            <p className="text-body-m text-secondary">No passwords, nothing to install, nothing to pay.</p>
          </div>
          <Suspense fallback={<div className="h-48 w-full" aria-hidden />}>
            <LoginForm />
          </Suspense>
        </section>
      </main>

      <footer className="px-4 py-6 text-center text-mono-s text-muted">Proof of Human Process on Stellar</footer>
    </div>
  );
}
