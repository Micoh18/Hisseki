import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { SealedBadge } from "@/components/ui/brand";
import { buttonClass } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { CodePill, ErrorPill, InProcessPill, NeutralPill, SealedPill, VerifiedPill } from "@/components/ui/pills";
import { siteUrl } from "@/lib/env";
import { formatGap, formatLedgerTime, formatMedium, milestoneTitle, shortAddress } from "@/lib/format";
import { networkLabel } from "@/lib/hisseki";
import type { TimelineEntry, VerificationView } from "@/lib/verification-view";
import { loadDemoWork } from "./demo-work";
import { ProcessVideo, type LandingVideo } from "./media";
import { ChallengeStamp, Container, SectionHead, StampCaption, qrDataUri, spanLabel } from "./primitives";

function isSealed(view: VerificationView) {
  return view.status === "sealed" && view.moderation !== "revoked";
}

/* ------------------------------------------------------------------ */
/* Section 2 · the thesis card's trail, read from the demo work       */
/* ------------------------------------------------------------------ */

export function ThesisTrail() {
  return (
    <Suspense fallback={<div className="h-[74px] rounded-md border border-hairline bg-archive" aria-hidden />}>
      <ThesisTrailData />
    </Suspense>
  );
}

async function ThesisTrailData() {
  const demo = await loadDemoWork();
  if (demo.kind !== "found") return null;
  const { view } = demo;
  // Keep the strip on one line: first entries, then the last one.
  const entries = view.entries.length > 3 ? [view.entries[0]!, view.entries.at(-1)!] : view.entries;
  const skipped = view.entries.length - entries.length;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-mono-xs text-secondary">Live from the demo work · codes read from {networkLabel(view.network)}</p>
      <Link
        href={demo.path}
        className="flex flex-wrap items-center gap-2.5 rounded-md border border-hairline bg-archive px-4 py-3 hover:border-strong"
      >
        <span className="sr-only">Open the demo work&apos;s process record:</span>
        {entries.map((entry, i) => (
          <span key={`${entry.kind}-${entry.ordinal}`} className="flex items-center gap-2.5">
            {i > 0 && (
              <span className="text-mono-s whitespace-nowrap text-secondary">
                {skipped > 0 && i === entries.length - 1 ? `… ${skipped} more →` : `${formatGap(entry.gapSeconds ?? 0)} →`}
              </span>
            )}
            <CodePill code={entry.challengeCode} />
          </span>
        ))}
        {isSealed(view) ? <SealedPill /> : <InProcessPill />}
      </Link>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section 3 · How it works, with step visuals from the demo work     */
/* ------------------------------------------------------------------ */

const STEPS = [
  {
    title: "A challenge on the canvas",
    body: "Hisseki issues a unique code tied to a moment on Stellar. You keep it visible on a layer or a corner of your canvas.",
  },
  {
    title: "Progress over time",
    body: "Hours or days later you record progress with a new challenge. The distance between those moments is the proof.",
  },
  {
    title: "A seal anyone can check",
    body: "You seal the final export and the timelapse. You get a link and a QR code anyone can open without an account.",
  },
];

export function HowItWorksSection({ video }: { video?: LandingVideo }) {
  const visuals = [<FirstChallenge key="1" />, <ProgressGap key="2" />, <SealProof key="3" />];
  const steps = (
    <ol className={video ? "flex flex-1 flex-col gap-9" : "grid gap-9 lg:grid-cols-3 lg:gap-8"}>
      {STEPS.map((step, i) => (
        <li key={step.title} className="flex flex-col gap-3.5">
          <div className="flex items-start gap-5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-strong bg-canvas text-mono-m text-ink">
              {String(i + 1).padStart(2, "0")}
            </span>
            <div className="flex flex-col gap-1.5 pt-2.5">
              <h3 className="text-heading-m tracking-[-0.005em] text-ink">{step.title}</h3>
              <p className="text-body-m text-secondary">{step.body}</p>
            </div>
          </div>
          <Suspense fallback={null}>
            <div className="sm:pl-16">{visuals[i]}</div>
          </Suspense>
        </li>
      ))}
    </ol>
  );

  return (
    <section id="how-it-works" aria-labelledby="how-title" className="bg-canvas py-14 lg:py-[88px]">
      <Container className="flex flex-col gap-8 lg:gap-11">
        <SectionHead
          id="how-title"
          eyebrow="How it works"
          title="Three moments. One verifiable trail."
          lead="No change to how you work: you draw as always and Hisseki records the time."
        />
        {video ? (
          <div className="flex flex-col gap-10 lg:flex-row lg:items-center lg:gap-16">
            {steps}
            <ProcessVideo video={video} caption="The process over time: sketch → progress → final work" />
          </div>
        ) : (
          steps
        )}
        <Link href="/how-it-works" className="inline-flex items-center gap-2 self-start text-label-m text-ink hover:underline">
          The full walkthrough, and what Hisseki does not prove
          <Icon name="arrow-right" size={16} />
        </Link>
      </Container>
    </section>
  );
}

async function FirstChallenge() {
  const demo = await loadDemoWork();
  const first = demo.kind === "found" ? demo.view.entries[0] : undefined;
  if (!first) return null;
  return <ChallengeStamp code={first.challengeCode} ledger={first.ledger} />;
}

async function ProgressGap() {
  const demo = await loadDemoWork();
  const second = demo.kind === "found" ? demo.view.entries[1] : undefined;
  if (!second || second.gapSeconds === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle py-[5px] pr-3 pl-2.5 text-mono-s text-ink">
        <Icon name="clock" size={14} />
        {formatGap(second.gapSeconds)} · new ledger
      </span>
      <LedgerLink entry={second} />
    </div>
  );
}

async function SealProof() {
  const demo = await loadDemoWork();
  if (demo.kind !== "found" || !isSealed(demo.view)) return null;
  const qr = await qrDataUri(`${siteUrl()}${demo.path}`);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={demo.path} aria-label="Open the demo work's verification page">
        {/* eslint-disable-next-line @next/next/no-img-element -- generated inline SVG */}
        <img src={qr} width={56} height={56} alt="" />
      </Link>
      <SealedPill />
      <SealedBadge />
    </div>
  );
}

