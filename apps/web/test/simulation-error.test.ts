import { describe, expect, it } from "vitest";
import { failedWithContractError, parseSimulationError } from "../src/lib/simulation-error";

/** What the proof check accepted before: the marker anywhere in the message. */
const acceptedBySubstring = (error: string) => error.includes("Error(Contract, #2)");

// Real first lines from soroban-testnet (Dec 2026), enforcing mode.
const WORK_NOT_FOUND = "HostError: Error(Contract, #2)";
const BAD_SIGNATURE = "HostError: Error(Auth, InvalidAction)";

describe("parseSimulationError", () => {
  it("reads a contract error", () => {
    expect(parseSimulationError(WORK_NOT_FOUND)).toEqual({ type: "contract", code: 2 });
    expect(parseSimulationError("HostError: Error(Contract, #6)")).toEqual({ type: "contract", code: 6 });
  });

  it("reads an auth failure", () => {
    expect(parseSimulationError(BAD_SIGNATURE)).toEqual({ type: "auth", code: "InvalidAction" });
    expect(parseSimulationError("HostError: Error(Auth, ExistingValue)")).toEqual({ type: "auth", code: "ExistingValue" });
  });

  it("keeps reading the first line when the RPC appends the event log", () => {
    const withLog = `${WORK_NOT_FOUND}\n\nEvent log (newest first):\n   0: [Diagnostic Event] topics:[error, Error(Contract, #2)]`;
    expect(parseSimulationError(withLog)).toEqual({ type: "contract", code: 2 });
    expect(parseSimulationError(`${WORK_NOT_FOUND}\r\nmore`)).toEqual({ type: "contract", code: 2 });
  });

  it("treats everything else as other", () => {
    expect(parseSimulationError("HostError: Error(Storage, MissingValue)").type).toBe("other");
    expect(parseSimulationError("HostError: Error(Budget, ExceededLimit)").type).toBe("other");
    expect(parseSimulationError("").type).toBe("other");
    expect(parseSimulationError("timeout").type).toBe("other");
  });
});

describe("failedWithContractError", () => {
  it("accepts exactly the expected contract error", () => {
    expect(failedWithContractError(WORK_NOT_FOUND, 2)).toBe(true);
    expect(failedWithContractError("HostError: Error(Contract, #4)", 2)).toBe(false);
  });

  it("is not fooled by a lookalike code", () => {
    for (const error of ["HostError: Error(Contract, #20)", "HostError: Error(Contract, #2) ", "HostError: Error(Contract, #2)x"]) {
      expect(failedWithContractError(error, 2), error).toBe(false);
    }
  });

  // An auth failure whose event log carries the marker: as a value the caller
  // put in the signature, or as the error an account contract raised from
  // __check_auth. The substring rule took both as "auth passed".
  const forged = [
    `${BAD_SIGNATURE}\n\nEvent log (newest first):\n   0: [Diagnostic Event] topics:[fn_call, CAAA, __check_auth], data:["Error(Contract, #2)"]`,
    `${BAD_SIGNATURE}\n\nEvent log (newest first):\n   0: [Diagnostic Event] contract:CAAA, topics:[error, Error(Contract, #2)], data:"escalating error to Auth"`,
    `Error(Contract, #2)`,
    ` HostError: Error(Contract, #2)`,
    `prefix HostError: Error(Contract, #2)`,
  ];

  it.each(forged)("refuses a failure that only mentions the marker: %#", (error) => {
    expect(acceptedBySubstring(error)).toBe(true);
    expect(failedWithContractError(error, 2)).toBe(false);
  });
});
