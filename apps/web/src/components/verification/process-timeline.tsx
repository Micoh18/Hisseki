import { Suspense } from "react";
import { CopyPill } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { CodePill, NeutralPill, SealedPill, VerifiedPill } from "@/components/ui/pills";
import { formatGap, formatLedgerTime, milestoneTitle, shortHash } from "@/lib/format";
import { checkEvidenceHash } from "@/lib/offchain";
import type { TimelineEntry } from "@/lib/verification-view";

export function ProcessTimeline({ entries }: { entries: TimelineEntry[] }) {
  if (entries.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-strong bg-canvas p-4 text-body-s text-secondary">
        The work is open on Stellar. No milestone has been recorded yet.
      </div>
    );
  }
  return (
    <ol className="flex flex-col" aria-label="Verified process timeline">
      {entries.map((entry, i) => (
        <TimelineItem key={`${entry.kind}-${entry.ordinal}`} entry={entry} isLast={i === entries.length - 1} />
      ))}
    </ol>
  );
}

function TimelineItem({ entry, isLast }: { entry: TimelineEntry; isLast: boolean }) {
  const sealed = entry.kind === "seal";
  return (
    <li className="flex gap-3">
      <div className="flex w-5 shrink-0 flex-col items-center gap-1 pt-[18px]" aria-hidden>
        <span
          className={`size-3.5 shrink-0 rounded-full ${
            sealed ? "bg-vermilion" : "border-2 border-ink bg-canvas"
          }`}
        />
        {!isLast && <span className="w-[1.5px] flex-1 bg-strong" />}
      </div>
      <article
        className={`mb-3 flex min-w-0 flex-1 flex-col gap-3 rounded-md border bg-canvas p-4 ${
          sealed ? "border-vermilion" : "border-hairline"
        }`}
      >
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="text-heading-s text-ink">
              M{entry.ordinal} · {milestoneTitle(entry.label)}
            </h3>
            <time className="text-mono-s text-muted" dateTime={new Date(entry.timestamp * 1000).toISOString()}>
              {formatLedgerTime(entry.timestamp)}
            </time>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <NeutralPill>{entry.gapSeconds === null ? "Start" : `${formatGap(entry.gapSeconds)} later`}</NeutralPill>
            {sealed ? <SealedPill size="xs" /> : <VerifiedPill />}
          </div>
        </header>

        <div className="flex items-center gap-3">
          {entry.image && entry.kind === "milestone" && (
            <a
              href={entry.image.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block h-[72px] w-24 shrink-0 overflow-hidden rounded-xs border border-hairline bg-subtle"
              aria-label={`Open capture for M${entry.ordinal}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- evidence is shown byte-exact */}
              <img src={entry.image.url} alt="" className="size-full object-cover" loading="lazy" />
            </a>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-overline text-muted">Challenge</span>
              <CodePill code={entry.challengeCode} />
            </div>
            <LedgerLink ledger={entry.ledger} url={entry.ledgerUrl} />
          </div>
        </div>

        {(sealed || entry.image) && (
          <div className="flex flex-col gap-2 border-t border-hairline pt-3">
            {entry.hashes.map((hash) => (
              <div key={hash.label} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-label-s text-secondary">{hash.label} · SHA-256</span>
                <CopyPill value={hash.sha256} display={shortHash(hash.sha256)} label={`${hash.label} hash`} />
              </div>
            ))}
            {entry.image && (
              <Suspense fallback={<HashStatus state="checking" />}>
                <EvidenceCheck url={entry.image.url} anchored={entry.hashes[0]!.sha256} />
              </Suspense>
            )}
          </div>
        )}
      </article>
    </li>
  );
}

function LedgerLink({ ledger, url }: { ledger: number; url: string | null }) {
  const text = `Ledger #${ledger}`;
  if (!url) return <span className="text-mono-s text-secondary">{text}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex w-fit items-center gap-1 text-mono-s text-secondary underline-offset-2 hover:text-ink hover:underline"
    >
      {text}
      <Icon name="external-link" size={12} label="opens Stellar Expert" />
    </a>
  );
}

async function EvidenceCheck({ url, anchored }: { url: string; anchored: string }) {
  const result = await checkEvidenceHash(url, anchored);
  return <HashStatus state={result} />;
}

function HashStatus({ state }: { state: "checking" | "match" | "mismatch" | "unavailable" }) {
  switch (state) {
    case "checking":
      return <p className="text-label-s text-muted">Checking the published file against Stellar…</p>;
    case "match":
      return (
        <p className="inline-flex items-center gap-1 text-label-s text-verified">
          <Icon name="shield-check" size={14} />
          Published file matches the fingerprint on Stellar
        </p>
      );
    case "mismatch":
      return (
        <p className="text-label-s text-vermilion">
          The published file does not match the fingerprint on Stellar.
        </p>
      );
    case "unavailable":
      return <p className="text-label-s text-muted">The published file could not be checked right now.</p>;
  }
}
