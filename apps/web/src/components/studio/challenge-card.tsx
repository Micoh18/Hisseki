"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useNowSeconds } from "@/lib/client/clock";
import { downloadBlob, renderStampPng, stampFileName } from "@/lib/client/stamp";
import { CanvasStamp } from "./canvas-stamp";
import { LocalTime } from "./local-time";

/** Below this many seconds left the countdown asks the artist to hurry. */
const WARN_SECONDS = 5 * 60;

function formatCountdown(seconds: number) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps the screen on while a challenge is live, so a phone propped next to
 * the tablet keeps showing the code. Silently does nothing where unsupported.
 */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) void lock.release();
        else sentinel = lock;
      } catch {
        // Denied (battery saver, hidden tab). The countdown still works.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && (!sentinel || sentinel.released)) void acquire();
    };
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
    };
  }, [active]);
}

export interface ChallengeCardProps {
  /** `HK-XXXX` from the included transaction. */
  code: string;
  /** Ledger that issued the challenge. */
  ledger: number;
  /** Unix seconds. */
  issuedAt: number;
  /** Unix seconds. */
  expiresAt: number;
  /** Stellar Expert link for the issuing ledger, when known. */
  ledgerUrl?: string | null;
  /** Shown when expired. Asking for another code is the caller's job. */
  onRequestNew?: () => void;
  requestingNew?: boolean;
  className?: string;
}

/**
 * Live challenge (screen 06 "Challenge card", wireframe 3). The code is what
 * the artist writes or places on the canvas; the countdown is the on-chain TTL.
 */
export function ChallengeCard({
  code,
  ledger,
  issuedAt,
  expiresAt,
  ledgerUrl,
  onRequestNew,
  requestingNew = false,
  className = "",
}: ChallengeCardProps) {
  const now = useNowSeconds();
  const remaining = now === null ? null : expiresAt - now;
  const expired = remaining !== null && remaining <= 0;
  const warning = remaining !== null && !expired && remaining <= WARN_SECONDS;
  const validMinutes = Math.round((expiresAt - issuedAt) / 60);

  const [copied, setCopied] = useState(false);
  const [stampState, setStampState] = useState<"idle" | "working" | "error">("idle");

  useWakeLock(remaining !== null && !expired);

  async function onCopy() {
    if (await copyText(code)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  }

  async function onDownload() {
    setStampState("working");
    try {
      downloadBlob(await renderStampPng(code, ledger), stampFileName(code));
      setStampState("idle");
    } catch {
      setStampState("error");
    }
  }

  // Screen readers hear the state changes, not every tick.
  const announcement = expired
    ? `Challenge ${code} expired.`
    : warning
      ? `Challenge ${code}: less than 5 minutes left.`
      : "";

  return (
    <section
      aria-label={`Challenge ${code}`}
      className={`flex flex-col gap-5 rounded-md border bg-canvas p-4 md:flex-row md:items-center md:gap-6 md:px-6 md:py-5 ${
        expired ? "border-strong" : "border-vermilion"
      } ${className}`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-4 md:gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-overline text-secondary">Your challenge</span>
          <Countdown remaining={remaining} expired={expired} warning={warning} validMinutes={validMinutes} />
        </div>

        <div className="flex flex-col items-center gap-1 rounded-md bg-subtle px-4 py-5 md:items-start md:rounded-none md:bg-transparent md:p-0">
          <p
            className={`font-mono text-[56px] leading-[64px] font-bold tracking-[0.02em] md:text-mono-l md:tracking-[0.02em] ${
              expired ? "text-secondary line-through decoration-2" : "text-ink"
            }`}
            translate="no"
          >
            {code}
          </p>
          <p className="flex flex-wrap items-center justify-center gap-x-1 text-mono-s text-secondary md:justify-start">
            {ledgerUrl ? (
              <a
                href={ledgerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xs underline-offset-2 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-ink"
              >
                Ledger #{ledger}
                <Icon name="external-link" size={12} label="opens Stellar Expert" />
              </a>
            ) : (
              <span>Ledger #{ledger}</span>
            )}
            <span aria-hidden>·</span>
            <span>
              Issued <LocalTime unixSeconds={issuedAt} format="date-time" />
            </span>
          </p>
        </div>

        {expired ? (
          <div className="flex flex-col gap-3 rounded-sm bg-review-tint p-3">
            <p className="text-body-s text-ink">
              This code expired. Ask for another one: it is free and takes a few seconds.
            </p>
            {onRequestNew && (
              <Button kind="ink" icon="plus" onClick={onRequestNew} disabled={requestingNew} className="w-full sm:w-fit">
                {requestingNew ? "Asking for a new code…" : "Get a new code"}
              </Button>
            )}
          </div>
        ) : (
          <>
            <p className="text-body-s text-ink md:hidden">
              Write it in a corner of your canvas, on a new layer called “Hisseki”. Make sure it is complete and legible.
            </p>
            <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap">
              <Button kind="outline" icon={copied ? "check" : "copy"} onClick={onCopy}>
                <span aria-live="polite">{copied ? "Copied" : "Copy code"}</span>
              </Button>
              <Button kind="outline" icon="download" onClick={onDownload} disabled={stampState === "working"}>
                {stampState === "working" ? "Preparing…" : "Download stamp PNG"}
              </Button>
            </div>
            {stampState === "error" && (
              <p className="text-body-s text-ink" role="alert">
                The stamp could not be created on this device. Write the code by hand instead.
              </p>
            )}
            <p className="flex items-start gap-2 text-body-s text-secondary">
              <Icon name="layers" size={16} className="mt-0.5" />
              Place it on a dedicated layer or in a corner of your canvas.
            </p>
          </>
        )}
      </div>

      {!expired && (
        <figure className="flex flex-col items-center gap-2 overflow-hidden rounded-sm bg-subtle px-3 pt-5 pb-3.5 md:w-[340px] md:shrink-0">
          <div className="max-w-full overflow-x-auto">
            <CanvasStamp code={code} ledger={ledger} />
          </div>
          <figcaption className="text-mono-s text-secondary">Preview · transparent PNG</figcaption>
        </figure>
      )}

      <p className="sr-only" aria-live="assertive">
        {announcement}
      </p>
    </section>
  );
}

function Countdown({
  remaining,
  expired,
  warning,
  validMinutes,
}: {
  remaining: number | null;
  expired: boolean;
  warning: boolean;
  validMinutes: number;
}) {
  if (expired) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-strong bg-canvas px-2.5 py-0.5 text-label-s text-ink">
        <Icon name="clock" size={12} />
        Expired
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-label-s ${
        warning ? "bg-review-tint text-review" : "bg-subtle text-ink"
      }`}
    >
      <Icon name="clock" size={12} />
      <span className="font-mono tabular-nums" role="timer" aria-label="Time left">
        {remaining === null ? "--:--" : formatCountdown(remaining)}
      </span>
      <span className="text-secondary">· valid {validMinutes} min</span>
    </span>
  );
}
