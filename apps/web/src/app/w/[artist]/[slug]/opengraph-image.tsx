import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { ImageResponse } from "next/og";
import { siteUrl } from "@/lib/env";
import { formatBacking, formatMedium, shortAddress } from "@/lib/format";
import { networkLabel } from "@/lib/hisseki";
import { loadVerification, readParams } from "./load";

export const alt = "Hisseki verification: artwork, seal and the process record anchored on Stellar";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Satori can only embed PNG and JPEG. Anything else (WebP, TIFF) is left out rather than faked. */
const EMBEDDABLE = new Set(["image/png", "image/jpeg"]);
const MAX_EMBED_BYTES = 6 * 1024 * 1024;

async function artworkDataUrl(url: string, mimeType: string): Promise<string | null> {
  "use cache";
  cacheLife("hours");
  if (!EMBEDDABLE.has(mimeType)) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength > MAX_EMBED_BYTES) return null;
    return `data:${mimeType};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

async function sealDataUrl(): Promise<string> {
  const svg = await readFile(join(process.cwd(), "public/brand/seal.svg"));
  return `data:image/svg+xml;base64,${svg.toString("base64")}`;
}

const INK = "#141413";
const SECONDARY = "#5e5d58";
const MUTED = "#8a8880";
const ARCHIVE = "#f8f7f4";
const HAIRLINE = "#e6e4de";
const VERMILION = "#c83e2b";
const VERIFIED = "#1f6e58";

export default async function Image({ params }: { params: Promise<{ artist: string; slug: string }> }) {
  const { artist, slug } = await readParams(params);
  const view = await loadVerification(artist, slug);

  const sealed = view.status === "sealed" && view.moderation !== "revoked";
  const withdrawn = view.status === "sealed" && view.moderation === "revoked";
  const hero = view.heroImage;
  const [artwork, seal] = await Promise.all([hero ? artworkDataUrl(hero.url, hero.mimeType) : null, sealDataUrl()]);

  const title = view.title ?? "Untitled";
  const artistName = view.artistAlias ?? shortAddress(view.artist);
  const backing = formatBacking(view.milestoneCount, view.spanSeconds);
  const stateLabel = sealed ? "Sealed by Hisseki" : withdrawn ? "Seal withdrawn" : "In process";
  const host = new URL(siteUrl()).host;

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: ARCHIVE, padding: 56, gap: 56 }}>
        {artwork && (
          <div
            style={{
              display: "flex",
              width: 518,
              height: 518,
              flexShrink: 0,
              background: "#ffffff",
              border: `1px solid ${HAIRLINE}`,
              borderRadius: 10,
              padding: 16,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- rendered by Satori, not the browser */}
            <img src={artwork} alt="" width={484} height={484} style={{ objectFit: "contain", width: 484, height: 484 }} />
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- rendered by Satori, not the browser */}
            <img src={seal} alt="" width={44} height={44} />
            <span style={{ fontSize: 30, color: INK }}>Hisseki</span>
            <span style={{ fontSize: 16, color: MUTED, letterSpacing: 2, textTransform: "uppercase", marginLeft: 8 }}>
              Proof of human process
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <span
              style={{
                fontSize: artwork ? 56 : 72,
                lineHeight: 1.08,
                color: INK,
                letterSpacing: -1,
                display: "block",
                lineClamp: 3,
              }}
            >
              {title}
            </span>
            <span style={{ fontSize: 26, color: SECONDARY }}>
              {artistName} · {formatMedium(view.medium)}
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                background: "#ffffff",
                border: `1px solid ${sealed ? VERMILION : HAIRLINE}`,
                borderRadius: 12,
                padding: "16px 20px",
              }}
            >
              {sealed && (
                // eslint-disable-next-line @next/next/no-img-element -- rendered by Satori, not the browser
                <img src={seal} alt="" width={64} height={64} />
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 22, color: sealed ? VERMILION : SECONDARY, fontWeight: 600 }}>{stateLabel}</span>
                <span style={{ fontSize: 34, color: INK }}>{backing}</span>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20 }}>
              <span style={{ color: VERIFIED }}>{`${view.status === "sealed" ? "Verified" : "Recorded"} on ${networkLabel(view.network)}`}</span>
              <span style={{ color: MUTED }}>{host}</span>
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
