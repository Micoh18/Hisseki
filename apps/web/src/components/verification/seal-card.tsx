import QRCode from "qrcode";
import { Seal } from "@/components/ui/brand";
import { CopyLinkButton } from "@/components/ui/copy-button";

export async function SealCard({ url, sealed }: { url: string; sealed: boolean }) {
  const qr = await QRCode.toString(url, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#141413", light: "#ffffff" },
  });
  const qrSrc = `data:image/svg+xml;utf8,${encodeURIComponent(qr)}`;

  return (
    <section id="share" className="flex items-center gap-4 rounded-md border border-hairline bg-canvas p-4" aria-label="Share">
      {sealed && <Seal size={64} className="hidden sm:block" />}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-heading-s text-ink">
          {sealed ? "Hisseki seal · verifiable without an account or wallet" : "Process record · verifiable without an account or wallet"}
        </p>
        <CopyLinkButton value={url}>Copy verification link</CopyLinkButton>
      </div>
      <a href={qrSrc} download="hisseki-verification-qr.svg" aria-label="Download QR code" className="shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element -- generated inline SVG */}
        <img src={qrSrc} width={96} height={96} alt={`QR code linking to ${url}`} />
      </a>
    </section>
  );
}
