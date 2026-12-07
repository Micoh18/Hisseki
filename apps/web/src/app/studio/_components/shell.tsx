"use client";

import { createContext, use, useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { StudioNav, type StudioSection } from "@/components/studio";
import { Seal } from "@/components/ui/brand";
import type { WalletSession } from "@/lib/wallet";
import { loadArtistAlias } from "../_lib/actions";
import { rememberAlias, useWalletSession } from "../_lib/session";

const SessionContext = createContext<WalletSession | null>(null);

/** The signed-in artist. Only valid inside `StudioShell`. */
export function useStudioSession(): WalletSession {
  const session = use(SessionContext);
  if (!session) throw new Error("useStudioSession must be used inside StudioShell");
  return session;
}

function sectionFor(pathname: string): StudioSection | null {
  if (pathname.startsWith("/studio/account")) return "account";
  if (pathname === "/studio") return "works";
  return null;
}

/**
 * Every studio page needs a session. Without one the artist is sent to
 * /login and comes back here afterwards.
 */
export function StudioShell({ children }: { children: ReactNode }) {
  const session = useWalletSession();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (session === null) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [session, pathname, router]);

  // A new device knows the account but not the name the artist chose.
  const address = session?.address;
  const needsAlias = !!session && !session.alias;
  useEffect(() => {
    if (!address || !needsAlias) return;
    let cancelled = false;
    void loadArtistAlias(address).then((alias) => {
      if (!cancelled && alias) rememberAlias(address, alias);
    });
    return () => {
      cancelled = true;
    };
  }, [address, needsAlias]);

  if (!session) return <StudioLoading />;

  return (
    <SessionContext value={session}>
      <StudioNav alias={session.alias || "Artist"} address={session.address} active={sectionFor(pathname)} />
      <main className="flex flex-1 flex-col">{children}</main>
    </SessionContext>
  );
}

export function StudioLoading({ label = "Opening your studio…" }: { label?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-24 text-secondary" role="status">
      <Seal size={36} className="animate-pulse" />
      <span className="text-body-s">{label}</span>
    </div>
  );
}

/** Page frame shared by studio screens. */
export function StudioPage({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className={`mx-auto flex w-full flex-col gap-6 px-4 py-8 md:gap-8 md:px-12 md:py-10 ${narrow ? "max-w-3xl" : "max-w-[1344px]"}`}>
      {children}
    </div>
  );
}

/** Inline alert in artist language. */
export function Notice({
  tone = "neutral",
  children,
  action,
}: {
  tone?: "neutral" | "error" | "success";
  children: ReactNode;
  action?: ReactNode;
}) {
  const palette =
    tone === "error"
      ? "border-review/30 bg-review-tint text-ink"
      : tone === "success"
        ? "border-verified/30 bg-verified-tint text-ink"
        : "border-hairline bg-subtle text-ink";
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex flex-col gap-3 rounded-md border px-4 py-3 text-body-s sm:flex-row sm:items-center sm:justify-between ${palette}`}
    >
      <div>{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
