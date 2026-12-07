import Link from "next/link";
import { Seal } from "@/components/ui/brand";
import { buttonClass } from "@/components/ui/button";
import { CopyLinkButton } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { formatSpan } from "@/lib/format";
import { LocalTime } from "./local-time";

export interface WorkCardProps {
  title: string;
  /** Where "Continue" (or the title) leads, e.g. `/studio/works/[slug]`. */
  href: string;
  /** "Digital illustration" */
  mediumLabel: string;
  status: "in_process" | "sealed";
  milestoneCount: number;
  /** Unix seconds. */
  openedAt: number;
  lastMilestoneAt?: number | null;
  sealedAt?: number | null;
  /** First milestone → seal, from the chain. */
  spanSeconds?: number | null;
  /** Latest capture or final export. Without it the cover shows an empty state. */
  coverUrl?: string | null;
  /** Sealed works: public page URL to copy. */
  shareUrl?: string;
  /** Sealed works: where "View QR" leads. */
  qrHref?: string;
  className?: string;
}

/** Start · Progress · Seal. Sealing unlocks after two milestones. */
function stepsDone(status: WorkCardProps["status"], count: number) {
  if (status === "sealed") return 3;
  return Math.min(count, 2);
}

function nextStep(count: number) {
  if (count === 0) return "Next: M1 · Start";
  if (count === 1) return "Next: M2 · Progress";
  return "Next: another milestone, or close and seal";
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Artwork Card (Figma 14:413): sealed, in process (n/3) and draft. */
export function WorkCard({
  title,
  href,
  mediumLabel,
  status,
  milestoneCount,
  openedAt,
  lastMilestoneAt,
  sealedAt,
  spanSeconds,
  coverUrl,
  shareUrl,
  qrHref,
  className = "",
}: WorkCardProps) {
  const sealed = status === "sealed";
  const draft = !sealed && milestoneCount === 0;
  const done = stepsDone(status, milestoneCount);
  const span = spanSeconds ? formatSpan(spanSeconds) : null;

  return (
    <article className={`flex flex-col overflow-hidden rounded-lg border border-hairline bg-canvas ${className}`}>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-subtle">
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- evidence is shown byte-exact
          <img src={coverUrl} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 text-secondary">
            <Icon name="image" size={20} />
            <span className="text-label-s">{draft ? "No capture yet" : "No preview"}</span>
          </div>
        )}
        {sealed && (
          <span className="absolute top-4 left-4 inline-flex items-center gap-1 rounded-full bg-canvas py-1 pr-2.5 pl-1.5 text-label-s text-vermilion">
            <Seal size={20} />
            Sealed
          </span>
        )}
      </div>

      <div className="flex flex-col gap-3 p-5 md:p-6">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="truncate text-display-s text-ink">
            <Link
              href={href}
              className="rounded-xs hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {title}
            </Link>
          </h3>
          <p className="text-body-s text-secondary">
            {mediumLabel} ·{" "}
            {sealed && sealedAt ? (
              <>
                sealed <LocalTime unixSeconds={sealedAt} format="date" />
              </>
            ) : lastMilestoneAt ? (
              <>
                last milestone <LocalTime unixSeconds={lastMilestoneAt} />
              </>
            ) : (
              <>
                started <LocalTime unixSeconds={openedAt} />
              </>
            )}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2">
          {sealed ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-verified-tint px-3 py-1 text-label-s text-verified">
              <Icon name="shield-check" size={14} />
              Verified on Stellar
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-3 py-1 text-label-s text-secondary">
              <span className="size-2 rounded-full border-[1.5px] border-secondary" aria-hidden />
              {draft ? "Draft" : "In process"}
            </span>
          )}
          <span className="text-mono-s text-secondary">
            {sealed
              ? [plural(milestoneCount, "milestone", "milestones"), span ? `${span.value} ${span.unit}` : null]
                  .filter(Boolean)
                  .join(" · ")
              : milestoneCount > 2
                ? `${done}/3 steps · ${plural(milestoneCount, "milestone", "milestones")}`
                : `${done}/3 steps`}
          </span>
        </div>

        {!sealed && (
          <>
            <div className="flex gap-1" role="img" aria-label={`${done} of 3 steps done`}>
              {[0, 1, 2].map((i) => (
                <span key={i} className={`h-1 flex-1 rounded-[2px] ${i < done ? "bg-ink" : "bg-hairline"}`} />
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-body-s text-secondary">{nextStep(milestoneCount)}</p>
              <Link
                href={href}
                className="inline-flex shrink-0 items-center gap-1 rounded-xs text-label-s text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                aria-label={`Continue ${title}`}
              >
                Continue
                <Icon name="arrow-right" size={14} />
              </Link>
            </div>
          </>
        )}

        {sealed && (qrHref || shareUrl) && (
          <div className="grid grid-cols-2 gap-2">
            {qrHref && (
              <Link href={qrHref} className={buttonClass("outline", "m")}>
                <Icon name="qr-code" size={18} />
                View QR
              </Link>
            )}
            {shareUrl && <CopyLinkButton value={shareUrl}>Copy link</CopyLinkButton>}
          </div>
        )}
      </div>
    </article>
  );
}
