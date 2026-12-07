"use client";

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { buttonClass } from "@/components/ui/button";
import { CopyPill } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { groupHex, sha256File } from "@/lib/client/hash";
import { formatBytes, readImageInfo, readVideoInfo, type MediaInfo } from "@/lib/client/media";

export type DropzoneKind = "image" | "video";

/** What the dropzone reports once the file is fingerprinted. */
export interface HashedFile {
  file: File;
  /** Lowercase hex SHA-256, no prefix. */
  sha256: string;
  width: number | null;
  height: number | null;
  /** Videos only. */
  durationSeconds: number | null;
}

/** Contract B limits. */
export const DROPZONE_DEFAULTS: Record<DropzoneKind, { accept: string[]; maxBytes: number; formats: string }> = {
  image: {
    accept: ["image/png", "image/jpeg", "image/webp", "image/tiff"],
    maxBytes: 25 * 1024 * 1024,
    formats: "PNG, JPEG, WebP or TIFF",
  },
  video: {
    accept: ["video/mp4", "video/quicktime"],
    maxBytes: 200 * 1024 * 1024,
    formats: "MP4 or MOV",
  },
};

const EXTENSION_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  tif: "image/tiff",
  tiff: "image/tiff",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
};

/** Some systems report an empty type (MOV on Windows); fall back to the extension. */
function fileType(file: File) {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[ext] ?? "";
}

type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
const CORNERS: { key: Corner; label: string; position: string }[] = [
  { key: "top-left", label: "Top left", position: "0% 0%" },
  { key: "top-right", label: "Top right", position: "100% 0%" },
  { key: "bottom-left", label: "Bottom left", position: "0% 100%" },
  { key: "bottom-right", label: "Bottom right", position: "100% 100%" },
];
/** Share of the image width shown in the corner zoom. */
const ZOOM_FRACTION = 0.4;

type State =
  | { phase: "empty" }
  | { phase: "hashing"; file: File; fraction: number }
  | { phase: "hashed"; result: HashedFile; previewUrl: string | null }
  | { phase: "error"; message: string };

export interface DropzoneProps {
  kind: DropzoneKind;
  title: string;
  hint: string;
  /** Visible label for screen readers and the file picker, e.g. "Capture for M1". */
  label?: string;
  /** Code the artist should see in the capture. Enables the corner comparison. */
  expectedCode?: string;
  /** Offer "Take photo" on phones. Images only. Defaults to true for images. */
  allowCamera?: boolean;
  accept?: string[];
  maxBytes?: number;
  disabled?: boolean;
  onHashed?: (result: HashedFile) => void;
  /** Called when the artist removes or replaces the file. */
  onCleared?: () => void;
  className?: string;
}

/**
 * Dropzone (Figma 7:200). Empty → hashing → hashed | error. The SHA-256 is
 * computed in the browser; nothing is uploaded here.
 */
