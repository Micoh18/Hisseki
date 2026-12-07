import type { CSSProperties } from "react";

export type IconName =
  | "arrow-right"
  | "check"
  | "clock"
  | "code"
  | "copy"
  | "download"
  | "external-link"
  | "image"
  | "key"
  | "layers"
  | "link"
  | "play"
  | "plus"
  | "qr-code"
  | "shield-check"
  | "upload"
  | "menu"
  | "repeat"
  | "arrow-down";

/**
 * Design System icons (Figma "🧩 Componentes / Icons"). The SVG is used as a
 * mask so it takes the current text color, which keeps one asset per glyph.
 */
export function Icon({
  name,
  size = 16,
  className = "",
  label,
}: {
  name: IconName;
  size?: number;
  className?: string;
  /** Accessible name. Omit for decorative icons. */
  label?: string;
}) {
  const style: CSSProperties = {
    width: size,
    height: size,
    maskImage: `url(/icons/${name}.svg)`,
    WebkitMaskImage: `url(/icons/${name}.svg)`,
    maskSize: "100% 100%",
    WebkitMaskSize: "100% 100%",
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
  };
  return (
    <span
      className={`inline-block shrink-0 bg-current ${className}`}
      style={style}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
