import { HissekiProtocolError } from "@hisseki/sdk";

export type WalletErrorCode = "cancelled" | "unsupported" | "relayer" | "network";

/** Wallet-layer failure. Protocol failures stay `HissekiProtocolError`. */
export class WalletError extends Error {
  readonly code: WalletErrorCode;

  constructor(code: WalletErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "WalletError";
    this.code = code;
  }
}

/** DOMException names and @simplewebauthn codes that mean "the person dismissed the prompt". */
const CANCEL_NAMES = new Set(["NotAllowedError", "AbortError"]);
const CANCEL_CODES = new Set(["ERROR_CEREMONY_ABORTED"]);

function causes(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 6; depth += 1) {
    chain.push(current);
    current = (current as { cause?: unknown }).cause;
  }
  return chain;
}

export function isCancellation(error: unknown): boolean {
  return causes(error).some((item) => {
    const { name, code } = item as { name?: unknown; code?: unknown };
    return (typeof name === "string" && CANCEL_NAMES.has(name)) || (typeof code === "string" && CANCEL_CODES.has(code));
  });
}

function isNetworkFailure(error: unknown): boolean {
  return causes(error).some((item) => item instanceof TypeError && /fetch|network|load failed/i.test(item.message));
}

/**
 * Normalize anything thrown by the passkey kit, the browser or fetch into the
 * Contract A error surface. Protocol errors and wallet errors pass through.
 */
export function toWalletError(error: unknown, fallback: WalletErrorCode = "relayer"): Error {
  if (error instanceof WalletError || error instanceof HissekiProtocolError) return error;
  if (isCancellation(error)) {
    return new WalletError("cancelled", "The passkey prompt was cancelled.", { cause: error });
  }
  if (isNetworkFailure(error)) {
    return new WalletError("network", "The network is unreachable. Check the connection and try again.", {
      cause: error,
    });
  }
  const message = error instanceof Error ? error.message : String(error);
  return new WalletError(fallback, message, { cause: error });
}

export function assertPasskeySupport(): void {
  if (typeof window === "undefined" || typeof window.PublicKeyCredential !== "function" || !window.isSecureContext) {
    throw new WalletError(
      "unsupported",
      "This browser cannot use passkeys here. Use a current browser over HTTPS (or localhost).",
    );
  }
}
