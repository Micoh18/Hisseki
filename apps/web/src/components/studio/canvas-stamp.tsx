import type { CSSProperties } from "react";
import { Seal } from "@/components/ui/brand";
import { STAMP, STAMP_FOOT_CLAIM, STAMP_FOOT_SITE, stampLedgerLabel } from "@/lib/client/stamp";

export { renderStampPng } from "@/lib/client/stamp";

type Line = { size: number; weight: number; tracking: number; lineHeight: number };

const line = (l: Line): CSSProperties => ({
  fontSize: l.size,
  fontWeight: l.weight,
  letterSpacing: l.tracking,
  lineHeight: `${l.lineHeight}px`,
});

/**
 * Canvas Challenge Stamp (Figma 7:51). Seal + challenge code + ledger, for a
 * dedicated layer or corner of the artist's canvas. `renderStampPng` draws the
 * Default size from the same metrics.
 */
export function CanvasStamp({
  code,
  ledger,
  size = "default",
  className = "",
}: {
  code: string;
  ledger: number;
  size?: "default" | "compact";
  className?: string;
}) {
  const ledgerText = stampLedgerLabel(ledger);

  if (size === "compact") {
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-sm border border-strong bg-canvas py-2 pr-3 pl-2 font-mono whitespace-nowrap ${className}`}
      >
        <Seal size={24} />
        <div className="flex flex-col">
          <span className="text-[12px] font-bold text-ink">{code}</span>
          <span className="text-[7px] font-medium tracking-[0.28px] text-secondary">{ledgerText}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center border-strong bg-canvas font-mono whitespace-nowrap ${className}`}
      style={{
        borderWidth: STAMP.border,
        borderRadius: STAMP.radius,
        padding: `${STAMP.padY}px ${STAMP.padRight}px ${STAMP.padY}px ${STAMP.padLeft}px`,
        gap: STAMP.gap,
      }}
    >
      <Seal size={STAMP.seal} />
      <span className="w-px shrink-0 bg-hairline" style={{ height: STAMP.dividerHeight }} aria-hidden />
      <div className="flex flex-col" style={{ gap: STAMP.textGap }}>
        <span className="text-ink" style={line(STAMP.code)}>
          {code}
        </span>
        <span className="text-secondary" style={line(STAMP.ledger)}>
          {ledgerText}
        </span>
        <span className="flex" style={{ ...line(STAMP.foot), gap: STAMP.foot.gap }}>
          <span className="text-vermilion">{STAMP_FOOT_CLAIM}</span>
          <span className="text-muted">{STAMP_FOOT_SITE}</span>
        </span>
      </div>
    </div>
  );
}
