import Link from "next/link";
import { Seal } from "@/components/ui/brand";
import { Icon } from "@/components/ui/icon";
import { buttonClass } from "@/components/ui/button";
import { shortAddress } from "@/lib/format";

export type StudioSection = "works" | "developers" | "account";

const LINKS: { key: StudioSection; href: string; label: string }[] = [
  { key: "works", href: "/studio", label: "My works" },
  { key: "developers", href: "/developers", label: "Protocol / SDK" },
];

const focusRing = "rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** Nav/Studio (Figma 14:387). */
export function StudioNav({
  alias,
  address,
  active = null,
  showNewWork = true,
}: {
  alias: string;
  /** On-chain artist address, shown shortened under the alias. */
  address?: string;
  active?: StudioSection | null;
  showNewWork?: boolean;
}) {
  const initial = alias.replace(/^@/, "").charAt(0).toUpperCase() || "·";
  return (
    <header className="border-b border-hairline bg-archive">
      <div className="flex items-center gap-4 px-4 py-3 md:gap-8 md:px-12">
        <Link href="/studio" className={`flex shrink-0 items-center gap-3 ${focusRing}`} aria-label="Hisseki studio">
          <Seal size={32} />
          <span className="hidden text-fude-wordmark text-ink sm:inline">Hisseki</span>
        </Link>

        <nav aria-label="Studio" className="-mx-1 flex min-w-0 flex-1 gap-4 overflow-x-auto px-1 py-1 md:gap-6">
          {LINKS.map((link) => {
            const current = link.key === active;
            return (
              <Link
                key={link.key}
                href={link.href}
                aria-current={current ? "page" : undefined}
                className={`flex shrink-0 flex-col items-center gap-1.5 pt-1.5 text-label-m whitespace-nowrap ${focusRing} ${
                  current ? "text-ink" : "text-secondary hover:text-ink"
                }`}
              >
                {link.label}
                <span className={`h-0.5 w-full ${current ? "bg-ink" : "bg-transparent"}`} aria-hidden />
              </Link>
            );
          })}
        </nav>

        {showNewWork && (
          <Link href="/studio/new" className={buttonClass("ink", "m", "shrink-0 px-2.5 sm:px-4")}>
            <Icon name="plus" size={18} />
            <span className="sr-only sm:not-sr-only">New work</span>
          </Link>
        )}

        <Link
          href="/studio/account"
          aria-current={active === "account" ? "page" : undefined}
          className={`flex shrink-0 items-center gap-2 ${focusRing}`}
          aria-label={`Account: ${alias}`}
        >
          <span className="flex size-[34px] items-center justify-center rounded-full bg-ink text-label-m text-on-ink" aria-hidden>
            {initial}
          </span>
          <span className="hidden flex-col text-[12px] leading-4 lg:flex">
            <span className="font-medium text-ink">{alias}</span>
            {address && <span className="font-mono text-secondary">{shortAddress(address)}</span>}
          </span>
        </Link>
      </div>
    </header>
  );
}
