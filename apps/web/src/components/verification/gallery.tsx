"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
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

interface GalleryState {
  title: string;
  image: GalleryImage | null;
  imageWithheld: boolean;
  timelapseUrl: string | null;
  timelapseHash: string | null;
  sealed: boolean;
  markers: GalleryMarker[];
  view: View;
  setView: (view: View) => void;
  playing: boolean;
  setPlaying: (playing: boolean) => void;
  time: number;
  setTime: (time: number) => void;
  duration: number;
  setDuration: (duration: number) => void;
  seek: (seconds: number) => void;
  togglePlay: () => void;
}

const GalleryContext = createContext<GalleryState | null>(null);
/** Kept apart from the state so reading state during render never touches a ref. */
const VideoRefContext = createContext<RefObject<HTMLVideoElement | null> | null>(null);

function useGallery(): GalleryState {
  const state = useContext(GalleryContext);
  if (!state) throw new Error("Gallery parts must be rendered inside <GalleryProvider>");
  return state;
}

/**
 * Shares the artwork / timelapse state between the stage and the controls, so
 * the page can place them apart: under the artwork on desktop, after the seal
 * backing on mobile.
 */
export function GalleryProvider({
  title,
  image,
  imageWithheld = false,
  timelapseUrl,
  timelapseHash,
  sealed,
  markers,
  children,
}: {
  title: string;
  image: GalleryImage | null;
  /** The artwork file exists but does not match its anchored digest, so it is not shown. */
  imageWithheld?: boolean;
  timelapseUrl: string | null;
  timelapseHash: string | null;
  sealed: boolean;
  markers: GalleryMarker[];
  children: ReactNode;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [view, setView] = useState<View>("work");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const withVideo = useCallback((run: (video: HTMLVideoElement) => void) => {
    setView("timelapse");
    // The video element mounts on the next render when switching views.
    requestAnimationFrame(() => {
      const video = videoRef.current;
      if (video) run(video);
    });
  }, []);

  const seek = useCallback(
    (seconds: number) =>
      withVideo((video) => {
        video.currentTime = seconds;
        void video.play();
      }),
    [withVideo],
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (view !== "timelapse" || !video) {
      withVideo((v) => void v.play());
      return;
    }
    if (video.paused) void video.play();
    else video.pause();
  }, [view, withVideo]);

  const state = useMemo<GalleryState>(
    () => ({
      title,
      image,
      imageWithheld,
      timelapseUrl,
      timelapseHash,
      sealed,
      markers,
      view,
      setView,
      playing,
      setPlaying,
      time,
      setTime,
      duration,
      setDuration,
      seek,
      togglePlay,
    }),
    [title, image, imageWithheld, timelapseUrl, timelapseHash, sealed, markers, view, playing, time, duration, seek, togglePlay],
  );

  return (
    <VideoRefContext.Provider value={videoRef}>
      <GalleryContext.Provider value={state}>{children}</GalleryContext.Provider>
    </VideoRefContext.Provider>
  );
}

