import type { Metadata } from "next";
import { Instrument_Serif, Inter, JetBrains_Mono } from "next/font/google";
import localFont from "next/font/local";
import { siteUrl } from "@/lib/env";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  weight: "400",
  subsets: ["latin"],
});

/* Hisseki Fude: the brush brand face (Figma "Tipografía de marca"). Headlines,
 * hero and wordmark only, from 32px up; 159 glyphs: the 105 from Figma plus symbols and accents
 * composed from its own strokes (design/hisseki-fude). */
const hissekiFude = localFont({
  src: "./fonts/HissekiFude-Regular.woff2",
  variable: "--font-hisseki-fude",
  weight: "400",
  style: "normal",
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: "Hisseki — Proof of Human Process",
    template: "%s · Hisseki",
  },
  description:
    "Hisseki anchors the creative process of an artwork on Stellar: ledger-bound challenges, timestamped milestones and a seal anyone can verify without a wallet.",
  icons: { icon: "/brand/seal.svg" },
  // Social card designed in Figma (page "04 · Assets", "OG · EN"). Pages with their own card override it.
  openGraph: {
    type: "website",
    siteName: "Hisseki",
    images: [{ url: "/og/hisseki-en.jpg", width: 1200, height: 630, alt: "The stroke can be imitated. The trail can't. — Hisseki" }],
  },
  twitter: { card: "summary_large_image", images: ["/og/hisseki-en.jpg"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${hissekiFude.variable} ${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
