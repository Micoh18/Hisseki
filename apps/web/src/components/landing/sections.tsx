import Link from "next/link";
import type { ReactNode } from "react";
import { Seal } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { VerifyForm } from "@/components/verify-form";
import { Bullet, Container, Eyebrow, SectionHead } from "./primitives";

/** Section 2 · Problem vs. thesis (Figma 50:973). `trail` is the demo work's real trail, when configured. */
export function ProblemThesis({ trail }: { trail: ReactNode }) {
  return (
    <section aria-labelledby="why-title" className="border-t border-hairline py-14 lg:py-[88px]">
      <Container className="flex flex-col gap-8 lg:gap-11">
        <SectionHead id="why-title" eyebrow="Why process, not just a file" title="A final file doesn't tell how an artwork was made." />
        <div className="flex flex-col gap-6 lg:flex-row">
          <article className="flex flex-1 flex-col gap-5 rounded-lg border border-hairline bg-subtle p-6 lg:p-10">
            <p className="text-overline text-secondary">The problem</p>
            <h3 className="font-serif text-[26px] leading-[30px] text-secondary lg:text-display-m">
              Certifying the final file is not enough
            </h3>
            <p className="text-body-l text-secondary">
              An AI makes an image in five seconds, and anyone can register its fingerprint afterwards.
            </p>
            <div className="mt-auto flex items-center gap-3.5 rounded-md border border-dashed border-strong px-4 py-3.5">
              <Icon name="image" size={20} className="text-secondary" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-mono-s text-secondary">final.png</span>
                <span className="text-body-s text-secondary">made in 5 s · registered afterwards</span>
              </div>
              <span className="text-mono-s whitespace-nowrap text-secondary">Process: —</span>
            </div>
          </article>

          <article className="flex flex-1 flex-col overflow-hidden rounded-lg border border-hairline bg-canvas shadow-gallery">
            {/* Figma accent is vermilion; jade marks what is confirmed on Stellar. */}
            <span className="h-1 bg-verified" aria-hidden />
            <div className="flex flex-1 flex-col gap-5 px-6 pt-6 pb-6 lg:px-10 lg:pt-9 lg:pb-10">
              <p className="text-overline text-verified">The thesis</p>
              <h3 className="font-serif text-[26px] leading-[30px] text-ink lg:text-display-m">
                Hisseki records the process over time
              </h3>
              <p className="text-body-l text-secondary">
                Challenge codes written to Stellar hours or days apart, visible on the canvas and lined up with your
                timelapse.
              </p>
              {trail}
            </div>
          </article>
        </div>
      </Container>
    </section>
  );
}

/** Section 5 · Value (Figma 50:1301). */
export function ValueCards() {
  return (
    <section aria-labelledby="value-title" className="py-14 lg:py-[88px]">
      <Container className="flex flex-col gap-8 lg:gap-11">
        <SectionHead id="value-title" eyebrow="Why it matters" title="A shield for those who create. Trust for those who look." />
        <div className="flex flex-col gap-6 lg:flex-row">
          <ValueCard
            icon="shield-check"
            iconTone="bg-subtle text-ink"
            kicker="For the artist"
            kickerTone="text-secondary"
            title="A shield"
            lead="A dated, public record to point to when someone says “this is AI”."
            bullets={[
              "Sign in with Face ID or fingerprint: no wallets, no seed phrases",
              "No fees for you",
              "Made for digital illustration, painting and design",
            ]}
          />
          <ValueCard
            icon="qr-code"
            iconTone="bg-verified-tint text-verified"
            kicker="For clients, galleries and contests"
            kickerTone="text-verified"
            title="Trust you can check"
            lead="A link or QR code anyone opens on their phone, without an account or a wallet."
            bullets={[
              "A timeline with dates and ledgers you can check",
              "Fingerprints of the final export and the timelapse",
              "Built for commissions, galleries and contest rules",
            ]}
          />
        </div>
      </Container>
    </section>
  );
}

