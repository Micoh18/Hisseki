import { Icon } from "@/components/ui/icon";

/** One rendition of a looping, muted video: WebM first, MP4 for browsers without WebM. */
export interface VideoSource {
  webm?: string;
  mp4?: string;
}

/**
 * A looping, muted ambient video (Figma page "04 · Assets"). Generated
 * footage only ever shows material and light, never hands or artwork.
 */
export interface LandingVideo extends VideoSource {
  /** First frame, shown before playback and to reduced-motion users. */
  poster: string;
  /** Portrait rendition for phones (below 640 px). */
  portrait?: VideoSource & { poster?: string };
  /** Badge text, e.g. "Loop · 8s · 16:9". */
  badge?: string;
  /** Square footage, such as a drawing app's timelapse. Defaults to 16:9. */
  square?: boolean;
}

export function VideoBadge({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-ink px-3 py-[7px] text-mono-s text-on-ink">
      <span className="size-1.5 rounded-full bg-on-ink" aria-hidden />
      <Icon name="repeat" size={12} />
      {children}
    </span>
  );
}

const PORTRAIT = "(max-width: 639px)";

/**
 * Poster underneath, video on top. Reduced-motion users keep the still
 * poster; everyone else gets the loop. Portrait sources are picked by
 * <source media>, so phones never download the landscape file.
 */
export function LoopVideo({ video, className = "" }: { video: LandingVideo; className?: string }) {
  const portrait = video.portrait;
  return (
    <>
      <picture>
        {portrait?.poster && <source media={PORTRAIT} srcSet={portrait.poster} />}
        <img src={video.poster} alt="" className={className} />
      </picture>
      <video
        className={`absolute inset-0 motion-reduce:hidden ${className}`}
        poster={video.poster}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden
      >
        {portrait?.webm && <source media={PORTRAIT} src={portrait.webm} type="video/webm" />}
        {portrait?.mp4 && <source media={PORTRAIT} src={portrait.mp4} type="video/mp4" />}
        {video.webm && <source src={video.webm} type="video/webm" />}
        {video.mp4 && <source src={video.mp4} type="video/mp4" />}
      </video>
    </>
  );
}

/** Video slot 02 (Figma 50:1077): the process over time, with caption. */
export function ProcessVideo({ video, caption }: { video: LandingVideo; caption: string }) {
  return (
    <figure className="flex w-full flex-col gap-3.5 rounded-lg border border-hairline bg-canvas p-4 pb-3.5 lg:max-w-[672px]">
      <div className={`relative overflow-hidden rounded-xs bg-subtle ${video.square ? "aspect-square" : "aspect-video"}`}>
        <LoopVideo video={video} className="size-full object-cover" />
        {video.badge && (
          <span className="absolute top-4 left-4">
            <VideoBadge>{video.badge}</VideoBadge>
          </span>
        )}
      </div>
      <figcaption className="px-1 text-body-s text-secondary">{caption}</figcaption>
    </figure>
  );
}
