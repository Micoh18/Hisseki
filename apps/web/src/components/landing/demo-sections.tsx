import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Seal, SealedBadge } from "@/components/ui/brand";
import { buttonClass } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { CodePill, ErrorPill, InProcessPill, NeutralPill, SealedPill, VerifiedPill } from "@/components/ui/pills";
import { siteUrl } from "@/lib/env";
import { formatGap, formatLedgerTime, formatMedium, milestoneTitle, shortAddress } from "@/lib/format";
import { networkLabel } from "@/lib/hisseki";
import type { TimelineEntry, VerificationView } from "@/lib/verification-view";
import { localizeGap, localizeUnit, type LandingCopy, type Locale } from "./copy";
import { loadDemoWork } from "./demo-work";
import { ProcessVideo, type LandingVideo } from "./media";
import { ChallengeStamp, Container, SectionHead, StampCaption, qrDataUri, spanLabel } from "./primitives";
import { FileRow } from "./sections";

function isSealed(view: VerificationView) {
  return view.status === "sealed" && view.moderation !== "revoked";
}

interface Localized {
  copy: LandingCopy;
  locale: Locale;
}

/* ------------------------------------------------------------------ */
/* Section 2 · the thesis trail: the demo work's, or a labeled example */
/* ------------------------------------------------------------------ */

export function ThesisTrail(props: Localized) {
  return (
    <Suspense fallback={<div className="mt-auto h-[94px] rounded-md border border-hairline bg-canvas" aria-hidden />}>
      <ThesisTrailData {...props} />
    </Suspense>
  );
}

async function ThesisTrailData({ copy, locale }: Localized) {
  const t = copy.problem;
  const demo = await loadDemoWork();
  if (demo.kind !== "found") {
    return (
      <FileRow name={t.file} note={t.exampleNote}>
        <CodePill code="HK-7F2A" />
        <span className="text-mono-s text-secondary">+26 h</span>
        <CodePill code="HK-19C4" />
        <span className="text-mono-s text-secondary">{localizeGap("+3 days", locale)}</span>
        <SealedPill />
      </FileRow>
    );
  }
  const { view } = demo;
  // Keep the strip on one line: first entries, then the last one.
  const entries = view.entries.length > 3 ? [view.entries[0]!, view.entries.at(-1)!] : view.entries;
  const skipped = view.entries.length - entries.length;

  return (
    <Link href={demo.path} className="mt-auto block rounded-md hover:[&>div]:border-ink">
      <span className="sr-only">{copy.preview.open}:</span>
      <FileRow name={view.title ?? t.file} note={t.liveNote(networkLabel(view.network))}>
        {entries.map((entry, i) => (
          <span key={`${entry.kind}-${entry.ordinal}`} className="flex items-center gap-2.5">
            {i > 0 && (
              <span className="text-mono-s whitespace-nowrap text-secondary">
                {skipped > 0 && i === entries.length - 1
                  ? `… ${t.more(skipped)}`
                  : localizeGap(formatGap(entry.gapSeconds ?? 0), locale)}
              </span>
            )}
            <CodePill code={entry.challengeCode} />
          </span>
        ))}
        {isSealed(view) ? <SealedPill /> : <InProcessPill />}
      </FileRow>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Section 3 · How it works: a real sequence, so a timeline            */
/* ------------------------------------------------------------------ */

export function HowItWorksSection({ copy, locale, video }: Localized & { video?: LandingVideo }) {
  const t = copy.how;
  const visuals = [
    <FirstChallenge key="1" copy={copy} />,
    <ProgressGap key="2" copy={copy} locale={locale} />,
    <SealProof key="3" copy={copy} />,
  ];
  const gaps = ["+26 h", localizeGap("+3 days", locale)];

  return (
    <section id="how-it-works" aria-labelledby="how-title" className="border-t border-hairline bg-canvas py-16 lg:py-28">
      <Container className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-20">
        <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-10 lg:self-start">
          <SectionHead id="how-title" title={t.title} lead={t.lead} />
          <Link href="/how-it-works" className="inline-flex items-center gap-2 self-start text-label-m text-ink underline decoration-strong underline-offset-4 hover:decoration-ink">
            {t.walkthrough}
          </Link>
          {video && <ProcessVideo video={video} caption={t.videoCaption} />}
        </div>

        <ol className="flex min-w-0 flex-col">
          {t.steps.map((step, i) => {
            const last = i === t.steps.length - 1;
            return (
              <li key={step.title} className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-4 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-x-5">
                <div className="flex flex-col items-center" aria-hidden>
                  <span
                    className={`flex size-11 shrink-0 items-center sm:size-14 justify-center rounded-full border-2 text-mono-m font-bold ${
                      last ? "border-vermilion bg-vermilion-tint text-vermilion" : "border-ink bg-canvas text-ink"
                    }`}
                  >
                    M{i + 1}
                  </span>
                  {!last && (
                    <span className="flex flex-1 flex-col items-center gap-2 py-3">
                      <span className="w-[3px] flex-1 rounded-full bg-ink" />
                      <span className="text-mono-s whitespace-nowrap text-secondary">{gaps[i]}</span>
                      <span className="w-[3px] flex-1 rounded-full bg-ink" />
                    </span>
                  )}
                </div>
                <div className={`flex flex-col gap-2 pt-3 ${last ? "" : "pb-14"}`}>
                  <h3 className="text-[22px] leading-[30px] font-semibold tracking-[-0.01em] text-ink">{step.title}</h3>
                  <p className="max-w-[52ch] text-body-l text-secondary">{step.body}</p>
                  <Suspense fallback={null}>
                    <div className="pt-3">{visuals[i]}</div>
                  </Suspense>
                </div>
              </li>
            );
          })}
        </ol>
      </Container>
    </section>
  );
}

async function FirstChallenge({ copy }: { copy: LandingCopy }) {
  const demo = await loadDemoWork();
  const first = demo.kind === "found" ? demo.view.entries[0] : undefined;
  if (!first) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Stamp code="HK-7F2A" ledger={54829102} />
        <span className="text-label-s text-muted">{copy.how.example}</span>
      </div>
    );
  }
  return <Stamp code={first.challengeCode} ledger={first.ledger} />;
}

