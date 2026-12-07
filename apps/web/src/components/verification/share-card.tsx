import type { ReactNode } from "react";
import QRCode from "qrcode";
import { Seal } from "@/components/ui/brand";
import { CopyLinkButton } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { QrButton, QrDownloads, QrSheet } from "./qr-tools";

export async function verificationQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#141413", light: "#ffffff" },
  });
}

/**
 * Seal + share. Desktop: seal, copy link and the QR on the page (Figma
 * "Sello & QR"). Mobile: Stellar Explorer and copy link as full-width buttons,
 * the QR in a bottom sheet.
 */
export async function ShareCard({
  url,
  slug,
  title,
  sealed,
  explorerUrl,
  children,
}: {
  url: string;
  slug: string;
  title: string;
  sealed: boolean;
  explorerUrl: string;
  /** Extra actions (the report trigger slot). */
  children?: ReactNode;
}) {
  const svg = await verificationQrSvg(url);
  const src = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  const heading = sealed
    ? "Hisseki seal · verifiable without an account or wallet"
    : "Process record · verifiable without an account or wallet";

  return (
    <section id="share" aria-labelledby="share-heading" className="flex scroll-mt-6 flex-col gap-3">
      <div className="hidden items-center gap-4 rounded-md border border-hairline bg-canvas p-4 lg:flex">
        {sealed && <Seal size={64} />}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <h2 id="share-heading" className="text-heading-s text-ink">
            {heading}
          </h2>
          <CopyLinkButton value={url}>Copy verification link</CopyLinkButton>
          <QrDownloads url={url} svg={svg} slug={slug} />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- generated inline SVG */}
        <img src={src} width={96} height={96} alt={`QR code linking to ${url}`} className="shrink-0" />
      </div>

      <div className="flex flex-col gap-2 lg:hidden">
        <h2 className="sr-only">Share</h2>
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-ink px-6 py-3 text-heading-s text-on-ink hover:bg-ink/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <Icon name="external-link" size={20} />
          View on Stellar Explorer
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        <CopyLinkButton value={url}>Copy verification link</CopyLinkButton>
        <QrButton variant="inline" />
      </div>

      {children}

      <QrSheet url={url} svg={svg} slug={slug} title={title} />
    </section>
  );
}
