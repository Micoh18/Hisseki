import Link from "next/link";
import { Lockup } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { demoEnv } from "@/lib/env";
import { COPY, landingPath, LOCALES, type Locale } from "./copy";
import { StartOrStudio } from "./start-or-studio";

export interface NavLink {
  href: string;
  label: string;
}

/** Public site links. "Demo" only appears once a demo work is configured. */
export function siteLinks(locale: Locale = "en"): NavLink[] {
  const t = COPY[locale].nav;
  const links: NavLink[] = [{ href: "/how-it-works", label: t.howItWorks }];
  if (demoEnv().work) links.push({ href: "/compare", label: t.demo });
  links.push({ href: "/developers", label: t.protocol });
  return links;
}

/** EN / ES. Only the landing is translated, so the switch only shows there. */
function LanguageSwitch({ locale }: { locale: Locale }) {
  return (
    <nav aria-label={COPY[locale].nav.languageLabel} className="flex items-center rounded-sm border border-hairline p-0.5">
      {LOCALES.map((l) => (
        <Link
          key={l}
          href={landingPath(l)}
          hrefLang={l}
          lang={l}
          aria-current={l === locale ? "page" : undefined}
          className={`rounded-xs px-2 py-1 text-mono-s uppercase ${l === locale ? "bg-ink text-on-ink" : "text-secondary hover:text-ink"}`}
        >
          {l}
        </Link>
      ))}
    </nav>
  );
}

export function SiteNav({ locale = "en", languageSwitch = false }: { locale?: Locale; languageSwitch?: boolean }) {
  const t = COPY[locale].nav;
  const links = siteLinks(locale);
  const verifyHref = locale === "en" ? "/#verify" : `${landingPath(locale)}#verify`;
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
          {languageSwitch && <LanguageSwitch locale={locale} />}
          <span className="hidden lg:contents">
            <ButtonLink href={verifyHref} kind="outline" icon="qr-code">
              {t.verify}
            </ButtonLink>
          </span>
          <span className="hidden sm:contents">
            <StartOrStudio startLabel={t.start} studioLabel={t.studio} />
          </span>

          {/* No-JS disclosure menu for small screens. */}
          <details className="group lg:hidden">
            <summary
              className="flex size-10 cursor-pointer list-none items-center justify-center rounded-sm border border-hairline bg-canvas text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden"
              aria-label={t.menu}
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
                  <Link href={verifyHref} className="block py-3 text-label-m text-ink">
                    {t.verify}
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="block py-3 text-label-m text-ink">
                    {t.start}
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
