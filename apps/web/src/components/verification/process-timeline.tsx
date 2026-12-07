import { Suspense } from "react";
import { CopyPill } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { CodePill, NeutralPill, SealedPill, VerifiedPill } from "@/components/ui/pills";
import { formatGap, formatLedgerTime, formatShortLedgerTime, milestoneTitle, shortHash } from "@/lib/format";
import { checkEvidenceHash } from "@/lib/offchain";
import type { TimelineEntry } from "@/lib/verification-view";

/**
 * Verified process timeline. Compact rows on mobile (Figma 18:663), cards on
 * desktop (Figma 16:455). `sealWithdrawn` renders the closing entry without
 * the vermilion Sealed state, because Hisseki no longer vouches for it.
 */
export function ProcessTimeline({ entries, sealWithdrawn = false }: { entries: TimelineEntry[]; sealWithdrawn?: boolean }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby="timeline-heading">
      <h2 id="timeline-heading" className="text-overline text-secondary">
        Verified timeline
      </h2>
      {entries.length === 0 ? (
        <div className="rounded-md border border-dashed border-strong bg-canvas p-4 text-body-s text-secondary">
          The work is open on Stellar. No milestone has been recorded yet.
        </div>
      ) : (
        <ol className="flex flex-col">
          {entries.map((entry, i) => (
            <TimelineItem
              key={`${entry.kind}-${entry.ordinal}`}
              entry={entry}
              isLast={i === entries.length - 1}
              withdrawn={sealWithdrawn && entry.kind === "seal"}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function TimelineItem({ entry, isLast, withdrawn }: { entry: TimelineEntry; isLast: boolean; withdrawn: boolean }) {
  const isSeal = entry.kind === "seal";
  const sealed = isSeal && !withdrawn;
  const gap = entry.gapSeconds === null ? "Start" : `${formatGap(entry.gapSeconds)} later`;
  const state = sealed ? (
    <SealedPill size="xs" />
  ) : withdrawn ? (
    <NeutralPill>Seal withdrawn</NeutralPill>
  ) : (
    <VerifiedPill />
  );

  return (
    <li className="flex gap-3">
      <div className="flex w-3.5 shrink-0 flex-col items-center gap-1 pt-1 lg:w-5 lg:pt-[18px]" aria-hidden>
        <span
          className={`size-3 shrink-0 rounded-full lg:size-3.5 ${
            sealed ? "bg-vermilion" : isSeal ? "bg-secondary" : "border-2 border-ink bg-canvas"
          }`}
        />
        {!isLast && <span className="w-[1.5px] flex-1 bg-strong" />}
      </div>
      <article
        className={`flex min-w-0 flex-1 flex-col gap-1.5 pb-6 lg:mb-3 lg:gap-3 lg:rounded-md lg:border lg:bg-canvas lg:p-4 ${
          sealed ? "lg:border-vermilion" : "lg:border-hairline"
        }`}
      >
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-0.5 lg:items-center">
          <h3 className="text-heading-s break-words text-ink">
            M{entry.ordinal} · {isSeal ? "Final export" : milestoneTitle(entry.label)}
          </h3>
          <p className="col-start-1 row-start-2 text-mono-s text-secondary">
            <time dateTime={new Date(entry.timestamp * 1000).toISOString()}>
              <span className="hidden lg:inline">{formatLedgerTime(entry.timestamp)}</span>
              <span className="lg:hidden">{formatShortLedgerTime(entry.timestamp)}</span>
            </time>
            <span className="lg:hidden"> · {entry.gapSeconds === null ? "start" : formatGap(entry.gapSeconds)}</span>
          </p>
          <div className="col-start-2 row-start-1 flex shrink-0 items-center gap-1 lg:row-span-2">
            <span className="hidden lg:inline-flex">
              <NeutralPill>{gap}</NeutralPill>
            </span>
            {state}
          </div>
        </header>

        <div className="flex items-center gap-3">
          {entry.image && entry.kind === "milestone" && (
            <a
              href={entry.image.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block h-12 w-16 shrink-0 overflow-hidden rounded-xs border border-hairline bg-subtle lg:h-[72px] lg:w-24"
              aria-label={`Open capture for M${entry.ordinal} (opens in a new tab)`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- evidence is shown byte-exact */}
              <img src={entry.image.url} alt="" className="size-full object-cover" loading="lazy" />
            </a>
          )}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 lg:flex-col lg:items-start">
            <div className="flex items-center gap-2">
              <span className="hidden text-overline text-secondary lg:inline">Challenge</span>
              <CodePill code={entry.challengeCode} />
            </div>
            <LedgerLink ledger={entry.ledger} url={entry.ledgerUrl} />
          </div>
        </div>

        {(isSeal || entry.image) && (
          <div className="mt-1.5 flex flex-col gap-2 rounded-md border border-hairline bg-canvas px-3.5 py-3 lg:mt-0 lg:rounded-none lg:border-0 lg:border-t lg:px-0 lg:pt-3 lg:pb-0">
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
      <Icon name="external-link" size={12} label="opens Stellar Expert in a new tab" />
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
      return <p className="text-label-s text-secondary">Checking the published file against Stellar…</p>;
    case "match":
      return (
        <p className="inline-flex items-center gap-1 text-label-s text-verified">
          <Icon name="shield-check" size={14} />
          Published file matches the fingerprint on Stellar
        </p>
      );
    case "mismatch":
      return <p className="text-label-s text-vermilion">The published file does not match the fingerprint on Stellar.</p>;
    case "unavailable":
      return <p className="text-label-s text-secondary">The published file could not be checked right now.</p>;
  }
}
