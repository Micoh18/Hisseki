import type { ReactNode } from "react";
import { Seal } from "./brand";
import { Icon } from "./icon";

export function SealedPill({ size = "s" }: { size?: "s" | "xs" }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-vermilion-tint px-2 py-0.5">
      <Seal size={size === "s" ? 14 : 12} />
      <span className="text-label-s text-vermilion">Sealed</span>
    </span>
  );
}

export function VerifiedPill({ children = "Verified" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-verified-tint px-2 py-0.5 text-verified">
      <Icon name="check" size={12} />
      <span className="text-label-s">{children}</span>
    </span>
  );
}

export function InProcessPill({ children = "In process" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-2 py-0.5">
      <span className="size-2 rounded-full border-[1.5px] border-secondary" aria-hidden />
      <span className="text-label-s text-secondary">{children}</span>
    </span>
  );
}

export function NeutralPill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-subtle px-2 py-0.5 text-mono-s text-secondary">
      {children}
    </span>
  );
}

/** HK-XXXX challenge code. */
export function CodePill({ code }: { code: string }) {
  return (
    <span className="inline-flex items-center rounded-xs border border-hairline bg-subtle px-2 py-0.5 text-mono-m text-ink">
      {code}
    </span>
  );
}

/** A failed check (e.g. a file that does not match its anchored fingerprint). */
export function ErrorPill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-error-tint px-2 py-0.5 text-label-s text-error">{children}</span>
  );
}