/** The full stamp is wider than a phone's step column; phones get the compact one. */
function Stamp({ code, ledger }: { code: string; ledger: number }) {
  return (
    <>
      <ChallengeStamp code={code} ledger={ledger} className="max-sm:hidden" />
      <ChallengeStamp code={code} ledger={ledger} size="compact" className="sm:hidden" />
    </>
  );
}

async function ProgressGap({ copy, locale }: Localized) {
  const demo = await loadDemoWork();
  const second = demo.kind === "found" ? demo.view.entries[1] : undefined;
  const gap = second && second.gapSeconds !== null ? localizeGap(formatGap(second.gapSeconds), locale) : "+26 h";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle py-[5px] pr-3 pl-2.5 text-mono-s text-ink">
        <Icon name="clock" size={14} />
        {gap} · {copy.how.newLedger}
      </span>
      {second ? <LedgerLink entry={second} /> : <span className="text-label-s text-muted">{copy.how.example}</span>}
    </div>
  );
}

async function SealProof({ copy }: { copy: LandingCopy }) {
  const demo = await loadDemoWork();
  if (demo.kind !== "found" || !isSealed(demo.view)) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <SealedPill />
        <SealedBadge />
      </div>
    );
  }
  const qr = await qrDataUri(`${siteUrl()}${demo.path}`);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link href={demo.path} aria-label={copy.preview.open}>
        {/* eslint-disable-next-line @next/next/no-img-element -- generated inline SVG */}
        <img src={qr} width={64} height={64} alt="" />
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
      <span className="sr-only">(Stellar explorer)</span>
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Section 4 · public verification preview of the demo work           */
/* ------------------------------------------------------------------ */

export function VerificationPreview(props: Localized) {
  return (
    <Suspense fallback={null}>
      <VerificationPreviewData {...props} />
    </Suspense>
  );
}

const PREVIEW_ENTRIES = 4;

