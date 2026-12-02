import "server-only";

export function rpID(): string {
  return process.env.WEBAUTHN_RP_ID || "localhost";
}

export function rpName(): string {
  return process.env.WEBAUTHN_RP_NAME || "Hisseki";
}

export function expectedOrigin(): string {
  return process.env.WEBAUTHN_ORIGIN || "http://localhost:3000";
}

/** ES256 / secp256r1, la curva de los Passkey Smart Accounts (D2). */
export const PASSKEY_COSE_ALGORITHMS = [-7, -257] as const;

export function userIdBytes(artistId: string): Uint8Array {
  return new TextEncoder().encode(artistId);
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function base64UrlToBytes(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, "base64url"));
}

export function normalizeHandle(raw: string): string | null {
  const handle = raw.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_]{2,24}$/.test(handle)) return null;
  return handle;
}
