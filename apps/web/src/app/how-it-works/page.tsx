import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Container, Eyebrow, SectionHead } from "@/components/landing/primitives";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteNav } from "@/components/landing/site-nav";

const DESCRIPTION =
  "Four steps from first sketch to a sealed, public record — and an honest list of what Hisseki proves and what it does not.";

export const metadata: Metadata = {
  title: "How it works",
  description: DESCRIPTION,
  alternates: { canonical: "/how-it-works" },
  openGraph: { type: "article", siteName: "Hisseki", title: "How Hisseki works", description: DESCRIPTION, url: "/how-it-works" },
};

const STEPS = [
  {
    title: "Sign in and open a work",
    body: "Create your account with a passkey: Face ID, fingerprint or your device PIN. There is no wallet to install, no seed phrase to keep and no fee to pay. Then open a work. Hisseki writes its id to Stellar, the public ledger that keeps every record that follows.",
  },
  {
    title: "Put a challenge on your canvas",
    body: "Ask for a challenge and Hisseki issues a short code, HK- followed by four characters. The code is derived from the Stellar ledger it was written in and a random value, so nobody could know it before that moment. Keep it visible on a layer or a corner of your canvas.",
  },
  {
    title: "Record your progress over time",
    body: "When you reach a stage — sketch, color, details — upload a capture that shows the code. Hisseki writes the capture's fingerprint (a SHA-256 hash) to a new ledger before the challenge expires. Each challenge works once. The hours or days between ledgers are the record of your process.",
  },
  {
    title: "Seal and share",
    body: "When the piece is done, seal the final export, and the timelapse if you have one, with one last challenge. You get a public link and a QR code. Anyone can open it on a phone and check every date and ledger without an account.",
  },
];

const PROVES = [
  "Each capture existed when its ledger closed. Its fingerprint is on Stellar with that ledger's time, and any change to the file changes the fingerprint.",
  "A capture that shows a challenge code was made after that code was issued, and was recorded before the code expired.",
  "The stages happened in this order and this far apart. Records are append-only: no one, including Hisseki, can edit or delete them.",
  "The same account recorded every stage and the seal. Anyone can check that the final file they were shown matches the sealed fingerprint, byte for byte.",
];

const DOES_NOT_PROVE = [
  "That a human made every stroke. Someone could put codes on AI images at each stage. Hisseki makes faking a process slow — it has to be staged over real hours or days — but not impossible.",
  "Who the artist is, or that they hold the copyright. An account is not an identity.",
  "What happened before the first challenge, or between stages that were not captured.",
  "Quality or originality, or that the work does not copy someone else's.",
];

export default function HowItWorksPage() {
  return (
    <div className="flex min-h-full flex-col bg-archive">
      <SiteNav />
      <main className="flex-1">
        <section aria-labelledby="hiw-title" className="py-14 lg:py-[88px]">
          <Container className="flex flex-col gap-10 lg:gap-14">
            <div className="flex flex-col gap-4">
              <Eyebrow>How it works</Eyebrow>
              <h1 id="hiw-title" className="max-w-[900px] font-serif text-[44px] leading-[48px] tracking-[-0.01em] text-ink lg:text-display-xl">
                Four steps from first sketch to a record anyone can check.
              </h1>
              <p className="max-w-[640px] text-body-l text-secondary">
                You draw as you always do. Hisseki adds a few moments to your process and keeps the time between them on
                Stellar.
              </p>
            </div>

            <ol className="grid gap-6 md:grid-cols-2">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex flex-col gap-4 rounded-lg border border-hairline bg-canvas p-6 lg:p-8">
                  <span className="flex size-11 items-center justify-center rounded-full border border-strong text-mono-m text-ink">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h2 className="text-heading-m text-ink">{step.title}</h2>
                  <p className="text-body-m text-secondary">{step.body}</p>
                </li>
              ))}
            </ol>
          </Container>
        </section>

        <section aria-labelledby="limits-title" className="border-t border-hairline bg-canvas py-14 lg:py-[88px]">
          <Container className="flex flex-col gap-8 lg:gap-11">
            <SectionHead
              id="limits-title"
              eyebrow="Honest limits"
              title="What Hisseki proves, and what it does not."
              lead="A seal is evidence about time and files, not a verdict on who made the art. Read it the way you would read a dated sketchbook."
            />
            <div className="grid gap-6 lg:grid-cols-2">
              <ClaimList tone="proves" title="Hisseki proves" items={PROVES} />
              <ClaimList tone="limits" title="Hisseki does not prove" items={DOES_NOT_PROVE} />
            </div>
            <p className="max-w-[760px] text-body-m text-secondary">
              If a sealed work is reported and found misleading, Hisseki can withdraw its seal on the public page. The
              records on Stellar cannot be deleted, so the evidence stays visible next to that notice.
            </p>
          </Container>
        </section>

        <section aria-label="Get started" className="py-14 lg:py-[88px]">
          <Container className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <ButtonLink href="/login" kind="ink" size="l" icon="key">
              Start<span className="sr-only"> with Hisseki</span>
            </ButtonLink>
            <ButtonLink href="/#verify" kind="outline" size="l" icon="qr-code">
              Verify a work
            </ButtonLink>
          </Container>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function ClaimList({ tone, title, items }: { tone: "proves" | "limits"; title: string; items: string[] }) {
  const proves = tone === "proves";
  return (
    <article className={`flex flex-col gap-5 rounded-lg border p-6 lg:p-8 ${proves ? "border-hairline bg-verified-tint" : "border-hairline bg-subtle"}`}>
      <h3 className={`text-heading-m ${proves ? "text-verified" : "text-ink"}`}>{title}</h3>
      <ul className="flex flex-col gap-4">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${proves ? "bg-canvas text-verified" : "border border-strong bg-canvas text-secondary"}`}
              aria-hidden
            >
              {proves ? <Icon name="check" size={12} /> : <span className="h-[1.5px] w-2 bg-current" />}
            </span>
            <span className="text-body-m text-ink">{item}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