async function VerificationPreviewData({ copy, locale }: Localized) {
  const t = copy.preview;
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
    <section aria-labelledby="preview-title" className="border-t border-hairline bg-subtle py-16 lg:py-28">
      <Container className="flex flex-col gap-12 lg:gap-16">
        <SectionHead id="preview-title" title={t.title} lead={t.lead} />

        <div className="overflow-hidden rounded-lg border border-strong bg-canvas">
          <div className="flex items-center gap-4 border-b border-hairline bg-archive px-4 py-2 lg:px-6 lg:py-3">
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
              {t.recorded}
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
                    alt={view.title ? `${view.title}, ${t.finalExport}` : t.finalExport}
                    fill
                    unoptimized
                    sizes="(min-width: 1024px) 360px, 100vw"
                    className="object-cover"
                  />
                </div>
                {view.heroChallengeCode && view.heroLedger !== null && (
                  <StampCaption code={view.heroChallengeCode} ledger={view.heroLedger} note={t.stampNote} />
                )}
              </div>
            )}

            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-col gap-1">
                <p className="text-label-s text-secondary">{t.kicker}</p>
                <h3 className="font-serif text-[30px] leading-[36px] break-words text-ink">{view.title ?? t.untitled}</h3>
                <p className="text-body-s text-secondary">
                  {view.artistAlias ?? shortAddress(view.artist)}
                  {view.artistHandle && ` · @${view.artistHandle}`} · {formatMedium(view.medium)}
                </p>
              </div>

              <dl className="grid grid-cols-3 overflow-hidden rounded-md border border-hairline bg-archive">
                <Metric value={t.milestones(milestones)} caption={t.onStellar} />
                <Metric value={`${span.value} ${localizeUnit(span.unit, copy)}`} caption={t.ofProcess} divider />
                <Metric value={t.ledgers(view.distinctLedgers)} caption={t.distinct} divider />
              </dl>

              <ol className="flex flex-col" aria-label={t.timeline}>
                {shown.map((entry, i) => (
                  <PreviewEntry
                    key={`${entry.kind}-${entry.ordinal}`}
                    entry={entry}
                    isLast={i === shown.length - 1}
                    copy={copy}
                    locale={locale}
                  />
                ))}
              </ol>
              {view.entries.length > shown.length && (
                <p className="text-body-s text-secondary">{t.more(view.entries.length - shown.length)}</p>
              )}

              <Link href={path} className={buttonClass("ink", "m", "self-start")}>
                {t.open}
              </Link>
            </div>

            <div className="flex flex-col items-center gap-3 self-start rounded-md border border-hairline bg-subtle p-5 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- generated inline SVG */}
              <img src={qr} width={132} height={132} alt={url} className="rounded-xs bg-canvas p-2" />
              <p className="text-heading-s text-ink">{t.scan}</p>
              <p className="text-body-s text-secondary">{t.scanNote}</p>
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

function PreviewEntry({ entry, isLast, copy, locale }: Localized & { entry: TimelineEntry; isLast: boolean }): ReactNode {
  const t = copy.preview;
  const seal = entry.kind === "seal";
  return (
    <li className="flex gap-3">
      <span className="flex w-3 shrink-0 flex-col items-center pt-1.5" aria-hidden>
        {seal ? <Seal size={12} /> : <span className="size-2.5 shrink-0 rounded-full border-2 border-ink bg-canvas" />}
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
            <VerifiedPill>{t.fileVerified}</VerifiedPill>
          ) : entry.imageCheck === "mismatch" ? (
            <ErrorPill>{t.fileMismatch}</ErrorPill>
          ) : (
            <NeutralPill>{t.recordedPill}</NeutralPill>
          )}
        </div>
        <p className="text-mono-s text-secondary">
          <time dateTime={new Date(entry.timestamp * 1000).toISOString()}>{formatLedgerTime(entry.timestamp)}</time>
          {entry.gapSeconds === null ? ` · ${t.start}` : ` · ${localizeGap(formatGap(entry.gapSeconds), locale)}`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-xs bg-subtle px-1.5 text-mono-s text-ink">{entry.challengeCode}</span>
          <LedgerLink entry={entry} />
        </div>
      </div>
    </li>
  );
}
