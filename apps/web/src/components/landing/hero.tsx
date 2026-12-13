import { Seal } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { LandingCopy } from "./copy";
import { LoopVideo, VideoBadge, type LandingVideo } from "./media";

/** The example trail drawn in the hero. Times are illustrative; the live record is further down. */
const TRAIL = [
  { code: "HK-7F2A", time: "09:14" },
  { gap: "+26 h" },
  { code: "HK-19C4", time: "13:42" },
  { gap: { en: "+3 days", es: "+3 días" } },
  { seal: true, time: "17:58" },
] as const;

/**
 * Above the fold: the thesis in the brand face, then the thing itself, a
 * trail of ledger codes hours and days apart. The trail draws itself once
 * (the page's only unprompted motion) and holds still for reduced motion.
 */
export function Hero({
  copy,
  locale,
  demoHref,
  video,
}: {
  copy: LandingCopy;
  locale: "en" | "es";
  demoHref: string | null;
  video?: LandingVideo;
}) {
  const t = copy.hero;
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      {video && (
        <div className="absolute inset-0 -z-10" aria-hidden>
          <div className="absolute inset-0 opacity-55">
            <LoopVideo video={video} className="size-full object-cover" />
          </div>
          <div className="absolute inset-x-0 bottom-0 h-[260px] bg-gradient-to-b from-archive/0 to-archive" />
        </div>
      )}

      <div className="mx-auto flex w-full max-w-[1248px] flex-col gap-12 px-6 pt-14 pb-16 lg:gap-16 lg:pt-20 lg:pb-24">
        <h1 id="hero-title" className="font-fude text-[50px] leading-[1.04] text-balance text-ink sm:text-[76px] lg:text-[100px]">
          <span className="block">{t.line1}</span>
          <span className="block lg:pl-[1.4em]">{t.line2}</span>
        </h1>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,560px)_1fr] lg:items-end lg:gap-16">
          <p className="text-[19px] leading-[29px] text-secondary">{t.lead}</p>
          <div className="flex flex-col gap-4 lg:items-end">
            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <ButtonLink href="/login" kind="ink" size="l" icon="key">
                {t.primary}
              </ButtonLink>
              {demoHref && (
                <ButtonLink href={demoHref} kind="outline" size="l">
                  {t.secondary}
                </ButtonLink>
              )}
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-1.5" aria-label={t.trailLabel}>
              {t.trust.map((item) => (
                <li key={item} className="flex items-center gap-1.5 text-label-s text-secondary">
                  <Icon name="check" size={14} className="text-verified" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <HeroTrail copy={copy} locale={locale} />
      </div>

      {video?.badge && (
        <span className="absolute right-6 bottom-6 hidden lg:block">
          <VideoBadge>{video.badge}</VideoBadge>
        </span>
      )}
    </section>
  );
}

function HeroTrail({ copy, locale }: { copy: LandingCopy; locale: "en" | "es" }) {
  const t = copy.hero;
  let step = 0;
  return (
    <figure className="flex flex-col gap-4 border-t border-ink pt-5">
      <figcaption className="text-label-s text-secondary">{t.trailLabel}</figcaption>
      <ol className="hero-trail relative grid grid-cols-1 gap-5 sm:grid-cols-[auto_1fr_auto_1fr_auto] sm:items-center sm:gap-0">
        {TRAIL.map((item, i) => {
          if ("gap" in item) {
            const gap = typeof item.gap === "string" ? item.gap : item.gap[locale];
            return (
              <li key={i} className="ml-[42px] flex items-center gap-3 border-l-[3px] border-ink py-1.5 pl-4 sm:ml-0 sm:border-l-0 sm:px-4 sm:py-0" aria-label={gap}>
                <span className="hero-trail-line h-[3px] flex-1 rounded-full bg-ink max-sm:hidden" style={{ animationDelay: `${i * 220}ms` }} aria-hidden />
                <span className="text-mono-m whitespace-nowrap text-secondary">{gap}</span>
                <span className="hero-trail-line h-[3px] flex-1 rounded-full bg-ink max-sm:hidden" style={{ animationDelay: `${i * 220 + 110}ms` }} aria-hidden />
              </li>
            );
          }
          const label = t.trailSteps[step++]!;
          return (
            <li key={i} className="hero-trail-stop flex items-center gap-3" style={{ animationDelay: `${i * 220}ms` }}>
              {"seal" in item ? (
                <span className="flex items-center gap-2.5 rounded-md border border-strong bg-canvas py-2 pr-3.5 pl-2">
                  <Seal size={30} />
                  <span className="text-mono-m font-bold text-vermilion">{t.sealed}</span>
                </span>
              ) : (
                <span className="rounded-md border border-strong bg-canvas px-3 py-2 text-mono-m font-bold tracking-[0.02em] text-ink">
                  {item.code}
                </span>
              )}
              <span className="flex flex-col">
                <span className="text-label-m text-ink">{label}</span>
                <span className="text-mono-s text-secondary">{item.time}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
