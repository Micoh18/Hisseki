/**
 * Reads the host error that ended a Soroban simulation.
 *
 * Soroban RPC reports a failed simulation as text. Its first line is the host
 * error, `HostError: Error(<Type>, <Code>)`; some RPC versions append the
 * diagnostic event log, which repeats values the caller chose (arguments,
 * signatures) and errors raised deeper in the call. Only the first line says
 * why the call failed, so nothing after it is ever read, and that line must
 * match in full.
 *
 * Pure: shared by the proof check, the relay and their tests.
 */

export type HostFailure =
  /** The invoked contract returned `Error(Contract, #code)`. */
  | { type: "contract"; code: number }
  /** `require_auth` failed: bad or missing signature, expired, replayed nonce, or the account refused. */
  | { type: "auth"; code: string }
  /** Any other host error, or text that is not a host error at all. */
  | { type: "other"; detail: string };

const HOST_ERROR_LINE = /^HostError: Error\(([A-Za-z]+), (?:#(\d{1,10})|([A-Za-z]+))\)$/;

export function parseSimulationError(error: string): HostFailure {
  const firstLine = error.split("\n", 1)[0]!.replace(/\r$/, "");
  const match = HOST_ERROR_LINE.exec(firstLine);
  if (!match) return { type: "other", detail: firstLine.slice(0, 200) };
  const [, type, number, name] = match;
  if (type === "Contract" && number !== undefined) return { type: "contract", code: Number(number) };
  if (type === "Auth") return { type: "auth", code: name ?? `#${number}` };
  return { type: "other", detail: firstLine };
}

/** True only when the simulation ended with exactly `Error(Contract, #code)`. */
export function failedWithContractError(error: string, code: number): boolean {
  const failure = parseSimulationError(error);
  return failure.type === "contract" && failure.code === code;
}
