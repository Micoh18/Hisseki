import Link from "next/link";
import type { ReactNode } from "react";
import { Seal } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { VerifyForm } from "@/components/verify-form";
import type { LandingCopy } from "./copy";
import { LoopVideo, type LandingVideo } from "./media";
import { Container, SectionHead } from "./primitives";

/**
 * Section 2 · Problem vs. thesis (Figma 50:973). Not two cards: the same file
 * twice, once with no process behind it and once with its trail. `trail` is
 * the demo work's real trail, or an example when none is configured.
 */
export function ProblemThesis({ copy, trail }: { copy: LandingCopy; trail: ReactNode }) {
  const t = copy.problem;
  return (
    <section aria-labelledby="why-title" className="border-t border-hairline py-16 lg:py-28">
      <Container className="flex flex-col gap-12 lg:gap-16">
        <SectionHead id="why-title" title={t.title} />
        <div className="grid grid-cols-1 lg:grid-cols-2">
          <article className="flex min-w-0 flex-col gap-4 border-hairline pb-10 lg:border-r lg:pr-14 lg:pb-0">
            <h3 className="text-heading-m text-secondary">{t.problemTitle}</h3>
            <p className="max-w-[46ch] text-body-l text-secondary">{t.problemBody}</p>
            <FileRow name={t.file} note={t.fileNote} muted>
              <span className="text-mono-s text-muted">{t.processLabel}</span>
              <span className="h-px flex-1 border-t border-dashed border-strong" aria-hidden />
              <span className="text-mono-s text-muted">—</span>
            </FileRow>
          </article>
          <article className="flex min-w-0 flex-col gap-4 border-t border-hairline pt-10 lg:border-t-0 lg:pt-0 lg:pl-14">
            <h3 className="text-heading-m text-ink">{t.thesisTitle}</h3>
            <p className="max-w-[46ch] text-body-l text-secondary">{t.thesisBody}</p>
            {trail}
          </article>
        </div>
      </Container>
    </section>
  );
}

