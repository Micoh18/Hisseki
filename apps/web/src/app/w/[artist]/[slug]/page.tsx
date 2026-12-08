import type { Metadata } from "next";
import { Lockup, Seal, SealedBadge } from "@/components/ui/brand";
import { CopyPill } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { InProcessPill, NeutralPill, SealedPill } from "@/components/ui/pills";
import { Disclosure } from "@/components/verification/disclosure";
import { GalleryProvider, GalleryStage, TimelapseControls, type GalleryMarker } from "@/components/verification/gallery";
import { ProcessTimeline } from "@/components/verification/process-timeline";
import { QrButton } from "@/components/verification/qr-tools";
import { ReportSlot } from "@/components/verification/report-slot";
import { ShareCard } from "@/components/verification/share-card";
import { StellarRecords, type StellarRecord } from "@/components/verification/stellar-records";
import { WhatHissekiVerifies } from "@/components/verification/what-hisseki-verifies";
import { siteUrl } from "@/lib/env";
import { formatBacking, formatMedium, formatSpan, milestoneTitle, shortAddress, shortHash } from "@/lib/format";
import { ledgerUrl, networkLabel } from "@/lib/hisseki";
import type { VerificationView } from "@/lib/verification-view";
import { SAMPLE_WORK, loadVerification, publicPath, readParams } from "./load";

/**
 * The whole page is served from static output: a work seen for the first time
 * is prerendered on that request, which is what lets a missing work answer a
 * real 404 (see load.ts). Data refreshes through the "minutes" cache profile.
 */
export const ensureStatic = "navigation";

export async function generateStaticParams() {
  return [SAMPLE_WORK];
}

export async function generateMetadata({ params }: PageProps<"/w/[artist]/[slug]">): Promise<Metadata> {
  const { artist, slug } = await readParams(params);
  const view = await loadVerification(artist, slug);
  const state = workState(view);
  const title = view.title ?? "Verified creative process";
  const backing = formatBacking(view.milestoneCount, view.spanSeconds);
  const lead =
    state === "withdrawn"
      ? `${view.status === "sealed" ? "Seal withdrawn" : "Withdrawn"} by Hisseki moderation · ${backing}`
      : view.status === "sealed"
        ? `Sealed by Hisseki · ${backing}`
        : `In process · ${backing} so far`;
  const description = `${lead}, anchored on ${networkLabel(view.network)}. Verify it without an account or wallet.`;
  return {
    title,
    description,
    alternates: { canonical: publicPath(artist, slug) },
    openGraph: { title, description, type: "article", url: publicPath(artist, slug), siteName: "Hisseki" },
    twitter: { card: "summary_large_image", title, description },
  };
}

type WorkState = "in_process" | "sealed" | "under_review" | "withdrawn";

/**
 * Moderation is read first: a work in process can be under review or revoked
 * too. `under_review` and `withdrawn` keep `view.status` for the wording.
 */
function workState(view: VerificationView): WorkState {
  if (view.moderation === "revoked") return "withdrawn";
  if (view.moderation === "under_review") return "under_review";
  return view.status === "sealed" ? "sealed" : "in_process";
}

