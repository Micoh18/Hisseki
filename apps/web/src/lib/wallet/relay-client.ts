import {
  HISSEKI_ERROR_CODES,
  HissekiProtocolError,
  type HissekiErrorCode,
  type PreparedSorobanCall,
  type RelayerAdapter,
  type RelayerSubmitResult,
} from "@hisseki/sdk";
import { RELAY_PATH } from "./config";
import { WalletError } from "./errors";
import type { RelayFailure, RelayRequest, RelaySuccess } from "./relay-protocol";

function isHissekiCode(code: string): code is HissekiErrorCode {
  return (HISSEKI_ERROR_CODES as readonly string[]).includes(code);
}

/** POST a prepared call to the same-origin relay route. The browser never holds the relayer key. */
export async function relay(request: RelayRequest): Promise<RelaySuccess> {
  let response: Response;
  try {
    response = await fetch(RELAY_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch (error) {
    throw new WalletError("network", "Could not reach the relay. Check the connection and try again.", {
      cause: error,
    });
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw new WalletError("relayer", `The relay answered with HTTP ${response.status} and no JSON body.`, {
      cause: error,
    });
  }
  if (!response.ok) {
    const failure = (body as Partial<RelayFailure>).error;
    const code = failure?.code ?? "relayer_failed";
    const message = failure?.message ?? `The relay answered with HTTP ${response.status}.`;
    if (isHissekiCode(code)) throw new HissekiProtocolError(code, message);
    const retryAfter = Number(response.headers.get("retry-after"));
    throw new WalletError("relayer", message, {
      retryAfterSeconds: response.status === 429 && retryAfter > 0 ? retryAfter : undefined,
    });
  }
  const success = body as Partial<RelaySuccess>;
  if (typeof success.hash !== "string" || !/^[0-9a-f]{64}$/i.test(success.hash)) {
    throw new WalletError("relayer", "The relay did not return a transaction hash.");
  }
  return { hash: success.hash, status: success.status === "success" ? "success" : "pending" };
}

/** `RelayerAdapter` for `HissekiClient` in the browser: submits `{ func, auth }` through `/api/relay`. */
export class BrowserRelayAdapter implements RelayerAdapter {
  async submitSorobanCall(prepared: PreparedSorobanCall): Promise<RelayerSubmitResult> {
    if (!prepared.funcXdr) {
      throw new WalletError("relayer", "The prepared call has no host function to relay.");
    }
    const result = await relay({ func: prepared.funcXdr, auth: prepared.authXdr ?? [] });
    return { hash: result.hash, status: result.status, raw: result };
  }
}
