import "server-only";
import { createHash } from "node:crypto";

export function sha256Hex(data: Uint8Array | string): string {
  return sha256HexSync(data);
}

export function sha256HexSync(data: Uint8Array | string): string {
  const hash = createHash("sha256");
  if (typeof data === "string") hash.update(data, "utf8");
  else hash.update(data);
  return hash.digest("hex");
}

export const SHA256_RE = /^[a-f0-9]{64}$/;

export function isSha256Hex(value: string): boolean {
  return SHA256_RE.test(value);
}
