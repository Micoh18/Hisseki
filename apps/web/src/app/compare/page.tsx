import type { Metadata } from "next";
import Image from "next/image";
import { Suspense, type ReactNode } from "react";
import { Lockup, Seal } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { InProcessPill } from "@/components/ui/pills";
import { loadDemoWork } from "@/components/landing/demo-work";
import { ChallengeStamp, spanLabel } from "@/components/landing/primitives";
import { demoEnv, siteUrl } from "@/lib/env";
import { networkLabel } from "@/lib/hisseki";

export const metadata: Metadata = {
  title: "AI image vs. human process",
  description: "Five seconds and no trail, next to a real artwork whose process is verified on Stellar.",
  alternates: { canonical: "/compare" },
};

/*
 * Demo Day split screen (Figma 18:828). Built for a 1440×900 projector frame
 * with no scroll; stacks on small screens. The right side is read from Stellar
 * on every request.
 */
export default function ComparePage() {
  const env = demoEnv();
  const ready = env.work !== null && env.aiImage !== null;

  return (
    <div className="flex min-h-dvh flex-col bg-archive">
      <header className="flex h-[65px] shrink-0 items-center justify-between gap-4 border-b border-hairline px-6 lg:px-12">
        <Lockup tagline={false} />
        <p className="hidden text-mono-xs text-secondary md:block">AI image · human process</p>
        <p className="text-mono-s text-secondary">{new URL(siteUrl()).host}/compare</p>
      </header>

      {ready ? (
        <main className="grid flex-1 lg:grid-cols-[1fr_1px_1fr]">
          <Half tone="subtle">
            <div className="relative aspect-[560/430] w-full overflow-hidden rounded-xs bg-strong lg:aspect-auto lg:h-[min(430px,calc(100dvh-470px))]">
              <Image
                src={env.aiImage!}
                alt="AI-generated image shown for comparison"
                fill
                unoptimized
                priority
                sizes="(min-width: 1024px) 560px, 100vw"
                className="object-cover"
              />
            </div>
            <Caption overline="AI-generated image" overlineTone="text-secondary" title="5 seconds" titleTone="text-secondary">
              <Chip dashed>5 seconds</Chip>
              <Chip dashed>0 milestones</Chip>
              <Chip dashed>No verifiable trail</Chip>
            </Caption>
          </Half>

          <span className="hidden bg-hairline lg:block" aria-hidden />

          <Half tone="canvas">
            <Suspense fallback={<RealSkeleton />}>
              <RealSide artworkOverride={env.artworkImage} />
            </Suspense>
          </Half>
        </main>
      ) : (
        <NotConfigured hasWork={env.work !== null} hasAiImage={env.aiImage !== null} />
      )}
    </div>
  );
}

async function RealSide({ artworkOverride }: { artworkOverride: string | null }) {
  const demo = await loadDemoWork();

  if (demo.kind === "unconfigured") return null;
  if (demo.kind === "not_found") {
    return (
      <SideMessage title="Demo work not found">
        <span className="break-all">
          {demo.artist}/{demo.slug}
        </span>{" "}
        is not on the configured Stellar network. Check NEXT_PUBLIC_DEMO_WORK.
      </SideMessage>
    );
  }
  if (demo.kind === "error") {
    return (
      <SideMessage title="Stellar could not be read">
        The record was not loaded, so no numbers are shown. Reload the page to try again.
      </SideMessage>
    );
  }

  const { view, path } = demo;
  const artwork = artworkOverride ?? view.heroImage?.url ?? null;
  if (!artwork) {
    return (
      <SideMessage title="Artwork image missing">
        The work is on Stellar, but there is no image to show. Upload the sealed final export in the studio, or set
        NEXT_PUBLIC_DEMO_ARTWORK_IMAGE.
      </SideMessage>
    );
  }

  const sealed = view.status === "sealed" && view.moderation !== "revoked";
  const milestones = view.entries.filter((entry) => entry.kind === "milestone").length;
  const span = spanLabel(view.spanSeconds);
  const spanText = `${span.value} ${span.unit}`;
  const author = view.artistAlias;

  return (
    <>
      <div className="relative aspect-[560/430] w-full overflow-hidden rounded-xs bg-subtle lg:aspect-auto lg:h-[min(430px,calc(100dvh-470px))]">
        <Image
          src={artwork}
          alt={view.title ? `${view.title}, the real artwork` : "The real artwork"}
          fill
          unoptimized
          priority
          sizes="(min-width: 1024px) 560px, 100vw"
          className="object-cover"
        />
        {view.heroChallengeCode && view.heroLedger !== null && (
          <ChallengeStamp size="compact" code={view.heroChallengeCode} ledger={view.heroLedger} className="absolute right-2.5 bottom-3" />
        )}
      </div>
      <Caption
        overline={author ? `Real artwork by ${author}` : "Real artwork"}
        overlineTone="text-verified"
        title={`${spanText} of process`}
        titleTone="text-ink"
        seal={sealed}
        cta={
          <ButtonLink href={path} kind="ink" size="l">
            See the verified timeline
            <Icon name="arrow-right" size={18} />
          </ButtonLink>
        }
      >
        {sealed ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-vermilion-tint px-3 py-1">
            <Seal size={14} />
            <span className="text-label-s text-vermilion">Hisseki Sealed</span>
          </span>
        ) : (
          <InProcessPill />
        )}
        <Chip>
          {milestones} {milestones === 1 ? "milestone" : "milestones"}
        </Chip>
        <Chip verified>
          {spanText} verified on {networkLabel(view.network)}
        </Chip>
      </Caption>
    </>
  );
}

