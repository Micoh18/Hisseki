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
 * Ambient loops from the Figma page "04 · Assets": material and light only,
 * never hands or artwork. The files live in public/landing/, which git ignores;
 * they ship with the Vercel CLI deploy. PROCESS_VIDEO (slot 02) is never
 * generated: it is the demo artist's own timelapse, shown with permission.
 */
const L = "/landing/hisseki-";
const HERO_VIDEO: LandingVideo = {
  webm: `${L}hero-papel-espera-16x9.webm`,
  mp4: `${L}hero-papel-espera-16x9.mp4`,
  poster: `${L}hero-papel-espera-16x9-poster.jpg`,
  portrait: {
    webm: `${L}hero-papel-espera-9x16.webm`,
    mp4: `${L}hero-papel-espera-9x16.mp4`,
    poster: `${L}hero-papel-espera-9x16-poster.jpg`,
  },
};
const PROTOCOL_VIDEO: LandingVideo = {
  webm: `${L}protocolo-tinta-sumi-16x9.webm`,
  mp4: `${L}protocolo-tinta-sumi-16x9.mp4`,
  poster: `${L}protocolo-tinta-sumi-16x9-poster.jpg`,
};
const PROCESS_VIDEO: LandingVideo = {
  webm: `${L}proceso-calleroza.webm`,
  mp4: `${L}proceso-calleroza.mp4`,
  poster: `${L}proceso-calleroza-poster.jpg`,
  badge: "Timelapse · 30 s",
};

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
      // Designed in Figma (page "04 · Assets", "OG · EN" / "OG · ES").
      images: [{ url: `/og/hisseki-${locale}.jpg`, width: 1200, height: 630, alt: t.ogTitle }],
    },
    twitter: { card: "summary_large_image", title: t.ogTitle, description: t.description, images: [`/og/hisseki-${locale}.jpg`] },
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
        <ProtocolSection copy={copy} network={chainEnv().network} video={PROTOCOL_VIDEO} />
        <FinalCta copy={copy} />
      </main>
      <SiteFooter locale={locale} />
    </div>
  );
}
