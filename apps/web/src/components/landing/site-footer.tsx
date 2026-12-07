import Link from "next/link";
import { Seal } from "@/components/ui/brand";
import { siteLinks } from "./site-nav";

export function SiteFooter() {
  const links = [...siteLinks(), { href: "/#verify", label: "Verify a work" }];
  return (
    <footer className="mx-auto w-full max-w-[1248px] px-6 pb-10">
      <div className="flex flex-col gap-6 border-t border-hairline pt-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <p className="flex items-center gap-2.5 text-label-m text-ink">
            <Seal size={24} />
            Hisseki · Proof of Human Process on Stellar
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
          <p className="text-body-s">© 2026 Hisseki · Made in Chile for artists everywhere</p>
          <p className="text-mono-xs">Build Your Bridge 2026 · Stellar Chile × Stellar Türkiye × Rise In</p>
        </div>
      </div>
    </footer>
  );
}
