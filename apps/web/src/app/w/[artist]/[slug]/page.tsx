import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Lockup, SealedBadge } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icon";
import { InProcessPill, SealedPill } from "@/components/ui/pills";
import { Gallery, type GalleryMarker } from "@/components/verification/gallery";
import { ProcessTimeline } from "@/components/verification/process-timeline";
import { SealCard } from "@/components/verification/seal-card";
import { siteUrl } from "@/lib/env";
import { formatMedium, formatSpan, milestoneTitle, shortAddress } from "@/lib/format";
import { lookupWork, networkLabel } from "@/lib/hisseki";
import { lookupOffchainWork } from "@/lib/offchain";
import { buildVerificationView, type VerificationView } from "@/lib/verification-view";

type Params = { artist: string; slug: string };

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function readParams(params: Promise<Params>) {
  const raw = await params;
  return { artist: decodeSegment(raw.artist), slug: decodeSegment(raw.slug) };
}

async function loadView(artist: string, slug: string): Promise<VerificationView> {
  const [chain, offchain] = await Promise.all([lookupWork(artist, slug), lookupOffchainWork(artist, slug)]);
  if (chain.kind !== "found") notFound();
  if (offchain.kind === "found" && offchain.work.moderation === "hidden") notFound();
  return buildVerificationView(chain.timeline, artist, slug, offchain);
}

function publicPath(artist: string, slug: string) {
  return `/w/${artist}/${encodeURIComponent(slug)}`;
}

export async function generateMetadata({ params }: PageProps<"/w/[artist]/[slug]">): Promise<Metadata> {
  const { artist, slug } = await readParams(params);
  const offchain = await lookupOffchainWork(artist, slug).catch(() => null);
  const title = offchain?.kind === "found" && offchain.work.title ? offchain.work.title : "Verified creative process";
  return {
    title,
    description: "A human creative process anchored on Stellar. Verify it without an account or wallet.",
    alternates: { canonical: publicPath(artist, slug) },
  };
}

export default function VerificationPage({ params }: PageProps<"/w/[artist]/[slug]">) {
  return (
    <div className="flex min-h-full flex-col bg-archive">
      <Suspense fallback={<PageSkeleton />}>
        <Verification params={params} />
      </Suspense>
    </div>
  );
}

async function Verification({ params }: { params: Promise<Params> }) {
  const { artist, slug } = await readParams(params);
  const view = await loadView(artist, slug);
  const path = publicPath(artist, slug);
  const url = `${siteUrl()}${path}`;
  const sealed = view.status === "sealed" && view.moderation !== "revoked";
  const title = view.title ?? "Untitled";
  const milestoneCount = view.entries.filter((entry) => entry.kind === "milestone").length;
  const span = formatSpan(view.spanSeconds);

  const markers: GalleryMarker[] = view.entries
    .filter((entry) => entry.marker)
    .map((entry) => ({
      ordinal: entry.ordinal,
      label: milestoneTitle(entry.label),
      atSeconds: entry.marker!.atSeconds,
      isSeal: entry.kind === "seal",
    }));

  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b border-hairline px-6 py-4 lg:px-12">
        <Lockup />
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 rounded-full border border-hairline bg-canvas py-1 pr-3 pl-2 sm:flex">
            {sealed ? <SealedPill /> : <InProcessPill />}
            <span className="text-label-s text-muted" aria-hidden>
              ·
            </span>
            <a
              href={view.contractUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-label-s text-verified hover:underline"
            >
              <Icon name="shield-check" size={14} />
              Verified on Stellar
              <Icon name="external-link" size={12} />
            </a>
          </div>
          <a
            href="#share"
            className="inline-flex items-center gap-2 rounded-sm border border-strong bg-canvas px-4 py-2 text-label-m text-ink hover:bg-subtle"
          >
            <Icon name="qr-code" size={18} />
            <span className="hidden sm:inline">QR / Share</span>
          </a>
        </div>
      </header>

      <ModerationBanner moderation={view.moderation} />

      <main className="mx-auto grid w-full max-w-[1440px] gap-10 px-6 py-8 lg:grid-cols-[minmax(0,784fr)_minmax(0,520fr)] lg:px-12">
        <Gallery
          routeLabel={`${new URL(siteUrl()).host}/w/${shortAddress(artist)}/${slug}`}
          title={title}
          image={view.heroImage ? { url: view.heroImage.url, width: view.heroImage.width, height: view.heroImage.height } : null}
          timelapseUrl={view.timelapse?.url ?? null}
          timelapseHash={view.timelapseHash}
          sealed={view.status === "sealed"}
          markers={markers}
        />

        <section className="flex min-w-0 flex-col gap-4" aria-labelledby="work-title">
          <div className="flex flex-col gap-2">
            <p className="text-overline text-muted">Proof of human process · Artwork record</p>
            <h1 id="work-title" className="text-display-l break-words text-ink">
              {title}
            </h1>
            <ArtistLine view={view} />
          </div>

          <dl className="grid grid-cols-3 overflow-hidden rounded-md border border-hairline bg-canvas">
            <Metric value={String(milestoneCount)} unit={milestoneCount === 1 ? "milestone" : "milestones"} caption="verified" />
            <Metric value={span.value} unit={span.unit} caption="of process" divider />
            <Metric
              value={String(view.distinctLedgers)}
              unit={view.distinctLedgers === 1 ? "ledger" : "ledgers"}
              caption="on Stellar"
              divider
            />
          </dl>

          <ProcessTimeline entries={view.entries} />

          <Suspense fallback={<div className="h-32 rounded-md border border-hairline bg-canvas" />}>
            <SealCard url={url} sealed={sealed} />
          </Suspense>

          <footer className="flex flex-wrap items-center justify-between gap-3">
            {sealed ? <SealedBadge /> : <span />}
            <span className="text-mono-s text-muted">
              Anchored on {networkLabel(view.network)} · protocol hisseki/v0
            </span>
          </footer>

          {!view.registeredInStudio && view.offchainAvailable && (
            <p className="text-body-s text-muted">
              This work was opened directly on the Hisseki protocol, so no title or files were published with it.
            </p>
          )}
        </section>
      </main>
    </>
  );
}