function ValueCard({
  icon,
  iconTone,
  kicker,
  kickerTone,
  title,
  lead,
  bullets,
}: {
  icon: IconName;
  iconTone: string;
  kicker: string;
  kickerTone: string;
  title: string;
  lead: string;
  bullets: string[];
}) {
  return (
    <article className="flex flex-1 flex-col gap-5 rounded-lg border border-hairline bg-canvas p-6 lg:p-10">
      <span className={`flex size-11 items-center justify-center rounded-full lg:size-12 ${iconTone}`} aria-hidden>
        <Icon name={icon} size={22} />
      </span>
      <p className={`text-overline ${kickerTone}`}>{kicker}</p>
      <h3 className="font-serif text-[32px] leading-[38px] text-ink lg:text-display-l">{title}</h3>
      <p className="text-body-l text-secondary">{lead}</p>
      <hr className="border-hairline" />
      <ul className="flex flex-col gap-3">
        {bullets.map((bullet) => (
          <Bullet key={bullet}>{bullet}</Bullet>
        ))}
      </ul>
    </article>
  );
}

/**
 * The real SDK surface (packages/hisseki-sdk/README.md), not Figma's sketch.
 * `t` marks a token: k = method, s = string, c = comment.
 */
type Token = string | { t: "k" | "s" | "c"; v: string };
const CODE: Token[][] = [
  ["import { HissekiClient } from ", { t: "s", v: "'@hisseki/sdk'" }],
  ["const hisseki = new HissekiClient({ network: ", { t: "s", v: "'testnet'" }, ", ... })"],
  [],
  [{ t: "c", v: "// 1 · Open a work" }],
  ["const { work } = await hisseki.", { t: "k", v: "openWork" }, "(artist)"],
  [{ t: "c", v: "// 2 · A challenge to keep visible on the canvas" }],
  ["const hk = await hisseki.", { t: "k", v: "issueChallenge" }, "(work.workId,"],
  ["  { caller: artist })", { t: "c", v: "  // hk.challenge.code: HK-XXXX" }],
  [{ t: "c", v: "// 3 · Anchor progress in a new ledger" }],
  ["await hisseki.", { t: "k", v: "recordMilestone" }, "(work.workId,"],
  ["  hk.challenge.challengeId, [captureHash], 'sketch')"],
  [{ t: "c", v: "// 4 · Seal final export + timelapse (fresh challenge)" }],
  ["await hisseki.", { t: "k", v: "sealWork" }, "(work.workId,"],
  ["  last.challenge.challengeId, finalHash, timelapseHash)"],
  [{ t: "c", v: "// 5 · Anyone verifies, no wallet" }],
  ["const timeline = await hisseki.", { t: "k", v: "verify" }, "(work.workId)"],
];
const METHODS = ["openWork()", "issueChallenge()", "recordMilestone()", "sealWork()", "verify()"];