function Half({ tone, children }: { tone: "subtle" | "canvas"; children: ReactNode }) {
  return (
    <section
      className={`flex flex-col items-center px-6 py-10 lg:px-12 lg:pt-[clamp(24px,10.7dvh,96px)] lg:pb-6 ${tone === "subtle" ? "bg-subtle" : "bg-canvas"}`}
    >
      <div className="flex w-full max-w-[560px] flex-col gap-5">{children}</div>
    </section>
  );
}

function Caption({
  overline,
  overlineTone,
  title,
  titleTone,
  seal,
  cta,
  children,
}: {
  overline: string;
  overlineTone: string;
  title: string;
  titleTone: string;
  seal?: boolean;
  cta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <p className={`text-overline ${overlineTone}`}>{overline}</p>
      <div className="flex items-center justify-between gap-4">
        <h2 className={`font-serif text-[36px] leading-[42px] tracking-[-0.005em] lg:text-display-l ${titleTone}`}>{title}</h2>
        {seal && <Seal size={48} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
      {cta && <div className="pt-1.5">{cta}</div>}
    </div>
  );
}

function Chip({ children, dashed, verified }: { children: ReactNode; dashed?: boolean; verified?: boolean }) {
  const style = dashed
    ? "border-dashed border-strong text-secondary"
    : `border-strong bg-canvas ${verified ? "text-verified" : "text-ink"}`;
  return <span className={`rounded-full border px-3 py-1.5 text-mono-s ${style}`}>{children}</span>;
}

function SideMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-md border border-dashed border-strong p-6">
      <p className="text-heading-m text-ink">{title}</p>
      <p className="text-body-m text-secondary">{children}</p>
    </div>
  );
}

function RealSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-5" aria-busy="true" aria-label="Reading the record from Stellar">
      <div className="aspect-[560/430] w-full rounded-xs bg-subtle lg:aspect-auto lg:h-[min(430px,calc(100dvh-470px))]" />
      <div className="h-3.5 w-48 rounded-xs bg-subtle" />
      <div className="h-[50px] w-72 rounded-xs bg-subtle" />
      <div className="h-[30px] w-96 max-w-full rounded-full bg-subtle" />
    </div>
  );
}

function NotConfigured({ hasWork, hasAiImage }: { hasWork: boolean; hasAiImage: boolean }) {
  const items = [
    { name: "NEXT_PUBLIC_DEMO_WORK", what: "the sealed work, as artist/slug", ok: hasWork },
    { name: "NEXT_PUBLIC_DEMO_AI_IMAGE", what: "the AI-generated comparison image", ok: hasAiImage },
  ];
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div role="status" className="flex w-full max-w-[560px] flex-col gap-5 rounded-lg border border-dashed border-strong bg-canvas p-8">
        <p className="text-overline text-secondary">Demo Day · split screen</p>
        <h1 className="font-serif text-[36px] leading-[42px] text-ink">Demo work not configured</h1>
        <p className="text-body-m text-secondary">
          This page compares a real sealed work with an AI-generated image. It shows nothing until both are supplied, so
          no stand-in is ever projected.
        </p>
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.name} className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${item.ok ? "bg-verified-tint text-verified" : "border border-strong text-secondary"}`}
                aria-hidden
              >
                {item.ok && <Icon name="check" size={12} />}
              </span>
              <span className="flex flex-col">
                <code className="text-mono-s text-ink">{item.name}</code>
                <span className="text-body-s text-secondary">
                  {item.what} · {item.ok ? "set" : "missing"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
