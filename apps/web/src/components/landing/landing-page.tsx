import type { Metadata } from "next";
import { chainEnv } from "@/lib/env";
import { COPY, landingPath, type Locale } from "./copy";
import { HowItWorksSection, ThesisTrail, VerificationPreview } from "./demo-sections";
import { demoWorkHref } from "./demo-work";
import { Hero } from "./hero";
import type { LandingVideo } from "./media";
import { FinalCta, ProblemThesis, ProtocolSection, ValueSection } from "./sections";
import { SiteFooter } from "./site-footer";
import { SiteNav } from "./site-nav";

/*
 * Landing videos (Figma video slots 01 and 02) drop in here once real files
 * exist, e.g. { src: "/landing/hero-16x9.mp4", poster: "/landing/hero.webp", badge: "Ambient loop · 8s" }.
 * Figma's posters are placeholders and are intentionally not shipped.
 */
const HERO_VIDEO: LandingVideo | undefined = undefined;
const PROCESS_VIDEO: LandingVideo | undefined = undefined;

export function landingMetadata(locale: Locale): Metadata {
  const t = COPY[locale].meta;
  return {
    title: { absolute: t.title },
    description: t.description,
    alternates: {
      canonical: landingPath(locale),
      languages: { en: landingPath("en"), es: landingPath("es"), "x-default": landingPath("en") },
    },
    openGraph: {
      type: "website",
      siteName: "Hisseki",
      locale: locale === "en" ? "en_US" : "es_CL",
      title: t.ogTitle,
      description: t.description,
      url: landingPath(locale),
    },
  };
}

export function LandingPage({ locale }: { locale: Locale }) {
  const copy = COPY[locale];
  return (
    // The root layout says lang="en"; the Spanish page declares its own language here.
    <div lang={locale} className="flex min-h-full flex-col bg-archive">
      <SiteNav locale={locale} languageSwitch />
      <main className="flex-1">
        <Hero copy={copy} locale={locale} demoHref={demoWorkHref()} video={HERO_VIDEO} />
        <ProblemThesis copy={copy} trail={<ThesisTrail copy={copy} locale={locale} />} />
        <HowItWorksSection copy={copy} locale={locale} video={PROCESS_VIDEO} />
        <VerificationPreview copy={copy} locale={locale} />
        <ValueSection copy={copy} />
        <ProtocolSection copy={copy} network={chainEnv().network} />
        <FinalCta copy={copy} />
      </main>
      <SiteFooter locale={locale} />
    </div>
  );
}
