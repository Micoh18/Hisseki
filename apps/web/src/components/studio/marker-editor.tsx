"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import type { TimelapseMarker } from "@/lib/offchain";

/** Contract B shape for `PUT /api/works/markers`. `milestoneIndex: null` is the seal. */
export type { TimelapseMarker };

export interface MarkerTarget {
  milestoneIndex: number | null;
  /** Short label for buttons and pins: "M1", "M2", "Seal". */
  label: string;
}

/** mm:ss, or h:mm:ss past an hour. */
export function formatMarkerTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${String(m).padStart(2, "0")}:${rest}`;
}

/** Accepts "42", "1:05", "01:05" or "1:02:03". Null when unreadable. */
export function parseMarkerTime(text: string): number | null {
  const parts = text.trim().split(":");
  if (parts.length === 0 || parts.length > 3 || parts.some((p) => !/^\d{1,3}$/.test(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const sameTarget = (a: number | null, b: number | null) => a === b;

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/**
 * Timelapse marker editor (wireframe 4, step 4). The artist scrubs to where
 * each challenge code appears and marks it. Markers are navigation for the
 * verifier and labelled "marked by the artist" on the public page.
 */
export function MarkerEditor({
  src,
  targets,
  markers,
  onChange,
  disabled = false,
  className = "",
}: {
  /** The timelapse file (preferred: plays locally, nothing is uploaded) or a URL. */
  src: Blob | string;
  targets: MarkerTarget[];
  markers: TimelapseMarker[];
  onChange: (markers: TimelapseMarker[]) => void;
  disabled?: boolean;
  className?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [current, setCurrent] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const hintId = useId();

  // Attach the source imperatively so a Blob's object URL lives exactly as long as this effect.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const url = typeof src === "string" ? src : URL.createObjectURL(src);
    el.src = url;
    return () => {
      el.removeAttribute("src");
      el.load();
      if (typeof src !== "string") URL.revokeObjectURL(url);
    };
  }, [src]);

  const markerFor = (target: MarkerTarget) => markers.find((m) => sameTarget(m.milestoneIndex, target.milestoneIndex));

  function setMarker(milestoneIndex: number | null, atSeconds: number | null) {
    const rest = markers.filter((m) => !sameTarget(m.milestoneIndex, milestoneIndex));
    if (atSeconds === null) return onChange(rest);
    const clamped = Math.min(Math.max(0, round1(atSeconds)), duration ?? Number.POSITIVE_INFINITY);
    onChange([...rest, { milestoneIndex, atSeconds: clamped }].sort((a, b) => a.atSeconds - b.atSeconds));
  }

  function seek(seconds: number) {
    const el = video.current;
    if (!el) return;
    el.currentTime = seconds;
    setCurrent(seconds);
  }

  const markedCount = targets.filter((t) => markerFor(t)).length;

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      <div className="overflow-hidden rounded-md border border-hairline bg-ink">
        <video
          ref={video}
          controls
          playsInline
          muted
          preload="metadata"
          className="aspect-video w-full bg-ink"
          aria-describedby={hintId}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            setDuration(Number.isFinite(d) ? d : null);
            setLoadError(false);
          }}
          onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
          onSeeked={(e) => setCurrent(e.currentTarget.currentTime)}
          onError={() => setLoadError(true)}
        />
      </div>

      {loadError && (
        <p className="rounded-xs bg-review-tint px-3 py-2 text-body-s text-ink" role="alert">
          This browser cannot play this video. The fingerprint is still valid; you can seal without markers.
        </p>
      )}

      {/* Track: where each marker sits on the timelapse. Pins are buttons that jump there. */}
      <div className="relative h-7 rounded-xs bg-subtle" aria-label="Markers on the timelapse" role="group">
        {duration ? (
          <>
            <span
              className="absolute top-0 bottom-0 w-0.5 bg-ink"
              style={{ left: `${(current / duration) * 100}%` }}
              aria-hidden
            />
            {targets.map((t) => {
              const m = markerFor(t);
              if (!m) return null;
              return (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => seek(m.atSeconds)}
                  className={`absolute top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 rounded-xs bg-verified px-1.5 py-0.5 font-mono text-[11px] leading-[14px] font-medium text-on-ink ${focusRing}`}
                  style={{ left: `${(m.atSeconds / duration) * 100}%` }}
                  aria-label={`Go to ${t.label} at ${formatMarkerTime(m.atSeconds)}`}
                >
                  {t.label}
                </button>
              );
            })}
          </>
        ) : (
          <span className="absolute inset-0 flex items-center px-3 text-label-s text-secondary">Loading video…</span>
        )}
      </div>

      <p id={hintId} className="text-body-s text-secondary">
        Scrub until each code is visible, then tap “Mark”. Current position:{" "}
        <span className="font-mono text-ink tabular-nums">{formatMarkerTime(current)}</span>
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {targets.map((t) => {
          const m = markerFor(t);
          return (
            <button
              key={t.label}
              type="button"
              disabled={disabled || duration === null}
              onClick={() => setMarker(t.milestoneIndex, current)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-sm border px-3 py-2 text-label-m transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${
                m
                  ? "border-verified bg-verified-tint text-verified hover:bg-verified-tint/70"
                  : "border-ink bg-canvas text-ink hover:bg-subtle"
              }`}
            >
              {m && <Icon name="check" size={14} />}
              {m ? `Mark ${t.label} again` : `Mark ${t.label} here`}
            </button>
          );
        })}
      </div>

      <ul className="flex flex-col divide-y divide-hairline rounded-md border border-hairline bg-canvas" aria-label="Marked times">
        {targets.map((t) => (
          <MarkerRow
            key={t.label}
            target={t}
            marker={markerFor(t) ?? null}
            disabled={disabled}
            onSet={(s) => setMarker(t.milestoneIndex, s)}
            onSeek={seek}
          />
        ))}
      </ul>
      <p className="text-label-s text-secondary" aria-live="polite">
        {markedCount} of {targets.length} marked · markers are optional and labelled “marked by the artist”.
      </p>
    </div>
  );
}