/** Section 6 · Protocol + SDK, "Sumi ink" (Figma 50:1368). */
export function ProtocolSection({ network }: { network: string }) {
  return (
    <section id="protocol" aria-labelledby="protocol-title" className="bg-ink py-14 text-on-ink lg:py-24">
      <Container className="flex flex-col gap-10 lg:flex-row lg:items-center lg:gap-16">
        <div className="flex flex-col gap-7 lg:w-[520px] lg:shrink-0">
          <Eyebrow tone="on-ink">Open protocol · SDK</Eyebrow>
          <h2 id="protocol-title" className="font-fude text-[34px] leading-[42px] lg:text-[44px] lg:leading-[52px]">
            Not just an app.
            <br />
            An open primitive on Stellar.
          </h2>
          <p className="text-body-l text-on-ink/72">
            Any creative app can issue challenges, record milestones and seal works with @hisseki/sdk. Hisseki is the
            first one, not the only one.
          </p>
          <ol className="flex flex-col items-stretch gap-2" aria-label="Protocol stack">
            <StackLayer icon="layers" label="Hisseki app · other apps" note="creative apps" />
            <StackArrow />
            <StackLayer icon="code" label="@hisseki/sdk" note="open source" mono highlight />
            <StackArrow />
            <StackLayer icon="shield-check" label="Stellar" note={`ledgers · ${network}`} filled />
          </ol>
          {/* Figma uses vermilion here; on ink the neutral primary is the light button. */}
          <Link
            href="/developers"
            className="inline-flex items-center gap-2.5 self-start rounded-sm bg-on-ink px-6 py-3 text-[16px] leading-[22px] font-medium text-ink transition-colors hover:bg-on-ink/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-ink"
          >
            Explore the protocol
            <Icon name="arrow-right" size={18} />
          </Link>
        </div>

        <figure className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-on-ink/14 bg-on-ink/4">
          <div className="flex items-center gap-4 border-b border-on-ink/10 px-6 py-3.5">
            <span className="flex gap-1.5" aria-hidden>
              <span className="size-2.5 rounded-full bg-on-ink/25" />
              <span className="size-2.5 rounded-full bg-on-ink/25" />
              <span className="size-2.5 rounded-full bg-on-ink/25" />
            </span>
            <figcaption className="flex-1 text-mono-s text-on-ink/60">hisseki.ts</figcaption>
            <span className="text-mono-s text-on-ink/60">@hisseki/sdk</span>
          </div>
          <pre className="overflow-x-auto p-6 text-[13px] leading-[26px] font-medium text-on-ink font-mono">
            <code>
              {CODE.map((line, i) => (
                <span key={i} className="block min-h-[26px]">
                  {line.map((token, j) =>
                    typeof token === "string" ? (
                      token
                    ) : (
                      <span
                        key={j}
                        className={
                          token.t === "k" ? "font-bold text-on-ink underline decoration-on-ink/30 underline-offset-4" : token.t === "s" ? "text-verified-tint/80" : "text-on-ink/55"
                        }
                      >
                        {token.v}
                      </span>
                    ),
                  )}
                </span>
              ))}
            </code>
          </pre>
          <ol className="flex flex-wrap gap-2 border-t border-on-ink/10 px-6 pt-4 pb-[18px]" aria-label="SDK methods">
            {METHODS.map((method, i) => (
              <li key={method} className="flex items-center gap-1.5 rounded-full border border-on-ink/18 px-2.5 py-1 text-mono-s">
                <span className="text-on-ink/55">{String(i + 1).padStart(2, "0")}</span>
                {method}
              </li>
            ))}
          </ol>
        </figure>
      </Container>
    </section>
  );
}

function StackLayer({
  icon,
  label,
  note,
  mono,
  highlight,
  filled,
}: {
  icon: IconName;
  label: string;
  note: string;
  mono?: boolean;
  highlight?: boolean;
  filled?: boolean;
}) {
  const surface = highlight ? "border-on-ink/45 bg-on-ink/12" : filled ? "border-on-ink/18 bg-on-ink/8" : "border-on-ink/18";
  return (
    <li className={`flex items-center gap-3 rounded-md border px-5 py-4 ${surface}`}>
      <Icon name={icon} size={18} />
      <span className={mono ? "text-mono-m" : "text-heading-s"}>{label}</span>
      <span className="ml-auto text-mono-s text-on-ink/55">{note}</span>
    </li>
  );
}

function StackArrow() {
  return (
    <li className="flex justify-center text-on-ink/55" aria-hidden>
      <Icon name="arrow-down" size={16} />
    </li>
  );
}

/** Section 7 · Final CTA with the verify input (Figma 50:1454). */
export function FinalCta() {
  return (
    <section aria-labelledby="final-title" className="pt-16 pb-14 lg:pt-[104px] lg:pb-[88px]">
      <Container className="flex flex-col items-center gap-6 text-center">
        <Seal size={48} />
        <h2 id="final-title" className="font-fude text-[44px] leading-[52px] text-ink lg:text-[64px] lg:leading-[72px]">
          Protect the trail of your process.
        </h2>
        <p className="max-w-[520px] text-body-l text-secondary">
          Start with a passkey in one tap. No wallet, no fees, and anyone can check it with a QR code.
        </p>
        <ButtonLink href="/login" kind="ink" size="l" icon="key">
          Start<span className="sr-only"> with Hisseki</span>
        </ButtonLink>
        <div id="verify" className="mt-6 w-full max-w-[520px] scroll-mt-24 rounded-lg border border-hairline bg-canvas p-5 text-left">
          <p className="mb-3 text-body-s text-secondary">Already have a link or QR code from an artist?</p>
          <VerifyForm />
        </div>
      </Container>
    </section>
  );
}
