import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const display = localFont({
  src: "../fonts/instrument-serif/InstrumentSerif-Regular.woff2",
  weight: "400",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Times New Roman",
  variable: "--font-instrument",
});

const sans = localFont({
  src: "../fonts/inter/Inter-Variable.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-inter",
});

const mono = localFont({
  src: "../fonts/jetbrains-mono/JetBrainsMono-Variable.woff2",
  weight: "100 800",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "Hisseki · Proof of Human Process",
  description:
    "Hisseki registra el proceso de una obra en el tiempo y lo deja verificable en Stellar. Sin wallets para el artista. Sin cuenta para quien verifica.",
  icons: { icon: "/assets/hisseki-logo-mark.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