function ArtistLine({ view }: { view: VerificationView }) {
  const name = view.artistAlias ?? shortAddress(view.artist);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex size-6 items-center justify-center rounded-full bg-ink text-label-s text-on-ink" aria-hidden>
        {name.charAt(0).toUpperCase()}
      </span>
      <span className="text-label-m text-ink">{name}</span>
      {view.artistHandle && <span className="text-mono-s text-muted">@{view.artistHandle}</span>}
      <span className="text-body-s text-muted" aria-hidden>
        ·
      </span>
      <span className="text-body-s text-secondary">{formatMedium(view.medium)}</span>
    </div>
  );
}

function Metric({ value, unit, caption, divider }: { value: string; unit: string; caption: string; divider?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col px-4 py-3 ${divider ? "border-l border-hairline" : ""}`}>
      <dt className="sr-only">{caption}</dt>
      <dd className="text-display-m text-ink">
        {value} {unit}
      </dd>
      <dd className="text-body-s text-secondary">{caption}</dd>
    </div>
  );
}

function ModerationBanner({ moderation }: { moderation: VerificationView["moderation"] }) {
  if (moderation === "under_review") {
    return (
      <div role="status" className="border-b border-hairline bg-review-tint px-6 py-3 text-body-s text-review lg:px-12">
        <strong className="font-semibold">Under review.</strong> A moderator is checking reports about this work. The on-chain record below is unchanged.
      </div>
    );
  }
  if (moderation === "revoked") {
    return (
      <div role="status" className="border-b border-hairline bg-vermilion-tint px-6 py-3 text-body-s text-vermilion lg:px-12">
        <strong className="font-semibold">Seal withdrawn by Hisseki moderation.</strong> Stellar is immutable, so the on-chain evidence stays visible, but Hisseki no longer vouches for this process.
      </div>
    );
  }
  return null;
}

function PageSkeleton() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Reading the record from Stellar">
      <div className="flex items-center justify-between border-b border-hairline px-6 py-4 lg:px-12">
        <Lockup />
      </div>
      <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-6 py-8 lg:grid-cols-[minmax(0,784fr)_minmax(0,520fr)] lg:px-12">
        <div className="aspect-[784/776] rounded-md border border-hairline bg-canvas" />
        <div className="flex flex-col gap-4">
          <div className="h-4 w-48 rounded-xs bg-subtle" />
          <div className="h-12 w-3/4 rounded-xs bg-subtle" />
          <div className="h-20 rounded-md border border-hairline bg-canvas" />
          <div className="h-40 rounded-md border border-hairline bg-canvas" />
          <div className="h-40 rounded-md border border-hairline bg-canvas" />
        </div>
      </div>
    </div>
  );
}
