import Link from "next/link";

/** Hisseki seal, logo 3A (brush spiral). Vermilion is reserved for it. */
export function Seal({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static brand SVG, no optimization needed
    <img src="/brand/seal.svg" width={size} height={size} alt="" className={`shrink-0 ${className}`} />
  );
}

export function Lockup({ tagline = true, size = 32 }: { tagline?: boolean; size?: number }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="Hisseki home">
      <Seal size={size} />
      <span className="flex flex-col">
        <span className="text-fude-wordmark text-ink">Hisseki</span>
        {tagline && <span className="text-mono-xs text-muted">Proof of human process</span>}
      </span>
    </Link>
  );
}

export function SealedBadge() {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-hairline bg-canvas py-1 pr-3 pl-2">
      <Seal size={18} />
      <span className="text-label-s text-ink">Sealed by Hisseki</span>
    </span>
  );
}