/** Route label, view toggle and the artwork (or the timelapse video) itself. */
export function GalleryStage({ routeLabel }: { routeLabel: string }) {
  const g = useGallery();
  const videoRef = useContext(VideoRefContext);
  const toggle = g.timelapseUrl ? <ViewToggle /> : null;

  return (
    <section className="flex min-w-0 flex-col gap-3 lg:gap-4" aria-label="Artwork">
      <div className="hidden items-center justify-between gap-4 lg:flex">
        <span className="flex min-w-0 items-center gap-2 text-secondary">
          <Icon name="link" size={14} />
          <span className="truncate text-mono-s">{routeLabel}</span>
        </span>
        {toggle}
      </div>

      <div className="overflow-hidden rounded-xs bg-subtle lg:rounded-md lg:border lg:border-hairline lg:bg-canvas lg:p-5 lg:shadow-gallery">
        <div className="flex aspect-[342/290] items-center justify-center overflow-hidden rounded-[2px] bg-subtle lg:aspect-[742/690]">
          {g.view === "timelapse" && g.timelapseUrl ? (
            <video
              ref={videoRef}
              src={g.timelapseUrl}
              className="size-full object-contain"
              preload="metadata"
              playsInline
              controls={false}
              onPlay={() => g.setPlaying(true)}
              onPause={() => g.setPlaying(false)}
              onTimeUpdate={(event) => g.setTime(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => g.setDuration(event.currentTarget.duration)}
              aria-label={`Timelapse of ${g.title}`}
            />
          ) : g.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- evidence must be served byte-exact, not re-encoded
            <img
              src={g.image.url}
              width={g.image.width ?? undefined}
              height={g.image.height ?? undefined}
              alt={g.title}
              className="size-full object-contain"
              fetchPriority="high"
            />
          ) : g.imageWithheld ? (
            <div className="flex max-w-sm flex-col items-center gap-2 px-6 text-center">
              <Icon name="image" size={28} className="text-error" />
              <p className="text-label-m text-error">Artwork withheld: file does not match</p>
              <p className="text-body-s text-secondary">
                The stored file is not the one whose fingerprint the artist anchored on Stellar, so it is not shown here.
              </p>
            </div>
          ) : (
            <div className="flex max-w-sm flex-col items-center gap-2 px-6 text-center">
              <Icon name="image" size={28} className="text-secondary" />
              <p className="text-label-m text-ink">Artwork file not published</p>
              <p className="text-body-s text-secondary">
                The process record is read directly from Stellar and is complete without it.
              </p>
            </div>
          )}
        </div>
      </div>

      {toggle && <div className="lg:hidden">{toggle}</div>}
    </section>
  );
}