function LedgerLink({ entry }: { entry: TimelineEntry }) {
  const label = `Ledger #${entry.ledger}`;
  if (!entry.ledgerUrl) return <span className="text-mono-s text-secondary">{label}</span>;
  return (
    <a
      href={entry.ledgerUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-mono-s text-secondary hover:text-ink hover:underline"
    >
      {label}
      <Icon name="external-link" size={12} />
      <span className="sr-only">(opens Stellar explorer)</span>
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Section 4 · public verification preview of the demo work           */
/* ------------------------------------------------------------------ */

export function VerificationPreview() {
  return (
    <Suspense fallback={null}>
      <VerificationPreviewData />
    </Suspense>
  );
}

const PREVIEW_ENTRIES = 4;

async function VerificationPreviewData() {
  const demo = await loadDemoWork();
  if (demo.kind !== "found") return null;
  const { view, path } = demo;
  const url = `${siteUrl()}${path}`;
  const sealed = isSealed(view);
  const milestones = view.entries.filter((entry) => entry.kind === "milestone").length;
  const span = spanLabel(view.spanSeconds);
  const shown = view.entries.slice(0, PREVIEW_ENTRIES);
  const qr = await qrDataUri(url);
  const host = new URL(siteUrl()).host;

  return (
    <section aria-labelledby="preview-title" className="bg-subtle py-14 lg:py-[88px]">
      <Container className="flex flex-col gap-8 lg:gap-11">
        <SectionHead
          id="preview-title"
          eyebrow="Public verification"
          title="Anyone can check it. No account, no wallet."
          lead="This is the link you share with clients, galleries and contests. Codes, ledgers and times below are read live from Stellar; the title, artist name and image come from Hisseki's database, and the image is re-hashed against its fingerprint on Stellar before it is shown."
        />

        <div className="overflow-hidden rounded-lg border border-hairline bg-canvas shadow-gallery">
          <div className="flex items-center gap-4 border-b border-hairline bg-archive px-4 py-2 lg:px-6 lg:py-3">
            <span className="hidden gap-1.5 sm:flex" aria-hidden>
              <span className="size-2.5 rounded-full bg-strong" />
              <span className="size-2.5 rounded-full bg-strong" />
              <span className="size-2.5 rounded-full bg-strong" />
            </span>
            <span className="flex min-w-0 items-center gap-1.5 rounded-full border border-hairline bg-canvas px-3 py-1 text-mono-s text-secondary">
              <Icon name="link" size={14} />
              <span className="truncate">
                {host}/w/{shortAddress(view.artist)}/{view.slug}
              </span>
            </span>
            <a
              href={view.contractUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto hidden items-center gap-1 rounded-full border border-hairline bg-canvas px-2.5 py-1 text-label-s text-secondary hover:underline sm:inline-flex"
            >
              Recorded on Stellar
              <Icon name="external-link" size={12} />
            </a>
          </div>

          <div
            className={`grid gap-8 p-5 lg:p-8 ${view.heroImage ? "lg:grid-cols-[360px_minmax(0,1fr)_248px]" : "lg:grid-cols-[minmax(0,1fr)_248px]"}`}
          >
            {view.heroImage && (
              <div className="flex flex-col gap-3">
                <div className="relative aspect-[6/5] overflow-hidden rounded-xs bg-subtle">
                  <Image
                    src={view.heroImage.url}
                    alt={view.title ? `${view.title}, final export` : "Final export of the demo work"}
                    fill
                    unoptimized
                    sizes="(min-width: 1024px) 360px, 100vw"
                    className="object-cover"
                  />
                </div>
                {view.heroChallengeCode && view.heroLedger !== null && (
                  <StampCaption code={view.heroChallengeCode} ledger={view.heroLedger} />
                )}
              </div>
            )}

            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-col gap-1">
                <p className="text-overline text-secondary">Proof of human process · Artwork record</p>
                <h3 className="font-serif text-[30px] leading-[36px] break-words text-ink">{view.title ?? "Untitled"}</h3>
                <p className="text-body-s text-secondary">
                  {view.artistAlias ?? shortAddress(view.artist)}
                  {view.artistHandle && ` · @${view.artistHandle}`} · {formatMedium(view.medium)}
                </p>
              </div>

              <dl className="grid grid-cols-3 overflow-hidden rounded-md border border-hairline bg-archive">
                <Metric value={`${milestones} ${milestones === 1 ? "milestone" : "milestones"}`} caption="on Stellar" />
                <Metric value={`${span.value} ${span.unit}`} caption="of process" divider />
                <Metric
                  value={`${view.distinctLedgers} ${view.distinctLedgers === 1 ? "ledger" : "ledgers"}`}
                  caption="distinct"
                  divider
                />
              </dl>

              <ol className="flex flex-col" aria-label="Process timeline">
                {shown.map((entry, i) => (
                  <PreviewEntry key={`${entry.kind}-${entry.ordinal}`} entry={entry} isLast={i === shown.length - 1} />
                ))}
              </ol>
              {view.entries.length > shown.length && (
                <p className="text-body-s text-secondary">
                  {view.entries.length - shown.length} more on the full verification page.
                </p>
              )}

              <Link href={path} className={buttonClass("ink", "m", "self-start")}>
                Open the verification page
                <Icon name="arrow-right" size={16} />
              </Link>
            </div>

            <div className="flex flex-col items-center gap-3 self-start rounded-md border border-hairline bg-subtle p-5 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- generated inline SVG */}
              <img src={qr} width={132} height={132} alt={`QR code linking to ${url}`} className="rounded-xs bg-canvas p-2" />
              <p className="text-heading-s text-ink">Scan to verify</p>
              <p className="text-body-s text-secondary">Opens on any phone, no account or wallet.</p>
              {sealed && <SealedBadge />}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

function Metric({ value, caption, divider }: { value: string; caption: string; divider?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col px-3 py-2.5 lg:px-4 ${divider ? "border-l border-hairline" : ""}`}>
      <dt className="sr-only">{caption}</dt>
      <dd className="font-serif text-[20px] leading-[26px] text-ink lg:text-display-s">{value}</dd>
      <dd className="text-body-s text-secondary">{caption}</dd>
    </div>
  );
}

function PreviewEntry({ entry, isLast }: { entry: TimelineEntry; isLast: boolean }): ReactNode {
  const seal = entry.kind === "seal";
  return (
    <li className="flex gap-3">
      <span className="flex w-3 shrink-0 flex-col items-center pt-1.5" aria-hidden>
        <span className={`size-2.5 shrink-0 rounded-full ${seal ? "bg-vermilion" : "border-2 border-ink bg-canvas"}`} />
        {!isLast && <span className="w-px flex-1 bg-strong" />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-label-m text-ink">
            M{entry.ordinal} · {milestoneTitle(entry.label)}
          </h4>
          {seal ? (
            <SealedPill size="xs" />
          ) : entry.imageCheck === "match" ? (
            <VerifiedPill>File verified</VerifiedPill>
          ) : entry.imageCheck === "mismatch" ? (
            <ErrorPill>File mismatch</ErrorPill>
          ) : (
            <NeutralPill>Recorded</NeutralPill>
          )}
        </div>
        <p className="text-mono-s text-secondary">
          <time dateTime={new Date(entry.timestamp * 1000).toISOString()}>{formatLedgerTime(entry.timestamp)}</time>
          {entry.gapSeconds === null ? " · start" : ` · ${formatGap(entry.gapSeconds)}`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-xs bg-subtle px-1.5 text-mono-s text-ink">{entry.challengeCode}</span>
          <LedgerLink entry={entry} />
        </div>
      </div>
    </li>
  );
}
