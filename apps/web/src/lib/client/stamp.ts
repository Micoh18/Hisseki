/**
 * Canvas Challenge Stamp (Figma 7:51, size Default). One metrics table drives
 * both the DOM component and the PNG renderer so the download matches what
 * the artist sees on screen. Values are CSS pixels.
 */
export const STAMP = {
  padLeft: 12,
  padRight: 16,
  padY: 12,
  border: 1,
  radius: 10,
  seal: 48,
  gap: 12,
  dividerHeight: 48,
  textGap: 2,
  code: { size: 22, weight: 700, tracking: 0.44, lineHeight: 28 },
  ledger: { size: 11, weight: 500, tracking: 0.44, lineHeight: 15 },
  foot: { size: 7.5, weight: 500, tracking: 1.05, lineHeight: 10, gap: 16 },
} as const;

export const STAMP_FOOT_CLAIM = "PROOF OF HUMAN PROCESS";
export const STAMP_FOOT_SITE = "HISSEKI.APP";

export function stampLedgerLabel(ledger: number): string {
  return `LEDGER #${ledger}`;
}

export function stampFileName(code: string): string {
  return `hisseki-stamp-${code}.png`;
}

type Line = { size: number; weight: number; tracking: number; lineHeight: number };

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Draws letter-spaced text the way CSS does (spacing after every glyph). The
 * font is monospaced, so per-glyph drawing loses no kerning.
 */
function spacedWidth(ctx: CanvasRenderingContext2D, text: string, tracking: number) {
  let width = 0;
  for (const ch of text) width += ctx.measureText(ch).width + tracking;
  return width;
}

function drawSpaced(ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, tracking: number) {
  let cursor = x;
  for (const ch of text) {
    ctx.fillText(ch, cursor, baseline);
    cursor += ctx.measureText(ch).width + tracking;
  }
}

/** Baseline inside a CSS line box: half-leading above the font's content area. */
function baselineIn(ctx: CanvasRenderingContext2D, top: number, lineHeight: number) {
  const m = ctx.measureText("HK");
  const ascent = m.fontBoundingBoxAscent;
  const descent = m.fontBoundingBoxDescent;
  return top + (lineHeight - (ascent + descent)) / 2 + ascent;
}

/**
 * Transparent PNG of the stamp (white card, transparent outside its rounded
 * corners) for a dedicated layer of the artist's canvas. `scale` multiplies
 * the CSS size; 4 gives ~1200 px wide, sharp when zoomed.
 */
export async function renderStampPng(code: string, ledger: number, scale = 4): Promise<Blob> {
  const fontFamily = cssVar("--font-mono") || cssVar("--font-jetbrains-mono") || "monospace";
  const color = {
    canvas: cssVar("--color-canvas"),
    strong: cssVar("--color-strong"),
    hairline: cssVar("--color-hairline"),
    ink: cssVar("--color-ink"),
    secondary: cssVar("--color-secondary"),
    vermilion: cssVar("--color-vermilion"),
    muted: cssVar("--color-muted"),
  };
  const font = (line: Line) => `${line.weight} ${line.size}px ${fontFamily}`;

  await Promise.all([
    document.fonts.load(font(STAMP.code), code),
    document.fonts.load(font(STAMP.ledger), "LEDGER #0123456789"),
  ]);
  const seal = await loadImage("/brand/seal.svg");

  const ledgerText = stampLedgerLabel(ledger);
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("Canvas is not available");
  measure.font = font(STAMP.code);
  const codeWidth = spacedWidth(measure, code, STAMP.code.tracking);
  measure.font = font(STAMP.ledger);
  const ledgerWidth = spacedWidth(measure, ledgerText, STAMP.ledger.tracking);
  measure.font = font(STAMP.foot);
  const claimWidth = spacedWidth(measure, STAMP_FOOT_CLAIM, STAMP.foot.tracking);
  const footWidth = claimWidth + STAMP.foot.gap + spacedWidth(measure, STAMP_FOOT_SITE, STAMP.foot.tracking);

  const textWidth = Math.ceil(Math.max(codeWidth, ledgerWidth, footWidth));
  const textHeight =
    STAMP.code.lineHeight + STAMP.textGap + STAMP.ledger.lineHeight + STAMP.textGap + STAMP.foot.lineHeight;
  const innerHeight = Math.max(STAMP.seal, STAMP.dividerHeight, textHeight);
  const width = STAMP.border * 2 + STAMP.padLeft + STAMP.seal + STAMP.gap + 1 + STAMP.gap + textWidth + STAMP.padRight;
  const height = STAMP.border * 2 + STAMP.padY * 2 + innerHeight;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.scale(scale, scale);

  // Card: border colour fills the rounded rect, canvas colour fills it inset by the border.
  roundedRect(ctx, 0, 0, width, height, STAMP.radius);
  ctx.fillStyle = color.strong;
  ctx.fill();
  roundedRect(ctx, STAMP.border, STAMP.border, width - STAMP.border * 2, height - STAMP.border * 2, STAMP.radius - STAMP.border);
  ctx.fillStyle = color.canvas;
  ctx.fill();

  const top = STAMP.border + STAMP.padY;
  const midY = top + innerHeight / 2;
  let x = STAMP.border + STAMP.padLeft;

  ctx.drawImage(seal, x, midY - STAMP.seal / 2, STAMP.seal, STAMP.seal);
  x += STAMP.seal + STAMP.gap;

  ctx.fillStyle = color.hairline;
  ctx.fillRect(x, midY - STAMP.dividerHeight / 2, 1, STAMP.dividerHeight);
  x += 1 + STAMP.gap;

  ctx.textBaseline = "alphabetic";
  let y = midY - textHeight / 2;

  ctx.font = font(STAMP.code);
  ctx.fillStyle = color.ink;
  drawSpaced(ctx, code, x, baselineIn(ctx, y, STAMP.code.lineHeight), STAMP.code.tracking);
  y += STAMP.code.lineHeight + STAMP.textGap;

  ctx.font = font(STAMP.ledger);
  ctx.fillStyle = color.secondary;
  drawSpaced(ctx, ledgerText, x, baselineIn(ctx, y, STAMP.ledger.lineHeight), STAMP.ledger.tracking);
  y += STAMP.ledger.lineHeight + STAMP.textGap;

  ctx.font = font(STAMP.foot);
  const footBaseline = baselineIn(ctx, y, STAMP.foot.lineHeight);
  ctx.fillStyle = color.vermilion;
  drawSpaced(ctx, STAMP_FOOT_CLAIM, x, footBaseline, STAMP.foot.tracking);
  ctx.fillStyle = color.muted;
  drawSpaced(ctx, STAMP_FOOT_SITE, x + claimWidth + STAMP.foot.gap, footBaseline, STAMP.foot.tracking);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not export the stamp"))), "image/png"),
  );
}

/** Saves a blob through a temporary link. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
