import QRCode from "qrcode";
import type { ReactNode } from "react";
import { Seal } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icon";
import { formatSpan } from "@/lib/format";

/** Content column: 1200 px wide on desktop (Figma 120 px gutters at 1440), 24 px gutters on mobile. */
export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1248px] px-6 ${className}`}>{children}</div>;
}

/**
 * Section eyebrow. Figma draws it in vermilion; CONTRACTS.md reserves vermilion
 * for the seal, so the rule and label use ink tones here.
 */
export function Eyebrow({ children, tone = "ink" }: { children: ReactNode; tone?: "ink" | "on-ink" }) {
  const color = tone === "ink" ? "text-secondary" : "text-on-ink/70";
  const rule = tone === "ink" ? "bg-ink" : "bg-on-ink/70";
  return (
    <p className={`flex items-center gap-2.5 text-overline ${color}`}>
      <span className={`h-[1.5px] w-5 shrink-0 ${rule}`} aria-hidden />
      {children}
    </p>
  );
}

export function SectionHead({
  eyebrow,
  title,
  lead,
  id,
}: {
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  id?: string;
}) {
  return (
    <div className="flex flex-col gap-3.5">
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 id={id} className="max-w-[1000px] text-balance font-fude text-[36px] leading-[44px] text-ink lg:text-[52px] lg:leading-[60px]">
        {title}
      </h2>
      {lead && <p className="max-w-[640px] text-body-l text-secondary">{lead}</p>}
    </div>
  );
}

export function Bullet({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-verified-tint text-verified" aria-hidden>
        <Icon name="check" size={12} />
      </span>
      <span className="text-body-m text-ink">{children}</span>
    </li>
  );
}

/** Canvas Challenge Stamp (Figma 7:51): the code an artist keeps visible on the canvas. */
export function ChallengeStamp({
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
  if (size === "compact") {
    return (
      <div className={`flex items-center gap-2 rounded-sm border border-strong bg-canvas py-2 pr-3 pl-2 ${className}`}>
        <Seal size={24} />
        <div className="flex flex-col font-mono whitespace-nowrap">
          <span className="text-[12px] leading-[15px] font-bold text-ink">{code}</span>
          <span className="text-[7px] leading-[9px] font-medium tracking-[0.04em] text-secondary">LEDGER #{ledger}</span>
        </div>
      </div>
    );
  }
  return (
    <div className={`inline-flex items-center gap-3 rounded-md border border-strong bg-canvas py-3 pr-4 pl-3 ${className}`}>
      <Seal size={48} />
      <span className="h-12 w-px bg-hairline" aria-hidden />
      <div className="flex flex-col gap-0.5 font-mono whitespace-nowrap">
        <span className="text-[22px] leading-[28px] font-bold tracking-[0.02em] text-ink">{code}</span>
        <span className="text-[11px] leading-[14px] font-medium tracking-[0.04em] text-secondary">LEDGER #{ledger}</span>
        <span className="flex gap-4 text-[7.5px] leading-[10px] font-medium tracking-[0.14em]">
          <span className="text-secondary">PROOF OF HUMAN PROCESS</span>
          <span className="text-secondary">HISSEKI.APP</span>
        </span>
      </div>
    </div>
  );
}

/** Process span for headlines, rounded down (see formatSpan): a demo must not overstate its own record. */
export function spanLabel(seconds: number): { value: string; unit: string } {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return { value: String(s), unit: s === 1 ? "second" : "seconds" };
  return formatSpan(s);
}

/** Caption under an artwork: the stamp is drawn by Hisseki from the chain, not part of the image. */
export function StampCaption({
  code,
  ledger,
  note = "Last challenge on Stellar. Shown by Hisseki from the chain record, not part of the image above.",
}: {
  code: string;
  ledger: number;
  note?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <ChallengeStamp size="compact" code={code} ledger={ledger} />
      <p className="min-w-0 flex-1 text-body-s text-secondary">{note}</p>
    </div>
  );
}

export async function qrDataUri(url: string): Promise<string> {
  const svg = await QRCode.toString(url, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#141413", light: "#ffffff" },
  });
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
