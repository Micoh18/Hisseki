"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "./icon";

async function writeClipboard(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

/** Mono pill that shows a shortened value and copies the full one. */
export function CopyPill({
  value,
  display,
  label,
  tone = "subtle",
}: {
  value: string;
  display: ReactNode;
  /** What is being copied, for screen readers: "final export hash". */
  label: string;
  tone?: "subtle" | "canvas";
}) {
  const [copied, setCopied] = useState(false);
  const surface = tone === "subtle" ? "bg-subtle" : "border border-hairline bg-canvas";
  return (
    <button
      type="button"
      onClick={async () => {
        if (await writeClipboard(value)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }
      }}
      className={`inline-flex max-w-full items-center gap-2 rounded-xs px-2 py-0.5 text-mono-s text-ink hover:bg-hairline ${surface}`}
      aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
      title={value}
    >
      <span className="truncate">{display}</span>
      <Icon name={copied ? "check" : "copy"} size={14} className={copied ? "text-verified" : "text-secondary"} />
    </button>
  );
}

/** Outline button that copies a link. */
export function CopyLinkButton({ value, children }: { value: string; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await writeClipboard(value)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }
      }}
      className="inline-flex items-center justify-center gap-2 rounded-sm border border-strong bg-canvas px-4 py-2 text-label-m text-ink transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <Icon name={copied ? "check" : "copy"} size={18} className={copied ? "text-verified" : undefined} />
      <span aria-live="polite">{copied ? "Link copied" : children}</span>
    </button>
  );
}
