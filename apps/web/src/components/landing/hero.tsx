import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { LoopVideo, VideoBadge, type LandingVideo } from "./media";

const TRUST = ["Face ID or fingerprint", "No fees for artists", "Checkable with a QR"];

/**
 * Above the fold: the thesis in one screen, one primary action. Plain words
 * only; the chain shows up further down the page.
 */
export function Hero({ demoHref, video }: { demoHref: string | null; video?: LandingVideo }) {
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      {video && (
        <div className="absolute inset-0 -z-10" aria-hidden>
          <LoopVideo video={video} className="size-full object-cover motion-reduce:hidden" />
          <div className="absolute inset-x-0 bottom-0 h-[220px] bg-gradient-to-b from-archive/0 to-archive" />
        </div>
      )}

      <div className="mx-auto flex min-h-[560px] w-full max-w-[1248px] flex-col items-center justify-center px-6 py-24 lg:min-h-[760px] lg:py-[163px]">
        <div className="flex flex-col items-center gap-6 text-center">
          <p className="inline-flex items-center gap-2.5 rounded-full border border-hairline bg-canvas py-[7px] pr-4 pl-3.5 text-mono-xs text-secondary">
            <span className="size-2 rounded-full bg-verified" aria-hidden />
            Proof of human process
          </p>

          <h1 id="hero-title" className="font-serif text-[52px] leading-none tracking-[-0.02em] text-ink sm:text-[72px] lg:text-[96px]">
            The stroke can be imitated.
            <br />
            <em>The trail takes time.</em>
          </h1>

          <p className="max-w-[620px] text-body-l text-secondary">
            Hisseki records your process as it happens: codes drawn from Stellar ledgers, written on your canvas and
            anchored in order, hours or days apart. A fake would have to be staged over that same time. No fees,
            nothing to install, and anyone can check it with a QR code.
          </p>

          <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
            <ButtonLink href="/login" kind="ink" size="l">
              Start<span className="sr-only"> with Hisseki</span>
            </ButtonLink>
            {demoHref && (
              <ButtonLink href={demoHref} kind="outline" size="l">
                See a real record
                <Icon name="arrow-right" size={18} />
              </ButtonLink>
            )}
          </div>

          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2" aria-label="What you get">
            {TRUST.map((item) => (
              <li key={item} className="flex items-center gap-1.5 text-label-s text-secondary">
                <Icon name="check" size={14} className="text-verified" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {video?.badge && (
        <span className="absolute right-6 bottom-6 hidden lg:block">
          <VideoBadge>{video.badge}</VideoBadge>
        </span>
      )}
    </section>
  );
}
