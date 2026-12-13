import Link from "next/link";
import { Seal } from "@/components/ui/brand";
import { COPY, landingPath, type Locale } from "./copy";
import { siteLinks } from "./site-nav";

export function SiteFooter({ locale = "en" }: { locale?: Locale }) {
  const t = COPY[locale];
  const verifyHref = locale === "en" ? "/#verify" : `${landingPath(locale)}#verify`;
  const links = [...siteLinks(locale), { href: verifyHref, label: t.nav.verify }];
  return (
    <footer className="mx-auto w-full max-w-[1248px] px-6 pb-10">
      <div className="flex flex-col gap-6 border-t border-hairline pt-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <p className="flex items-center gap-2.5 text-label-m text-ink">
            <Seal size={24} />
            {t.footer.tagline}
          </p>
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-7 gap-y-2">
              {links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-label-s text-secondary hover:text-ink">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="flex flex-col gap-3 text-secondary lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-body-s">{t.footer.made}</p>
            <p className="text-body-s">{t.footer.footage}</p>
          </div>
          <p className="text-body-s">Build Your Bridge 2026: Stellar Chile, Stellar Türkiye {locale === "es" ? "y" : "and"} Rise In</p>
        </div>
      </div>
    </footer>
  );
}