export default async function VerificationPage({ params }: PageProps<"/w/[artist]/[slug]">) {
  const { artist, slug } = await readParams(params);
  const view = await loadVerification(artist, slug);

  const state = workState(view);
  const sealed = view.status === "sealed" && state !== "withdrawn";
  const path = publicPath(artist, slug);
  const url = `${siteUrl()}${path}`;
  const title = view.title ?? "Untitled";

  const markers: GalleryMarker[] = view.entries
    .filter((entry) => entry.marker)
    .map((entry) => ({
      ordinal: entry.ordinal,
      label: entry.kind === "seal" ? "Seal" : milestoneTitle(entry.label),
      atSeconds: entry.marker!.atSeconds,
      isSeal: entry.kind === "seal",
    }));

  return (
    <div className="flex min-h-full flex-col bg-archive">
      <header className="flex items-center justify-between gap-3 border-b border-hairline px-6 py-3.5 lg:px-12 lg:py-4">
        <span className="lg:hidden">
          <Lockup tagline={false} size={28} />
        </span>
        <span className="hidden lg:block">
          <Lockup />
        </span>
        <div className="flex items-center gap-2 lg:gap-3">
          <div className="flex items-center gap-2 rounded-full lg:border lg:border-hairline lg:bg-canvas lg:py-1 lg:pr-3 lg:pl-2">
            <StatePill state={state} sealedOnChain={view.status === "sealed"} />
            <span className="hidden text-label-s text-secondary lg:inline" aria-hidden>
              ·
            </span>
            <a
              href={view.contractUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1 text-label-s text-secondary hover:text-ink hover:underline lg:inline-flex"
            >
              Recorded on Stellar
              <Icon name="external-link" size={12} label="opens Stellar Expert in a new tab" />
            </a>
          </div>
          <QrButton variant="header" />
        </div>
      </header>

      <FileMismatchBanner files={view.mismatchedFiles} />
      <ModerationBanner state={state} sealedOnChain={view.status === "sealed"} />

      <GalleryProvider
        title={title}
        image={view.heroImage ? { url: view.heroImage.url, width: view.heroImage.width, height: view.heroImage.height } : null}
        imageWithheld={view.heroCheck === "mismatch"}
        timelapseUrl={view.timelapse?.url ?? null}
        timelapseHash={view.timelapseHash}
        sealed={view.status === "sealed"}
        markers={markers}
      >
        <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-8 px-6 pt-5 pb-6 lg:gap-10 lg:px-12 lg:py-8">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,784fr)_minmax(0,520fr)] lg:gap-10">
            <div className="flex min-w-0 flex-col gap-4">
              <GalleryStage routeLabel={`${new URL(siteUrl()).host}/w/${shortAddress(artist)}/${slug}`} />
              <TimelapseControls className="hidden lg:flex" />
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-col gap-1 lg:gap-2">
                <p className="hidden text-overline text-secondary lg:block">Proof of human process · Artwork record</p>
                <h1 className="text-display-m break-words text-ink lg:text-display-l">{title}</h1>
                <ArtistLine view={view} />
              </div>

              <Backing view={view} state={state} />

              <TimelapseControls className="lg:hidden" />

              <div className="pt-1.5 lg:pt-0">
                <ProcessTimeline entries={view.entries} sealWithdrawn={state === "withdrawn"} />
              </div>

              <div className="flex flex-col gap-3 lg:hidden">
                <StellarPanel view={view} />
                <WhatHissekiVerifies />
              </div>

              <ShareCard url={url} slug={slug} title={title} sealed={sealed} explorerUrl={view.contractUrl}>
                <ReportSlot artist={artist} slug={slug} />
              </ShareCard>

              <OffchainNote view={view} />

              <footer className="flex flex-col items-center gap-1.5 pt-1 lg:flex-row lg:justify-between lg:pt-0">
                {sealed ? <SealedBadge /> : <span className="hidden lg:block" />}
                <span className="text-center text-mono-s text-secondary">
                  Anchored on {networkLabel(view.network)} · protocol hisseki/v0
                </span>
              </footer>
            </div>
          </div>

          <div className="hidden flex-col gap-3 lg:flex">
            <StellarPanel view={view} />
            <WhatHissekiVerifies />
          </div>
        </main>
      </GalleryProvider>
    </div>
  );
}

function StatePill({ state, sealedOnChain }: { state: WorkState; sealedOnChain: boolean }) {
  switch (state) {
    case "sealed":
      return <SealedPill />;
    case "under_review":
      return sealedOnChain ? <SealedPill /> : <InProcessPill />;
    case "withdrawn":
      return <NeutralPill>{sealedOnChain ? "Seal withdrawn" : "Withdrawn"}</NeutralPill>;
    case "in_process":
      return <InProcessPill />;
  }
}

function ArtistLine({ view }: { view: VerificationView }) {
  const name = view.artistAlias ?? shortAddress(view.artist);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="hidden size-6 items-center justify-center rounded-full bg-ink text-label-s text-on-ink lg:flex" aria-hidden>
        {name.charAt(0).toUpperCase()}
      </span>
      <span className="text-body-s text-secondary lg:text-label-m lg:text-ink" title={view.artistAlias ? undefined : view.artist}>
        {name}
      </span>
      {view.artistHandle && <span className="text-body-s text-secondary lg:text-mono-s lg:text-secondary">@{view.artistHandle}</span>}
      <span className="text-body-s text-secondary" aria-hidden>
        ·
      </span>
      <span className="text-body-s text-secondary">{formatMedium(view.medium)}</span>
    </div>
  );
}