function MarkerRow({
  target,
  marker,
  disabled,
  onSet,
  onSeek,
}: {
  target: MarkerTarget;
  marker: TimelapseMarker | null;
  disabled: boolean;
  onSet: (seconds: number | null) => void;
  onSeek: (seconds: number) => void;
}) {
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const shown = draft ?? (marker ? formatMarkerTime(marker.atSeconds) : "");

  function commit() {
    if (draft === null) return;
    if (draft.trim() === "") {
      onSet(null);
    } else {
      const parsed = parseMarkerTime(draft);
      if (parsed === null) {
        setInvalid(true);
        return;
      }
      onSet(parsed);
    }
    setDraft(null);
    setInvalid(false);
  }

  const small = `inline-flex size-8 items-center justify-center rounded-xs border border-strong bg-canvas text-label-s text-ink hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2">
      <label htmlFor={inputId} className="w-12 shrink-0 font-mono text-label-m text-ink">
        {target.label}
      </label>
      <input
        id={inputId}
        type="text"
        inputMode="numeric"
        placeholder="mm:ss"
        value={shown}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${inputId}-error` : undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          setInvalid(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setDraft(null);
            setInvalid(false);
          }
        }}
        className={`h-8 w-24 rounded-xs border bg-canvas px-2 font-mono text-[13px] text-ink tabular-nums placeholder:text-secondary ${focusRing} ${
          invalid ? "border-ink" : "border-strong"
        }`}
      />
      <button
        type="button"
        className={small}
        disabled={disabled || !marker}
        onClick={() => marker && onSet(marker.atSeconds - 1)}
        aria-label={`Move ${target.label} one second earlier`}
      >
        −1s
      </button>
      <button
        type="button"
        className={small}
        disabled={disabled || !marker}
        onClick={() => marker && onSet(marker.atSeconds + 1)}
        aria-label={`Move ${target.label} one second later`}
      >
        +1s
      </button>
      <span className="flex-1" />
      <button
        type="button"
        className={`${small} w-auto px-2`}
        disabled={!marker}
        onClick={() => marker && onSeek(marker.atSeconds)}
      >
        <Icon name="play" size={12} className="mr-1" />
        Go to
      </button>
      <button
        type="button"
        className={`${small} w-auto px-2`}
        disabled={disabled || !marker}
        onClick={() => onSet(null)}
        aria-label={`Clear ${target.label}`}
      >
        Clear
      </button>
      {invalid && (
        <p id={`${inputId}-error`} className="w-full text-label-s text-ink" role="alert">
          Write the time as mm:ss, for example 01:42.
        </p>
      )}
    </li>
  );
}
