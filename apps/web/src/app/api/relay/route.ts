import "server-only";
import { HissekiProtocolError, OpenZeppelinRelayerAdapter, networkDefaults } from "@hisseki/sdk";
import { rpc } from "@hisseki/sdk/stellar";
import { chainEnv } from "@/lib/env";
import { CANONICAL_WALLET_WASM_HASH } from "@/lib/wallet/config";
import { RateLimiter, clientIp, envLimit, waitPhrase } from "@/lib/wallet/rate-limit";
import { checkRelayAuth } from "@/lib/wallet/relay-auth";
import { canonicalDeployer, evaluateRelayRequest, type RelayPolicy } from "@/lib/wallet/relay-policy";
import type { RelayFailure, RelaySuccess } from "@/lib/wallet/relay-protocol";
import { refreshPublicWork } from "@/lib/work-tag";

/**
 * POST /api/relay — submits an artist-signed Hisseki call (or a passkey-wallet
 * deployment) through OpenZeppelin Channels, which pays the fee. The Channels
 * key never leaves the server. See src/lib/wallet/README.md.
 *
 * Before Channels is asked, the call is simulated here in enforcing mode with
 * the entries as sent: a call the named account did not sign is refused (403)
 * and costs no relayer request. See src/lib/wallet/relay-auth.ts.
 */

const MAX_BODY_BYTES = 64 * 1024;

// Per IP and per server instance, configurable (see .env.example). A venue
// shares one IP, so the defaults allow a room of artists, not one person.
// Contract calls: a full work is ~2 + 2 per milestone, plus code requests.
const invokeLimiter = new RateLimiter(envLimit("RELAY_CALLS_PER_10_MIN", 300), 10 * 60 * 1000);
// Account creation costs ~0.5 XLM in fees each; still bounded.
const deployLimiter = new RateLimiter(envLimit("RELAY_ACCOUNTS_PER_HOUR", 30), 60 * 60 * 1000);

/** Channels confirms inclusion before answering, which can take a few ledgers. */
export const maxDuration = 60;

/**
 * Channels usually answers in 5 to 15 s, but its answer sometimes never comes
 * even though the transaction was included. Stop waiting well before the
 * platform kills the function, and tell the caller the outcome is unknown: the
 * studio then looks the write up on-chain instead of treating it as a failure.
 * The authorization check runs inside the same budget: Channels gets what is
 * left of it, never less than RELAYER_MIN_TIMEOUT_MS.
 */
const RELAYER_TIMEOUT_MS = 30_000;
const RELAYER_MIN_TIMEOUT_MS = 10_000;

let simulationServer: { url: string; server: rpc.Server } | undefined;

function simulationRpc(url: string): rpc.Server {
  if (simulationServer?.url !== url) {
    simulationServer = { url, server: new rpc.Server(url, { allowHttp: url.startsWith("http://") }) };
  }
  return simulationServer.server;
}

function fail(status: number, code: string, message: string, headers?: HeadersInit): Response {
  const body: RelayFailure = { error: { code, message } };
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/** How long the authorization check took, for measuring what it adds to a relayed call. */
function timing(authMs: number): HeadersInit {
  return { "Server-Timing": `auth;dur=${authMs}` };
}

function policy(): RelayPolicy {
  return {
    contractId: chainEnv().contractId,
    walletWasmHash: (process.env.NEXT_PUBLIC_PASSKEY_WALLET_WASM_HASH || CANONICAL_WALLET_WASM_HASH).toLowerCase(),
    deployer: canonicalDeployer(),
  };
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.CHANNELS_API_KEY;
  if (!apiKey) {
    return fail(503, "relayer_unconfigured", "The relayer is not configured on this server.");
  }

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) return fail(413, "invalid_request", "The request body is too large.");
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return fail(400, "invalid_request", "Could not read the request body.");
  }
  if (raw.length > MAX_BODY_BYTES) return fail(413, "invalid_request", "The request body is too large.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, "invalid_request", "The request body must be JSON.");
  }

  const decision = evaluateRelayRequest(body, policy());
  if (!decision.ok) return fail(decision.status, decision.code, decision.message);

  const ip = clientIp(request.headers);
  const wait = (decision.kind === "deploy" ? deployLimiter : invokeLimiter).take(ip);
  if (wait > 0) {
    const what = decision.kind === "deploy" ? "Too many new accounts" : "Too many requests";
    return fail(429, "rate_limited", `${what} from this connection. Try again in ${waitPhrase(wait)}.`, {
      "Retry-After": String(wait),
    });
  }

  const chain = chainEnv();
  const defaults = networkDefaults(chain.network);
  const rpcUrl = chain.rpcUrl ?? defaults.rpcUrl;

  const started = Date.now();
  const server = simulationRpc(rpcUrl);
  const authorized = await checkRelayAuth(decision, (tx) => server.simulateTransaction(tx, undefined, "enforce"), {
    networkPassphrase: defaults.passphrase,
    sourceAccount: chain.sourceAccount,
    kind: decision.kind,
  });
  const authMs = Date.now() - started;
  if (!authorized.ok) return fail(authorized.status, authorized.code, authorized.message, timing(authMs));

  const relayerTimeoutMs = Math.max(RELAYER_MIN_TIMEOUT_MS, RELAYER_TIMEOUT_MS - authMs);
  const relayer = new OpenZeppelinRelayerAdapter({
    apiKey,
    baseUrl: process.env.CHANNELS_BASE_URL || undefined,
    fetchImpl: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(relayerTimeoutMs) }),
  });
  try {
    const submitted = await relayer.submitSorobanCall({
      method: decision.kind === "invoke" ? decision.method : "deploy_wallet",
      contractId: chain.contractId,
      network: chain.network,
      networkPassphrase: defaults.passphrase,
      rpcUrl,
      funcXdr: decision.func,
      authXdr: decision.auth,
    });
    if (submitted.status === "error") {
      return fail(502, "relayer_failed", `The relayer reported a failed transaction (${submitted.hash}).`, timing(authMs));
    }
    if (decision.kind === "invoke" && decision.work) {
      refreshPublicWork(decision.work.artist, decision.work.slug);
    }
    const result: RelaySuccess = {
      hash: submitted.hash,
      status: submitted.status === "success" ? "success" : "pending",
    };
    return Response.json(result, { headers: { "Cache-Control": "no-store", ...timing(authMs) } });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      // The call may have landed: refresh the public page anyway.
      if (decision.kind === "invoke" && decision.work) {
        refreshPublicWork(decision.work.artist, decision.work.slug);
      }
      return fail(
        504,
        "relayer_timeout",
        "The relayer did not answer in time. The call may still have been saved.",
        timing(authMs),
      );
    }
    if (error instanceof HissekiProtocolError && error.code !== "InvalidInput") {
      return fail(422, error.code, error.message, timing(authMs));
    }
    // Relayer messages describe the rejected call, never the key.
    const message = error instanceof Error ? error.message : "The relayer rejected the submission.";
    return fail(502, "relayer_failed", message.slice(0, 2000), timing(authMs));
  }
}
