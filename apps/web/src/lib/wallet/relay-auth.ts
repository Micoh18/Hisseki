import { HISSEKI_ERROR_CODES, type HissekiErrorCode } from "@hisseki/sdk";
import { Account, Keypair, Operation, TransactionBuilder, rpc, xdr, type Transaction } from "@hisseki/sdk/stellar";
import { parseSimulationError } from "../simulation-error";

/**
 * Who signed a relayed call is decided here, before the relayer is paid.
 *
 * `evaluateRelayRequest` only checks the shape of a request: the entries name
 * an address and cover the call, but nothing says the address signed them.
 * This runs the call with its entries through a read-only simulation in
 * enforcing mode, where the host verifies every signature exactly as it will
 * on submission (ed25519 for G… accounts, the account contract's own
 * `__check_auth` for passkey wallets). A call that fails there would fail
 * on-chain too, so it is refused without spending a relayer request.
 *
 * No env and no network of its own: the route supplies `simulate`.
 */

export type Simulate = (tx: Transaction) => Promise<rpc.Api.SimulateTransactionResponse>;

export type AuthCheck =
  | { ok: true; attempts: number }
  | { ok: false; status: 403; code: "not_authorized"; message: string; attempts: number }
  | { ok: false; status: 422; code: HissekiErrorCode | "simulation_failed"; message: string; attempts: number }
  | { ok: false; status: 503; code: "auth_check_unavailable"; message: string; attempts: number };

export interface AuthCheckOptions {
  networkPassphrase: string;
  /** Any account id; it only fills the envelope. Simulation does not charge or check it. */
  sourceAccount?: string;
  /** Hisseki contract errors are named for contract calls only. */
  kind: "invoke" | "deploy";
  /**
   * Waits before each further attempt. A failure is only believed once it
   * repeats: the RPC is a pool of nodes, and one that has not yet seen the
   * ledger with the artist's previous call (a wallet just deployed, a work just
   * opened) fails a call that is in fact valid.
   */
  retryDelaysMs?: readonly number[];
  /** One attempt may take this long before it counts as unavailable. */
  attemptTimeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_RETRY_DELAYS_MS = [700, 1500] as const;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 4000;

/** The envelope the enforcing simulation runs: the relayed host function with the caller's entries, unchanged. */
export function simulationEnvelope(func: string, auth: string[], options: AuthCheckOptions): Transaction {
  const source = new Account(options.sourceAccount ?? Keypair.random().publicKey(), "0");
  return new TransactionBuilder(source, { fee: "100", networkPassphrase: options.networkPassphrase })
    .addOperation(
      Operation.invokeHostFunction({
        func: xdr.HostFunction.fromXDR(func, "base64"),
        auth: auth.map((entry) => xdr.SorobanAuthorizationEntry.fromXDR(entry, "base64")),
      }),
    )
    .setTimeout(60)
    .build();
}

type Attempt = { kind: "passed" } | { kind: "failed"; error: string } | { kind: "unavailable" };

async function attempt(simulate: Simulate, tx: Transaction, timeoutMs: number): Promise<Attempt> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      simulate(tx),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("simulation timed out")), timeoutMs);
      }),
    ]);
    if (rpc.Api.isSimulationError(response)) return { kind: "failed", error: response.error };
    // A restore preamble is still a successful run of the call and its auth.
    return rpc.Api.isSimulationSuccess(response) ? { kind: "passed" } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

function refusal(error: string, kind: AuthCheckOptions["kind"], attempts: number): AuthCheck {
  const failure = parseSimulationError(error);
  if (failure.type === "auth") {
    return {
      ok: false,
      status: 403,
      code: "not_authorized",
      message: "The call is not authorized by the account it names: the signature is missing, wrong, expired or already used.",
      attempts,
    };
  }
  if (failure.type === "contract" && kind === "invoke") {
    const code = HISSEKI_ERROR_CODES[failure.code - 1];
    if (code) return { ok: false, status: 422, code, message: `The Hisseki contract refuses this call (${code}).`, attempts };
  }
  return {
    ok: false,
    status: 422,
    code: "simulation_failed",
    message: "The call fails when simulated, so it was not submitted.",
    attempts,
  };
}

/**
 * Simulates `{ func, auth }` in enforcing mode. `ok` only when the host ran
 * the call with every authorization verified.
 */
export async function checkRelayAuth(
  request: { func: string; auth: string[] },
  simulate: Simulate,
  options: AuthCheckOptions,
): Promise<AuthCheck> {
  const tx = simulationEnvelope(request.func, request.auth, options);
  const delays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  const timeoutMs = options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let last: Attempt = { kind: "unavailable" };
  let attempts = 0;
  for (let i = 0; i <= delays.length; i += 1) {
    if (i > 0) await sleep(delays[i - 1]!);
    attempts += 1;
    last = await attempt(simulate, tx, timeoutMs);
    if (last.kind === "passed") return { ok: true, attempts };
  }
  if (last.kind === "failed") return refusal(last.error, options.kind, attempts);
  return {
    ok: false,
    status: 503,
    code: "auth_check_unavailable",
    message: "Could not check the call against the network, so it was not submitted. Try again.",
    attempts,
  };
}
