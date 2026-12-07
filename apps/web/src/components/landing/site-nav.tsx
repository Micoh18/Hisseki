import Link from "next/link";
import { Lockup } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { demoEnv } from "@/lib/env";

export interface NavLink {
  href: string;
  label: string;
}

/** Public site links. "Demo" only appears once a demo work is configured. */
export function siteLinks(): NavLink[] {
  const links: NavLink[] = [{ href: "/how-it-works", label: "How it works" }];
  if (demoEnv().work) links.push({ href: "/compare", label: "Demo" });
  links.push({ href: "/developers", label: "Protocol / SDK" });
  return links;
}

export function SiteNav() {
  const links = siteLinks();
  return (
    <header className="relative z-20 border-b border-hairline bg-archive">
      <div className="mx-auto flex w-full max-w-[1248px] items-center justify-between gap-6 px-6 py-3 lg:py-[18px]">
        <Lockup tagline={false} />

        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-9">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="text-label-m text-secondary transition-colors hover:text-ink">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-3">
          <span className="hidden lg:contents">
            <ButtonLink href="/#verify" kind="outline" icon="qr-code">
              Verify a work
            </ButtonLink>
          </span>
          <ButtonLink href="/login" kind="ink" icon="key">
            Start<span className="sr-only"> with Hisseki</span>
          </ButtonLink>

          {/* No-JS disclosure menu for small screens. */}
          <details className="group lg:hidden">
            <summary
              className="flex size-10 cursor-pointer list-none items-center justify-center rounded-sm border border-hairline bg-canvas text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden"
              aria-label="Menu"
            >
              <Icon name="menu" size={20} />
            </summary>
            <nav
              aria-label="Main"
              className="absolute inset-x-0 top-full border-b border-hairline bg-archive px-6 py-4 shadow-gallery"
            >
              <ul className="flex flex-col">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="block py-3 text-label-m text-ink">
                      {link.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href="/#verify" className="block py-3 text-label-m text-ink">
                    Verify a work
                  </Link>
                </li>
              </ul>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
