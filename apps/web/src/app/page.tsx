import type { Metadata } from "next";
import { HowItWorksSection, ThesisTrail, VerificationPreview } from "@/components/landing/demo-sections";
import { demoWorkHref } from "@/components/landing/demo-work";
import { Hero } from "@/components/landing/hero";
import type { LandingVideo } from "@/components/landing/media";
import { FinalCta, ProblemThesis, ProtocolSection, ValueCards } from "@/components/landing/sections";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteNav } from "@/components/landing/site-nav";
import { chainEnv } from "@/lib/env";

const DESCRIPTION =
  "Hisseki records an ordered, timestamped creative process: codes derived from Stellar ledgers, written on the canvas and anchored hours or days apart. Anyone can check it from a link or QR code, without an account.";

export const metadata: Metadata = {
  title: { absolute: "Hisseki — Proof of Human Process" },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Hisseki",
    title: "The stroke can be imitated. The trail takes time.",
    description: DESCRIPTION,
    url: "/",
  },
};

/*
 * Landing videos (Figma video slots 01 and 02) drop in here once real files
 * exist, e.g. { src: "/landing/hero-16x9.mp4", poster: "/landing/hero.webp", badge: "Ambient loop · 8s" }.
 * Figma's posters are placeholders and are intentionally not shipped.
 */
const HERO_VIDEO: LandingVideo | undefined = undefined;
const PROCESS_VIDEO: LandingVideo | undefined = undefined;

export default function Home() {
  return (
    <div className="flex min-h-full flex-col bg-archive">
      <SiteNav />
      <main className="flex-1">
        <Hero demoHref={demoWorkHref()} video={HERO_VIDEO} />
        <ProblemThesis trail={<ThesisTrail />} />
        <HowItWorksSection video={PROCESS_VIDEO} />
        <VerificationPreview />
        <ValueCards />
        <ProtocolSection network={chainEnv().network} />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}