function ViewToggle() {
  const g = useGallery();
  return (
    <div className="flex w-fit shrink-0 gap-0.5 rounded-sm bg-subtle p-0.5" role="group" aria-label="Gallery view">
      <SegmentButton active={g.view === "work"} onClick={() => g.setView("work")} icon="image">
        Final work
      </SegmentButton>
      <SegmentButton active={g.view === "timelapse"} onClick={() => g.setView("timelapse")} icon="play">
        Timelapse
      </SegmentButton>
    </div>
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
      aria-pressed={active}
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

/** Play button, clock and the M1/M2/… markers that jump to each challenge. */
export function TimelapseControls({ className = "" }: { className?: string }) {
  const g = useGallery();
  const progress = g.duration > 0 ? Math.min(1, g.time / g.duration) : 0;

  return (
    <section
      aria-label="Timelapse"
      className={`flex flex-col gap-3 rounded-md border border-hairline bg-canvas px-4 pt-4 pb-3 lg:px-5 ${className}`}
    >
      {g.timelapseUrl ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={g.togglePlay}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-on-ink hover:bg-ink/85"
              aria-label={g.playing ? "Pause timelapse" : "Play timelapse"}
            >
              {g.playing ? (
                <span className="flex gap-[3px]" aria-hidden>
                  <span className="h-3.5 w-[3px] rounded-[1px] bg-on-ink" />
                  <span className="h-3.5 w-[3px] rounded-[1px] bg-on-ink" />
                </span>
              ) : (
                <Icon name="play" size={16} />
              )}
            </button>
            <span className="text-mono-m text-ink tabular-nums">
              {formatClock(g.time)} / {formatClock(g.duration)}
            </span>
            <span className="min-w-0 flex-1 text-body-s text-secondary">
              Timelapse · checked against its Stellar fingerprint when uploaded · jump to each HK challenge
            </span>
            {g.timelapseHash && (
              <CopyPill
                tone="canvas"
                value={g.timelapseHash}
                display={`timelapse ${shortHash(g.timelapseHash, 6, 4)}`}
                label="timelapse hash"
              />
            )}
          </div>
          <Scrubber progress={progress} duration={g.duration} markers={g.markers} onSeek={g.seek} />
        </>
      ) : (
        <TimelapseNote sealed={g.sealed} timelapseHash={g.timelapseHash} />
      )}
    </section>
  );
}

/** Markers closer than this share of the video get their labels in a row instead of over the track. */
const MIN_LABEL_GAP = 0.18;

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
  const share = (seconds: number) => (duration > 0 ? Math.min(1, Math.max(0, seconds / duration)) : 0);
  const crowded =
    duration <= 0 ||
    markers.some((marker, i) => i > 0 && share(marker.atSeconds) - share(markers[i - 1]!.atSeconds) < MIN_LABEL_GAP);

  const pillTone = (marker: GalleryMarker) =>
    marker.isSeal ? "bg-vermilion-tint text-vermilion" : "bg-subtle text-ink hover:bg-hairline";

  const markerButton = (marker: GalleryMarker, extra = "", style?: CSSProperties) => (
    <button
      key={marker.ordinal}
      type="button"
      onClick={() => onSeek(marker.atSeconds)}
      className={`flex items-center gap-1.5 rounded-full px-2 py-[3px] text-label-s whitespace-nowrap ${pillTone(marker)} ${extra}`}
      style={style}
      aria-label={`Jump to M${marker.ordinal} ${marker.label} at ${formatClock(marker.atSeconds)}`}
    >
      M{marker.ordinal} {marker.label}
      <span className={`font-mono font-normal ${marker.isSeal ? "" : "text-secondary"}`}>{formatClock(marker.atSeconds)}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className={`relative select-none ${crowded ? "h-8" : "h-8 lg:h-16"}`}>
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 1}
          step={0.1}
          value={progress * (duration > 0 ? duration : 1)}
          onChange={(event) => onSeek(Number(event.currentTarget.value))}
          disabled={duration <= 0}
          aria-label="Seek timelapse"
          aria-valuetext={`${formatClock(progress * duration)} of ${formatClock(duration)}`}
          className="peer absolute inset-x-0 top-1.5 z-10 h-5 w-full cursor-pointer opacity-0 disabled:cursor-default"
        />
        <span className="absolute inset-x-0 top-3.5 h-1 rounded-[2px] bg-hairline" aria-hidden />
        <span className="absolute top-3.5 left-0 h-1 rounded-[2px] bg-ink" style={{ width: `${progress * 100}%` }} aria-hidden />
        {duration > 0 &&
          markers.map((marker) => (
            <span
              key={marker.ordinal}
              className={`absolute top-1.5 h-5 w-[3px] -translate-x-1/2 rounded-[1.5px] ${marker.isSeal ? "bg-vermilion" : "bg-ink"}`}
              style={{ left: `${share(marker.atSeconds) * 100}%` }}
              aria-hidden
            />
          ))}
        <span
          className="absolute top-[9px] size-3.5 -translate-x-1/2 rounded-full border-2 border-ink bg-canvas peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
          style={{ left: `${progress * 100}%` }}
          aria-hidden
        />
        {!crowded && (
          <div className="absolute inset-x-0 top-8 hidden lg:block">
            {markers.map((marker) => {
              const at = share(marker.atSeconds);
              const align = at < 0.15 ? "-translate-x-[7px]" : at > 0.85 ? "-translate-x-[calc(100%-7px)]" : "-translate-x-1/2";
              return markerButton(marker, `absolute top-0 ${align}`, { left: `${at * 100}%` });
            })}
          </div>
        )}
      </div>
      {markers.length > 0 && (
        <ul className={`flex flex-wrap gap-1.5 ${crowded ? "" : "lg:hidden"}`} aria-label="Challenge markers">
          {markers.map((marker) => (
            <li key={marker.ordinal}>{markerButton(marker)}</li>
          ))}
        </ul>
      )}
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
        Sealed without a timelapse. The milestones are the process record.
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
