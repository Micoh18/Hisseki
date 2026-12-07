"use client";

import { useRef } from "react";
import { CopyLinkButton } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";

const SHEET_ID = "qr-sheet";
/** Tailwind `lg` breakpoint: the QR is visible on the page from here up. */
const DESKTOP = "(min-width: 64rem)";

function triggerDownload(href: string, filename: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function fileBase(slug: string) {
  const safe = slug.replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "") || "work";
  return `hisseki-${safe}-qr`;
}

/** "SVG" and "PNG" download buttons for the verification QR. */
export function QrDownloads({ url, svg, slug }: { url: string; svg: string; slug: string }) {
  const downloadSvg = () => {
    const href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    triggerDownload(href, `${fileBase(slug)}.svg`);
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const downloadPng = async () => {
    const QRCode = (await import("qrcode")).default;
    const dataUrl = await QRCode.toDataURL(url, {
      width: 1024,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#141413", light: "#ffffff" },
    });
    triggerDownload(dataUrl, `${fileBase(slug)}.png`);
  };

  const style =
    "inline-flex items-center gap-1 rounded-xs px-2 py-1 text-label-s text-secondary hover:bg-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-ink";
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Download QR code">
      <button type="button" onClick={downloadPng} className={style} aria-label="Download QR code as PNG">
        <Icon name="download" size={14} />
        PNG
      </button>
      <button type="button" onClick={downloadSvg} className={style} aria-label="Download QR code as SVG">
        <Icon name="download" size={14} />
        SVG
      </button>
    </div>
  );
}

/**
 * Opens the QR sheet on mobile. On desktop the QR is already on the page, so
 * the same control scrolls to the share card instead.
 */
export function QrButton({ variant }: { variant: "header" | "inline" }) {
  const open = () => {
    if (variant === "header" && window.matchMedia(DESKTOP).matches) {
      document.getElementById("share")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    (document.getElementById(SHEET_ID) as HTMLDialogElement | null)?.showModal();
  };

  if (variant === "header") {
    return (
      <button
        type="button"
        onClick={open}
        className="inline-flex size-9 items-center justify-center gap-2 rounded-sm border border-strong bg-canvas text-label-m text-ink hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink lg:size-auto lg:px-4 lg:py-2"
        aria-label="QR / Share"
        aria-haspopup="dialog"
      >
        <Icon name="qr-code" size={18} />
        <span className="hidden lg:inline" aria-hidden>
          QR / Share
        </span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={open}
      aria-haspopup="dialog"
      className="inline-flex w-full items-center justify-center gap-2 rounded-sm border border-strong bg-canvas px-4 py-2 text-label-m text-ink hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <Icon name="qr-code" size={18} />
      Show QR code
    </button>
  );
}

/** Bottom sheet with a large QR, the link and downloads. Mobile entry point for sharing in person. */
export function QrSheet({ url, svg, slug, title }: { url: string; svg: string; slug: string; title: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const src = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

  return (
    <dialog
      ref={ref}
      id={SHEET_ID}
      aria-labelledby="qr-sheet-title"
      onClick={(event) => {
        // A click on the backdrop lands on the dialog element itself.
        if (event.target === ref.current) ref.current.close();
      }}
      className="m-0 mt-auto w-full max-w-none rounded-t-lg border border-hairline bg-canvas p-0 text-ink backdrop:bg-ink/40 sm:m-auto sm:max-w-sm sm:rounded-lg"
    >
      <div className="flex flex-col items-center gap-4 px-6 pt-5 pb-8">
        <span className="h-1 w-10 rounded-full bg-hairline sm:hidden" aria-hidden />
        <div className="flex w-full items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="qr-sheet-title" className="text-heading-s text-ink">
              Scan to verify
            </h2>
            <p className="truncate text-body-s text-secondary">{title}</p>
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
            aria-label="Close"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- generated inline SVG */}
        <img src={src} width={232} height={232} alt={`QR code linking to ${url}`} className="rounded-xs bg-white p-3" />
        <p className="w-full text-center text-mono-s break-all text-secondary">{url}</p>
        <div className="flex w-full flex-col items-stretch gap-2">
          <CopyLinkButton value={url}>Copy verification link</CopyLinkButton>
        </div>
        <QrDownloads url={url} svg={svg} slug={slug} />
      </div>
    </dialog>
  );
}