/**
 * The seal never stands alone: it is always shown with the record that backs
 * it, "N milestones · N days". Mobile: one pill (Figma 18:729). Desktop: the
 * three-metric strip (Figma 16:575).
 */
function Backing({ view, state }: { view: VerificationView; state: WorkState }) {
  const span = formatSpan(view.spanSeconds);
  const ledgers = `${view.distinctLedgers} ${view.distinctLedgers === 1 ? "ledger" : "ledgers"}`;
  const milestones = `${view.milestoneCount} ${view.milestoneCount === 1 ? "milestone" : "milestones"}`;
  const sealed = view.status === "sealed" && state !== "withdrawn";

  return (
    <>
      <div className="flex flex-col items-start gap-3 lg:hidden">
        <p className="flex w-full items-center justify-center gap-2 rounded-full border border-hairline bg-canvas px-3 py-2.5 text-center text-mono-s text-ink">
          {sealed && <Seal size={16} />}
          <span>
            {milestones} · {view.spanSeconds > 0 ? `${span.value} ${span.unit}` : "just started"} · {ledgers}
          </span>
        </p>
        <a
          href={view.contractUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas px-3 py-1 text-label-s text-secondary"
        >
          Recorded on Stellar
          <Icon name="external-link" size={12} label="opens Stellar Expert in a new tab" />
        </a>
      </div>

      <dl className="hidden grid-cols-3 overflow-hidden rounded-md border border-hairline bg-canvas lg:grid">
        <Metric value={String(view.milestoneCount)} unit={view.milestoneCount === 1 ? "milestone" : "milestones"} caption={view.status === "sealed" ? "recorded" : "so far"} />
        {view.spanSeconds > 0 ? (
          <Metric value={span.value} unit={span.unit} caption="of process" divider />
        ) : (
          <Metric value="Just" unit="started" caption="one milestone so far" divider />
        )}
        <Metric value={String(view.distinctLedgers)} unit={view.distinctLedgers === 1 ? "ledger" : "ledgers"} caption="on Stellar" divider />
      </dl>
    </>
  );
}

function Metric({ value, unit, caption, divider }: { value: string; unit: string; caption: string; divider?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col-reverse px-4 py-3 ${divider ? "border-l border-hairline" : ""}`}>
      <dt className="text-body-s text-secondary">{caption}</dt>
      <dd className="text-display-m truncate text-ink">
        {value} {unit}
      </dd>
    </div>
  );
}

function StellarPanel({ view }: { view: VerificationView }) {
  const records: StellarRecord[] = view.entries.map((entry) => ({
    step: entry.kind === "seal" ? `M${entry.ordinal} · Seal` : `M${entry.ordinal} · ${milestoneTitle(entry.label)}`,
    challengeCode: entry.challengeCode,
    challengeId: entry.challengeId,
    salt: entry.salt,
    issuedLedger: entry.issuedLedger,
    issuedAt: entry.issuedAt,
    recordedLedger: entry.ledger,
    recordedAt: entry.timestamp,
    issuedLedgerUrl: ledgerUrl(view.network, entry.issuedLedger),
    recordedLedgerUrl: entry.ledgerUrl,
    hashes: entry.hashes,
  }));
  const hasSeal = view.entries.some((entry) => entry.kind === "seal");
  const summary = `${view.milestoneCount} ${view.milestoneCount === 1 ? "milestone" : "milestones"}${hasSeal ? " + seal" : ""}`;

  return (
    <Disclosure
      title="Recorded on Stellar"
      aside={
        <>
          <span className="hidden items-center gap-1 text-label-s text-secondary sm:inline-flex">
            {summary}
          </span>
          {view.network !== "mainnet" && <NeutralPill>{networkLabel(view.network).replace("Stellar ", "")}</NeutralPill>}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-s text-secondary">
          Everything below is read from the Hisseki contract on {networkLabel(view.network)}
          {view.network === "testnet" ? ", Stellar's public test network" : ""}. Each row is one transaction the artist
          signed; the explorer links let you check it without trusting this page.
        </p>
        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
          <dt className="text-label-s text-secondary">Contract</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <CopyPill value={view.contractId} display={shortHash(view.contractId, 10, 6)} label="contract id" />
            <a
              href={view.contractUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-label-s text-secondary hover:text-ink hover:underline"
            >
              Stellar Expert
              <Icon name="external-link" size={12} label="opens in a new tab" />
            </a>
          </dd>
          <dt className="text-label-s text-secondary">Work id</dt>
          <dd className="min-w-0">
            <CopyPill value={view.workId} display={`${shortAddress(view.artist)}/${view.slug}`} label="work id" />
          </dd>
        </dl>
        {records.length === 0 ? (
          <p className="text-body-s text-secondary">No milestone has been recorded yet.</p>
        ) : (
          <StellarRecords workId={view.workId} contractId={view.contractId} records={records} />
        )}
      </div>
    </Disclosure>
  );
}

/**
 * Loud, first thing on the page: a published file no longer hashes to the
 * digest anchored on Stellar. The chain record is intact; the file is not.
 */
function FileMismatchBanner({ files }: { files: string[] }) {
  if (files.length === 0) return null;
  const list = files.length === 1 ? `The ${files[0]}` : `These files (${files.join(", ")})`;
  return (
    <div role="alert" className="border-b border-error bg-error-tint px-6 py-3 text-body-s text-error lg:px-12">
      <strong className="font-semibold">A published file does not match its fingerprint on Stellar.</strong> {list}{" "}
      stored by Hisseki {files.length === 1 ? "is" : "are"} not the bytes the artist anchored, so{" "}
      {files.length === 1 ? "it is" : "they are"} not shown and not verified. The on-chain record below is unchanged.
    </div>
  );
}

function ModerationBanner({ state, sealedOnChain }: { state: WorkState; sealedOnChain: boolean }) {
  if (state === "under_review") {
    return (
      <div role="status" className="border-b border-hairline bg-review-tint px-6 py-3 text-body-s text-review lg:px-12">
        <strong className="font-semibold">Under review.</strong> A moderator is checking reports about this work. The on-chain
        record below is unchanged{sealedOnChain ? ", and the seal stands until a decision is made" : ""}.
      </div>
    );
  }
  if (state === "withdrawn") {
    return (
      <div role="status" className="border-b border-hairline bg-subtle px-6 py-3 text-body-s text-ink lg:px-12">
        <strong className="font-semibold">{sealedOnChain ? "Seal withdrawn" : "Withdrawn"} by Hisseki moderation.</strong>{" "}
        Stellar is immutable, so the on-chain evidence stays visible, but Hisseki no longer vouches for this process.
      </div>
    );
  }
  return null;
}

function OffchainNote({ view }: { view: VerificationView }) {
  if (!view.offchainAvailable) {
    return (
      <p className="text-body-s text-secondary">
        Published files are unavailable right now. The on-chain record above is complete and read live from Stellar.
      </p>
    );
  }
  if (!view.registeredInStudio) {
    return (
      <p className="text-body-s text-secondary">
        This work was opened directly on the Hisseki protocol, so no title or files were published with it. The on-chain
        record above is complete.
      </p>
    );
  }
  return null;
}
