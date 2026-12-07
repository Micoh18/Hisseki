"use client";

/**
 * File type from the first bytes, with the same rules the server applies in
 * `lib/server/evidence.ts`. The server refuses a file whose bytes do not match
 * the declared type, and a hash anchored on Stellar cannot be changed, so this
 * runs before any chain write and decides the type we declare.
 */
export async function sniffEvidenceType(blob: Blob): Promise<string | null> {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const at = (offset: number, bytes: number[]) => bytes.every((b, i) => head[offset + i] === b);
  const ascii = (offset: number, text: string) => at(offset, [...text].map((c) => c.charCodeAt(0)));
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (at(0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  if (at(0, [0x49, 0x49, 0x2a, 0x00]) || at(0, [0x4d, 0x4d, 0x00, 0x2a])) return "image/tiff";
  if (ascii(4, "ftyp")) return ascii(8, "qt  ") ? "video/quicktime" : "video/mp4";
  return null;
}

/** True when the file's real type is one the server publishes for this kind of evidence. */
export async function isPublishable(blob: Blob, kind: "image" | "video"): Promise<boolean> {
  const type = await sniffEvidenceType(blob).catch(() => null);
  return !!type && type.startsWith(`${kind}/`);
}

export const UNPUBLISHABLE_IMAGE =
  "This file cannot be published: its content is not a PNG, JPEG, WebP or TIFF image. Export it again in one of those formats and choose the new file.";
export const UNPUBLISHABLE_VIDEO =
  "This video cannot be published: its content is not a standard MP4 or MOV. Export it again as MP4 and choose the new file.";