export function FileRow({
  name,
  note,
  muted,
  children,
}: {
  name: string;
  note: string;
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`mt-auto flex flex-col gap-3 rounded-md border px-4 py-3.5 ${muted ? "border-dashed border-strong" : "border-strong bg-canvas"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon name="image" size={18} className="text-secondary" />
        <span className="text-mono-s text-ink">{name}</span>
        <span className="text-body-s text-secondary">{note}</span>
      </div>
      <div className="flex min-h-8 flex-wrap items-center gap-2.5">{children}</div>
    </div>
  );
}

/** Section 5 · Value (Figma 50:1301): two readers, two columns, one rule between them. */
export function ValueSection({ copy }: { copy: LandingCopy }) {
  const t = copy.value;
  return (
    <section aria-labelledby="value-title" className="border-t border-hairline py-16 lg:py-28">
      <Container className="flex flex-col gap-12 lg:gap-16">
        <SectionHead id="value-title" title={t.title} />
        <div className="grid grid-cols-1 lg:grid-cols-2">
          <Audience {...t.artist} className="pb-10 lg:border-r lg:border-hairline lg:pr-14 lg:pb-0" />
          <Audience {...t.viewer} className="border-t border-hairline pt-10 lg:border-t-0 lg:pt-0 lg:pl-14" />
        </div>
      </Container>
    </section>
  );
}

function Audience({
  kicker,
  title,
  lead,
  bullets,
  className = "",
}: {
  kicker: string;
  title: string;
  lead: string;
  bullets: string[];
  className?: string;
}) {
  return (
    <article className={`flex min-w-0 flex-col gap-4 ${className}`}>
      <p className="text-label-m text-secondary">{kicker}</p>
      <h3 className="font-fude text-[40px] leading-[48px] text-ink">{title}</h3>
      <p className="max-w-[44ch] text-body-l text-secondary">{lead}</p>
      <ul className="mt-2 flex flex-col">
        {bullets.map((bullet) => (
          <li key={bullet} className="flex gap-3 border-t border-hairline py-3 text-body-m text-ink">
            <Icon name="check" size={16} className="mt-[3px] shrink-0 text-verified" />
            {bullet}
          </li>
        ))}
      </ul>
    </article>
  );
}

/**
 * The real SDK surface (packages/hisseki-sdk/README.md), not Figma's sketch.
 * `t` marks a token: k = method, s = string, r = untranslated comment, c = comment (index into copy).
 */
type Token = string | { t: "k" | "s" | "r"; v: string } | { t: "c"; i: number };
const CODE: Token[][] = [
  ["import { HissekiClient } from ", { t: "s", v: "'@hisseki/sdk'" }],
  ["const hisseki = new HissekiClient({ network: ", { t: "s", v: "'testnet'" }, ", ... })"],
  [],
  [{ t: "c", i: 0 }],
  ["const { work } = await hisseki.", { t: "k", v: "openWork" }, "(artist)"],
  [{ t: "c", i: 1 }],
  ["const hk = await hisseki.", { t: "k", v: "issueChallenge" }, "(work.workId,"],
  ["  { caller: artist })", { t: "r", v: "  // hk.challenge.code: HK-XXXX" }],
  [{ t: "c", i: 2 }],
  ["await hisseki.", { t: "k", v: "recordMilestone" }, "(work.workId,"],
  ["  hk.challenge.challengeId, [captureHash], 'sketch')"],
  [{ t: "c", i: 3 }],
  ["await hisseki.", { t: "k", v: "sealWork" }, "(work.workId,"],
  ["  last.challenge.challengeId, finalHash, timelapseHash)"],
  [{ t: "c", i: 4 }],
  ["const timeline = await hisseki.", { t: "k", v: "verify" }, "(work.workId)"],
];
const METHODS = ["openWork()", "issueChallenge()", "recordMilestone()", "sealWork()", "verify()"];

/** Section 6 · Protocol + SDK, "Sumi ink" (Figma 50:1368). */
export function ProtocolSection({ copy, network, video }: { copy: LandingCopy; network: string; video?: LandingVideo }) {
  const t = copy.protocol;
  return (
    <section id="protocol" aria-labelledby="protocol-title" className="relative isolate overflow-hidden bg-ink py-16 text-on-ink lg:py-28">
      {/* Sumi ink as material, barely there behind the code (Figma 04 · Assets). */}
      {video && (
        <div className="absolute inset-0 -z-10 opacity-45" aria-hidden>
          <LoopVideo video={video} className="size-full object-cover" />
        </div>
      )}
      <Container className="flex flex-col gap-12 lg:flex-row lg:items-center lg:gap-16">
        <div className="flex flex-col gap-7 lg:w-[520px] lg:shrink-0">
          <h2 id="protocol-title" className="font-fude text-[36px] leading-[44px] lg:text-[52px] lg:leading-[60px]">
            {t.title[0]}
            <br />
            {t.title[1]}
          </h2>
          <p className="text-body-l text-on-ink/72">{t.lead}</p>
          <ol className="flex flex-col items-stretch gap-2" aria-label={t.stack}>
            <StackLayer icon="layers" label={t.apps} note={t.appsNote} />
            <StackArrow />
            <StackLayer icon="code" label="@hisseki/sdk" note={t.sdkNote} mono highlight />
            <StackArrow />
            <StackLayer icon="shield-check" label="Stellar" note={`ledgers · ${network}`} filled />
          </ol>
          {/* Figma uses vermilion here; on ink the neutral primary is the light button. */}
          <Link
            href="/developers"
            className="inline-flex items-center gap-2.5 self-start rounded-sm bg-on-ink px-6 py-3 text-[16px] leading-[22px] font-medium text-ink transition-colors hover:bg-on-ink/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-ink"
          >
            <Icon name="code" size={18} />
            {t.explore}
          </Link>
        </div>

        <figure className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-on-ink/14 bg-on-ink/4">
          <div className="flex items-center gap-4 border-b border-on-ink/10 px-6 py-3.5">
            <figcaption className="flex-1 text-mono-s text-on-ink/60">hisseki.ts</figcaption>
            <span className="text-mono-s text-on-ink/60">@hisseki/sdk</span>
          </div>
          <pre className="overflow-x-auto p-6 font-mono text-[13px] leading-[26px] font-medium text-on-ink">
            <code>
              {CODE.map((line, i) => (
                <span key={i} className="block min-h-[26px]">
                  {line.map((token, j) =>
                    typeof token === "string" ? (
                      token
                    ) : token.t === "c" ? (
                      <span key={j} className="text-on-ink/55">
                        {t.comments[token.i]}
                      </span>
                    ) : (
                      <span
                        key={j}
                        className={
                          token.t === "k"
                            ? "font-bold text-on-ink underline decoration-on-ink/30 underline-offset-4"
                            : token.t === "r"
                              ? "text-on-ink/55"
                              : "text-verified-tint/80"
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
          <ol className="flex flex-wrap gap-2 border-t border-on-ink/10 px-6 pt-4 pb-[18px]" aria-label={t.methods}>
            {METHODS.map((method, i) => (
              <li key={method} className="flex items-center gap-1.5 rounded-full border border-on-ink/18 px-2.5 py-1 text-mono-s">
                <span className="text-on-ink/55">{i + 1}</span>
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
export function FinalCta({ copy }: { copy: LandingCopy }) {
  const t = copy.cta;
  return (
    <section aria-labelledby="final-title" className="pt-20 pb-16 lg:pt-32 lg:pb-24">
      <Container className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-end lg:gap-20">
        <div className="flex flex-col items-start gap-6">
          <Seal size={56} />
          <h2 id="final-title" className="text-balance font-fude text-[48px] leading-[54px] text-ink lg:text-[80px] lg:leading-[86px]">
            {t.title}
          </h2>
          <p className="max-w-[46ch] text-body-l text-secondary">{t.lead}</p>
          <ButtonLink href="/login" kind="ink" size="l" icon="key">
            {t.button}
          </ButtonLink>
        </div>
        <div id="verify" className="flex scroll-mt-24 flex-col gap-3 border-t border-ink pt-5">
          <p className="text-body-m text-secondary">{t.haveLink}</p>
          <VerifyForm copy={copy.verifyForm} />
        </div>
      </Container>
    </section>
  );
}