export function Dropzone({
  kind,
  title,
  hint,
  label,
  expectedCode,
  allowCamera = kind === "image",
  accept,
  maxBytes,
  disabled = false,
  onHashed,
  onCleared,
  className = "",
}: DropzoneProps) {
  const defaults = DROPZONE_DEFAULTS[kind];
  const acceptList = accept ?? defaults.accept;
  const limit = maxBytes ?? defaults.maxBytes;

  const [state, setState] = useState<State>({ phase: "empty" });
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const previewUrl = useRef<string | null>(null);
  const inputId = useId();
  const statusId = useId();

  const releasePreview = () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
  };

  useEffect(
    () => () => {
      abort.current?.abort();
      releasePreview();
    },
    [],
  );

  function reset(notify: boolean) {
    abort.current?.abort();
    abort.current = null;
    releasePreview();
    setState({ phase: "empty" });
    if (notify) onCleared?.();
  }

  async function handleFile(file: File) {
    const hadFile = state.phase === "hashed";
    abort.current?.abort();
    releasePreview();
    if (hadFile) onCleared?.();

    const type = fileType(file);
    if (!acceptList.includes(type)) {
      setState({ phase: "error", message: `“${file.name}” is not a ${defaults.formats} file.` });
      return;
    }
    if (file.size > limit) {
      setState({
        phase: "error",
        message: `“${file.name}” is ${formatBytes(file.size)}. The limit is ${formatBytes(limit)}.`,
      });
      return;
    }
    if (file.size === 0) {
      setState({ phase: "error", message: `“${file.name}” is empty.` });
      return;
    }

    const controller = new AbortController();
    abort.current = controller;
    setState({ phase: "hashing", file, fraction: 0 });

    try {
      const infoPromise: Promise<MediaInfo> = kind === "image" ? readImageInfo(file) : readVideoInfo(file);
      let lastPaint = 0;
      const sha256 = await sha256File(
        file,
        ({ fraction }) => {
          // Throttle re-renders to ~10 per second.
          const t = performance.now();
          if (fraction === 1 || t - lastPaint > 100) {
            lastPaint = t;
            setState({ phase: "hashing", file, fraction });
          }
        },
        { signal: controller.signal },
      );
      const info = await infoPromise;
      if (controller.signal.aborted) return;

      const result: HashedFile = {
        file,
        sha256,
        width: info.width,
        height: info.height,
        durationSeconds: info.durationSeconds,
      };
      // Only decodable images get a preview (TIFF usually is not).
      if (kind === "image" && info.width) previewUrl.current = URL.createObjectURL(file);
      setState({ phase: "hashed", result, previewUrl: previewUrl.current });
      onHashed?.(result);
    } catch (error) {
      if (controller.signal.aborted) return;
      setState({
        phase: "error",
        message:
          error instanceof DOMException && error.name === "NotReadableError"
            ? `“${file.name}” could not be read. It may have moved or been deleted.`
            : `The fingerprint of “${file.name}” could not be computed. Try again.`,
      });
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  }

  function onPick(input: HTMLInputElement | null) {
    const file = input?.files?.[0];
    if (input) input.value = "";
    if (file) void handleFile(file);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const file = event.dataTransfer.files[0];
    if (file) void handleFile(file);
  }

  const dropHandlers = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      if (!disabled) setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop,
  };

  const inputs = (
    <>
      <input
        ref={fileInput}
        id={inputId}
        type="file"
        accept={acceptList.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        disabled={disabled}
        onChange={(e) => onPick(e.currentTarget)}
      />
      {allowCamera && kind === "image" && (
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          disabled={disabled}
          onChange={(e) => onPick(e.currentTarget)}
        />
      )}
    </>
  );

  const pickButtons = (primaryLabel: string) => (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
      {allowCamera && kind === "image" && (
        <button
          type="button"
          className={buttonClass("outline", "m", "md:hidden")}
          onClick={() => cameraInput.current?.click()}
          disabled={disabled}
        >
          <Icon name="image" size={18} />
          Take photo
        </button>
      )}
      <button
        type="button"
        className={buttonClass("outline", "m")}
        onClick={() => fileInput.current?.click()}
        disabled={disabled}
        aria-describedby={statusId}
      >
        <Icon name="upload" size={18} />
        {primaryLabel}
      </button>
    </div>
  );

  if (state.phase === "hashed") {
    const { result } = state;
    const meta = [
      formatBytes(result.file.size),
      result.width && result.height ? `${result.width} × ${result.height} px` : null,
      result.durationSeconds ? `${Math.round(result.durationSeconds)} s` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <section
        aria-label={label ?? title}
        className={`flex flex-col gap-3 rounded-md border bg-canvas p-4 ${dragging ? "border-ink" : "border-hairline"} ${className}`}
        {...dropHandlers}
      >
        {inputs}
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xs bg-subtle">
            {state.previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL, never optimized
              <img src={state.previewUrl} alt="" className="size-full object-cover" />
            ) : (
              <Icon name={kind === "video" ? "play" : "image"} size={16} className="text-secondary" />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="truncate text-label-m text-ink" title={result.file.name}>
              {result.file.name}
            </p>
            <p className="text-body-s text-secondary">{meta}</p>
          </div>
          <p className="hidden shrink-0 items-center gap-1 text-label-s text-verified sm:flex">
            <Icon name="check" size={14} />
            Computed in your browser
          </p>
        </div>
        <p className="flex items-center gap-1 text-label-s text-verified sm:hidden">
          <Icon name="check" size={14} />
          Computed in your browser
        </p>

        <div className="flex items-start gap-2 rounded-xs bg-subtle px-3 py-2">
          <span className="pt-px text-overline text-secondary">SHA-256</span>
          <code className="min-w-0 flex-1 text-mono-s text-ink">{groupHex(result.sha256)}</code>
          <CopyPill value={result.sha256} display="" label="SHA-256 fingerprint" tone="subtle" />
        </div>

        {expectedCode && state.previewUrl && result.width && result.height && (
          <CornerCompare
            previewUrl={state.previewUrl}
            width={result.width}
            height={result.height}
            expectedCode={expectedCode}
          />
        )}
        {expectedCode && kind === "image" && !state.previewUrl && (
          <p className="text-body-s text-secondary">
            This browser cannot preview this format. Check that {expectedCode} is visible before you register.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {pickButtons("Choose another file")}
          <button
            type="button"
            className={buttonClass("outline", "m")}
            onClick={() => reset(true)}
            disabled={disabled}
          >
            Remove
          </button>
        </div>
        <p id={statusId} className="sr-only" aria-live="polite">
          Fingerprint computed for {result.file.name}.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label={label ?? title}
      className={`flex flex-col items-center gap-2 rounded-md border-[1.5px] border-dashed px-4 py-6 text-center md:px-6 md:py-8 ${
        dragging ? "border-ink bg-subtle" : state.phase === "error" ? "border-ink bg-archive" : "border-strong bg-archive"
      } ${disabled ? "opacity-60" : ""} ${className}`}
      {...dropHandlers}
    >
      {inputs}
      <span className="flex size-11 items-center justify-center rounded-full border border-hairline bg-canvas" aria-hidden>
        <Icon name={state.phase === "error" ? "image" : "upload"} size={20} className="text-ink" />
      </span>

      {state.phase === "hashing" ? (
        <HashingProgress file={state.file} fraction={state.fraction} onCancel={() => reset(false)} />
      ) : (
        <>
          <p className="text-heading-s text-ink">{title}</p>
          <p className="max-w-md text-body-s text-secondary">{hint}</p>
          {state.phase === "error" && (
            <p className="max-w-md rounded-xs bg-review-tint px-3 py-2 text-body-s text-ink" role="alert">
              {state.message}
            </p>
          )}
          <p className="hidden text-body-s text-secondary md:block">Drag it here, or</p>
          <div className="mt-1 flex w-full justify-center">
            {pickButtons(state.phase === "error" ? "Choose another file" : kind === "video" ? "Choose video" : "Choose file")}
          </div>
          <p id={statusId} className="text-label-s text-secondary">
            {defaults.formats} · up to {formatBytes(limit)}
          </p>
        </>
      )}
    </section>
  );
}

function HashingProgress({ file, fraction, onCancel }: { file: File; fraction: number; onCancel: () => void }) {
  const percent = Math.round(fraction * 100);
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-2">
      <p className="text-heading-s text-ink">Computing the fingerprint…</p>
      <p className="w-full truncate text-body-s text-secondary" title={file.name}>
        {file.name} · {formatBytes(file.size)}
      </p>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-hairline"
        role="progressbar"
        aria-label={`Fingerprint of ${file.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="h-full rounded-full bg-ink motion-safe:transition-[width]" style={{ width: `${percent}%` }} />
      </div>
      <div className="flex w-full items-center justify-between">
        <span className="font-mono text-label-s text-secondary tabular-nums">{percent}%</span>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xs text-label-s text-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ink"
        >
          Cancel
        </button>
      </div>
      <p className="text-label-s text-secondary">Computed in your browser. The file is not uploaded yet.</p>
    </div>
  );
}

/** Zoomed corner of the capture next to the expected code, so the artist can compare. */
function CornerCompare({
  previewUrl,
  width,
  height,
  expectedCode,
}: {
  previewUrl: string;
  width: number;
  height: number;
  expectedCode: string;
}) {
  const [corner, setCorner] = useState<Corner>("bottom-right");
  const groupName = useId();
  const position = CORNERS.find((c) => c.key === corner)!.position;
  // The 4:3 window shows ZOOM_FRACTION of the image width at its natural aspect.
  const cropHeightRatio = Math.min(1, (ZOOM_FRACTION * width * 3) / 4 / height);
  return (
    <div className="flex flex-col gap-3 border-t border-hairline pt-3 sm:flex-row sm:items-start">
      <div
        role="img"
        aria-label={`Zoomed ${corner.replace("-", " ")} corner of the capture`}
        className="aspect-[4/3] w-full shrink-0 rounded-xs border border-hairline bg-subtle bg-no-repeat sm:w-56"
        style={{
          backgroundImage: `url(${previewUrl})`,
          backgroundSize: `${100 / ZOOM_FRACTION}% ${100 / cropHeightRatio}%`,
          backgroundPosition: position,
        }}
      />
      <div className="flex flex-col gap-2">
        <p className="text-body-s text-ink">
          Expected code: <span className="text-mono-m font-bold" translate="no">{expectedCode}</span>
        </p>
        <p className="text-body-s text-secondary">Is it complete and legible?</p>
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Corner to zoom</legend>
          {CORNERS.map((c) => (
            <label
              key={c.key}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-label-s has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${
                corner === c.key ? "border-ink bg-ink text-on-ink" : "border-strong bg-canvas text-ink hover:bg-subtle"
              }`}
            >
              <input
                type="radio"
                name={groupName}
                value={c.key}
                checked={corner === c.key}
                onChange={() => setCorner(c.key)}
                className="sr-only"
              />
              {c.label}
            </label>
          ))}
        </fieldset>
      </div>
    </div>
  );
}
