import type { ReactNode } from "react";
import { Seal } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icon";
import { formatGap } from "@/lib/format";
import { LocalTime } from "./local-time";

/**
 * - anchoring: sent, waiting for the ledger (optimistic)
 * - verified: recorded on Stellar
 * - sealed: the closing record
 * - attention: recorded but something still needs the artist (e.g. upload retry)
 * - next: the step that comes next, not recorded yet
 */
export type MilestoneItemStatus = "anchoring" | "verified" | "sealed" | "attention" | "next";

export interface MilestoneListItem {
  key: string;
  /** "M1 · Start" */
  title: string;
  status: MilestoneItemStatus;
  /** Ledger close time, unix seconds. */
  timestamp?: number | null;
  /** Seconds since the previous item; null for the first. */
  gapSeconds?: number | null;
  challengeCode?: string | null;
  ledger?: number | null;
  ledgerUrl?: string | null;
  /** One line under the title, e.g. "Next step" or "Upload pending, retrying". */
  note?: string;
  /** Optional control, e.g. a retry button. */
  action?: ReactNode;
}

const STATE_LABEL: Record<Exclude<MilestoneItemStatus, "next">, string> = {
  anchoring: "Anchoring…",
  verified: "Verified",
  sealed: "Sealed",
  attention: "Needs attention",
};

/** The artist's own process timeline (Figma 15:446, wireframe 3 "Your process"). */
export function MilestoneList({
  items,
  emptyText = "No milestone recorded yet. Your first one starts the process.",
  className = "",
}: {
  items: MilestoneListItem[];
  emptyText?: string;
  className?: string;
}) {
  if (items.length === 0) {
    return (
      <p className={`rounded-md border border-dashed border-strong bg-canvas p-4 text-body-s text-secondary ${className}`}>
        {emptyText}
      </p>
    );
  }
  return (
    <ol className={`flex flex-col ${className}`} aria-label="Your process">
      {items.map((item, i) => (
        <MilestoneRow key={item.key} item={item} isLast={i === items.length - 1} />
      ))}
    </ol>
  );
}

function Marker({ status }: { status: MilestoneItemStatus }) {
  switch (status) {
    case "sealed":
      return <span className="size-3 rounded-full bg-vermilion" />;
    case "verified":
      return <span className="size-3 rounded-full border-2 border-ink bg-canvas" />;
    case "anchoring":
      return <span className="size-3 rounded-full border-2 border-dashed border-ink bg-canvas motion-safe:animate-spin" />;
    case "attention":
      return <span className="size-3 rounded-full border-2 border-review bg-review-tint" />;
    case "next":
      return (
        <span className="flex size-3.5 items-center justify-center rounded-full border-2 border-ink bg-canvas">
          <span className="size-1 rounded-full bg-ink" />
        </span>
      );
  }
}

function StateTag({ status }: { status: Exclude<MilestoneItemStatus, "next"> }) {
  if (status === "sealed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-vermilion-tint py-0.5 pr-2 pl-1.5 text-label-s text-vermilion">
        <Seal size={12} />
        {STATE_LABEL.sealed}
      </span>
    );
  }
  const tone =
    status === "verified" ? "text-verified" : status === "attention" ? "text-review" : "text-secondary";
  return (
    <span className={`inline-flex items-center gap-1 text-label-s ${tone}`}>
      {status === "verified" && <Icon name="check" size={12} />}
      {status === "anchoring" && <Icon name="clock" size={12} />}
      {STATE_LABEL[status]}
    </span>
  );
}

function MilestoneRow({ item, isLast }: { item: MilestoneListItem; isLast: boolean }) {
  const isNext = item.status === "next";
  return (
    <li className="flex gap-3" aria-current={isNext ? "step" : undefined}>
      <div className="flex w-3.5 shrink-0 flex-col items-center gap-1 pt-[5px]" aria-hidden>
        <Marker status={item.status} />
        {!isLast && <span className="min-h-4 w-[1.5px] flex-1 bg-strong" />}
      </div>
      <div
        className={`flex min-w-0 flex-1 flex-col gap-1.5 ${isLast ? "" : "pb-6"} ${
          isNext ? "mb-1 rounded-md border border-ink bg-canvas px-3 py-2.5" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h3 className="text-heading-s text-ink">{item.title}</h3>
          {item.status !== "next" && <StateTag status={item.status} />}
        </div>

        {(item.timestamp || item.gapSeconds != null || item.note) && (
          <p className="flex flex-wrap gap-x-1 text-mono-s text-secondary">
            {item.timestamp ? <LocalTime unixSeconds={item.timestamp} /> : null}
            {item.timestamp && item.gapSeconds != null ? <span aria-hidden>·</span> : null}
            {item.gapSeconds != null ? <span>{formatGap(item.gapSeconds)}</span> : null}
            {item.note ? (
              <span className="font-sans">
                {item.timestamp || item.gapSeconds != null ? "· " : ""}
                {item.note}
              </span>
            ) : null}
          </p>
        )}

        {(item.challengeCode || item.ledger) && (
          <div className="flex flex-wrap items-center gap-2">
            {item.challengeCode && (
              <span className="rounded-xs border border-hairline bg-subtle px-1.5 py-px text-mono-s text-ink" translate="no">
                {item.challengeCode}
              </span>
            )}
            {item.ledger ? <LedgerRef ledger={item.ledger} url={item.ledgerUrl ?? null} /> : null}
          </div>
        )}

        {item.action && <div className="pt-1">{item.action}</div>}
      </div>
    </li>
  );
}

function LedgerRef({ ledger, url }: { ledger: number; url: string | null }) {
  const text = `Ledger #${ledger}`;
  if (!url) return <span className="text-mono-s text-secondary">{text}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-xs text-mono-s text-secondary underline-offset-2 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-ink"
    >
      {text}
      <Icon name="external-link" size={12} label="opens Stellar Expert" />
    </a>
  );
}
