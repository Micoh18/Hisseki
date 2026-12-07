import { Icon } from "@/components/ui/icon";

/**
 * A looping, muted video supplied by the team. Figma's posters are
 * placeholders, so nothing renders until a real file is passed in.
 */
export interface LandingVideo {
  /** MP4/WebM path under public/ or an https URL. */
  src: string;
  /** First frame shown before playback and to reduced-motion users. */
  poster?: string;
  /** Badge text, e.g. "Loop · 8s · 16:9". */
  badge?: string;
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

export function LoopVideo({ video, className = "" }: { video: LandingVideo; className?: string }) {
  return (
    <video
      className={className}
      src={video.src}
      poster={video.poster}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden
    />
  );
}

/** Video slot 02 (Figma 50:1077): the process over time, with caption. */
export function ProcessVideo({ video, caption }: { video: LandingVideo; caption: string }) {
  return (
    <figure className="flex w-full flex-col gap-3.5 rounded-lg border border-hairline bg-canvas p-4 pb-3.5 shadow-gallery lg:max-w-[672px]">
      <div className="relative aspect-video overflow-hidden rounded-xs bg-subtle">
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
