"use client";

import { useRef, useState } from "react";
import { CopyPill } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { formatClock, shortHash } from "@/lib/format";

export interface GalleryImage {
  url: string;
  width: number | null;
  height: number | null;
}

export interface GalleryMarker {
  ordinal: number;
  label: string;
  atSeconds: number;
  isSeal: boolean;
}

type View = "work" | "timelapse";

export function Gallery({
  routeLabel,
  title,
  image,
  timelapseUrl,
  timelapseHash,
  sealed,
  markers,
}: {
  routeLabel: string;
  title: string;
  image: GalleryImage | null;
  timelapseUrl: string | null;
  timelapseHash: string | null;
  sealed: boolean;
  markers: GalleryMarker[];
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [view, setView] = useState<View>("work");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const seek = (seconds: number) => {
    setView("timelapse");
    // The video element mounts on the next render when switching views.
    requestAnimationFrame(() => {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = seconds;
      void video.play();
    });
  };

  const togglePlay = () => {
    if (view !== "timelapse") {
      setView("timelapse");
      requestAnimationFrame(() => void videoRef.current?.play());
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  };

  const progress = duration > 0 ? Math.min(1, time / duration) : 0;

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label="Artwork and timelapse">
      <div className="flex items-center justify-between gap-4">
        <span className="flex min-w-0 items-center gap-2 text-muted">
          <Icon name="link" size={14} />
          <span className="truncate text-mono-s">{routeLabel}</span>
        </span>
        {timelapseUrl && (
          <div className="flex shrink-0 gap-0.5 rounded-sm bg-subtle p-0.5" role="tablist" aria-label="Gallery view">
            <SegmentButton active={view === "work"} onClick={() => setView("work")} icon="image">
              Final work
            </SegmentButton>
            <SegmentButton active={view === "timelapse"} onClick={() => setView("timelapse")} icon="play">
              Verified timelapse
            </SegmentButton>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-md border border-hairline bg-canvas p-3 shadow-gallery sm:p-5">
        <div className="flex aspect-[742/690] items-center justify-center overflow-hidden rounded-[2px] bg-subtle">
          {view === "timelapse" && timelapseUrl ? (
            <video
              ref={videoRef}
              src={timelapseUrl}
              className="size-full object-contain"
              preload="metadata"
              playsInline
              controls={false}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
              aria-label={`Timelapse of ${title}`}
            />
          ) : image ? (
            // eslint-disable-next-line @next/next/no-img-element -- evidence must be served byte-exact, not re-encoded
            <img
              src={image.url}
              width={image.width ?? undefined}
              height={image.height ?? undefined}
              alt={title}
              className="size-full object-contain"
            />
          ) : (
            <div className="flex max-w-sm flex-col items-center gap-2 px-6 text-center">
              <Icon name="image" size={28} className="text-muted" />
              <p className="text-label-m text-ink">Artwork file not published</p>
              <p className="text-body-s text-secondary">
                The process record on the right is read directly from Stellar and is complete without it.
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-md border border-hairline bg-canvas px-5 pt-4 pb-3">
        {timelapseUrl ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-on-ink hover:bg-ink/85"
                aria-label={playing ? "Pause timelapse" : "Play timelapse"}
              >
                {playing ? (
                  <span className="flex gap-[3px]" aria-hidden>
                    <span className="h-3.5 w-[3px] rounded-[1px] bg-on-ink" />
                    <span className="h-3.5 w-[3px] rounded-[1px] bg-on-ink" />
                  </span>
                ) : (
                  <Icon name="play" size={16} />
                )}
              </button>
              <span className="text-mono-m text-ink tabular-nums">
                {formatClock(time)} / {formatClock(duration)}
              </span>
              <span className="min-w-0 flex-1 text-body-s text-secondary">
                Verified timelapse · jump to each HK challenge
              </span>
              {timelapseHash && (
                <CopyPill
                  tone="canvas"
                  value={timelapseHash}
                  display={`timelapse ${shortHash(timelapseHash, 6, 4)}`}
                  label="timelapse hash"
                />
              )}
            </div>
            <Scrubber
              progress={progress}
              duration={duration}
              markers={markers}
              onSeek={seek}
            />
          </>
        ) : (
          <TimelapseNote sealed={sealed} timelapseHash={timelapseHash} />
        )}
      </div>
    </section>
  );
}

function SegmentButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: "image" | "play";
  children: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex items-center gap-1 rounded-xs px-3 py-1 text-label-s ${
        active ? "bg-canvas text-ink shadow-segment" : "text-secondary hover:text-ink"
      }`}
    >
      <Icon name={icon} size={14} />
      {children}
    </button>
  );
}

function Scrubber({
  progress,
  duration,
  markers,
  onSeek,
}: {
  progress: number;
  duration: number;
  markers: GalleryMarker[];
  onSeek: (seconds: number) => void;
}) {
  const position = (seconds: number) => (duration > 0 ? Math.min(100, (seconds / duration) * 100) : 0);

  return (
    <div className="relative h-16 select-none">
      <button
        type="button"
        className="absolute inset-x-0 top-2 h-5 cursor-pointer"
        aria-label="Seek timelapse"
        onClick={(event) => {
          if (duration <= 0) return;
          const rect = event.currentTarget.getBoundingClientRect();
          onSeek(((event.clientX - rect.left) / rect.width) * duration);
        }}
      >
        <span className="absolute inset-x-0 top-1.5 h-1 rounded-[2px] bg-hairline" />
        <span
          className="absolute top-1.5 left-0 h-1 rounded-[2px] bg-ink"
          style={{ width: `${progress * 100}%` }}
        />
        <span
          className="absolute top-0 size-3.5 -translate-x-1/2 rounded-full border-2 border-ink bg-canvas"
          style={{ left: `${progress * 100}%` }}
          aria-hidden
        />
      </button>
      {duration > 0 &&
        markers.map((marker) => (
          <button
            key={marker.ordinal}
            type="button"
            onClick={() => onSeek(marker.atSeconds)}
            className="group absolute top-0 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${position(marker.atSeconds)}%` }}
            aria-label={`Jump to M${marker.ordinal} ${marker.label} at ${formatClock(marker.atSeconds)}`}
          >
            <span className={`h-5 w-[3px] rounded-[1.5px] ${marker.isSeal ? "bg-vermilion" : "bg-ink"}`} />
            <span
              className={`mt-2 flex items-center gap-1.5 rounded-full px-2 py-[3px] text-label-s whitespace-nowrap ${
                marker.isSeal ? "bg-vermilion-tint text-vermilion" : "bg-subtle text-ink group-hover:bg-hairline"
              }`}
            >
              M{marker.ordinal} {marker.label}
              <span className={`font-mono font-normal ${marker.isSeal ? "" : "text-secondary"}`}>
                {formatClock(marker.atSeconds)}
              </span>
            </span>
          </button>
        ))}
    </div>
  );
}

function TimelapseNote({ sealed, timelapseHash }: { sealed: boolean; timelapseHash: string | null }) {
  if (!sealed) {
    return (
      <p className="py-1 text-body-s text-secondary">
        Work in process. The timelapse is attached when the artist seals it.
      </p>
    );
  }
  if (!timelapseHash) {
    return (
      <p className="py-1 text-body-s text-secondary">
        Sealed without a timelapse. The milestones on the right are the process record.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-1">
      <p className="text-body-s text-secondary">Timelapse fingerprint anchored on Stellar. The video is not published.</p>
      <CopyPill tone="canvas" value={timelapseHash} display={`timelapse ${shortHash(timelapseHash, 6, 4)}`} label="timelapse hash" />
    </div>
  );
}
