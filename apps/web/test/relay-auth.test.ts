import { describe, expect, it } from "vitest";
import { Address, Keypair, Networks, authorizeEntry, nativeToScVal, rpc, xdr } from "@hisseki/sdk/stellar";
import { checkRelayAuth, simulationEnvelope, type Simulate } from "../src/lib/wallet/relay-auth";

const CONTRACT = "CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA";
const passphrase = Networks.TESTNET;

async function signedCall(): Promise<{ func: string; auth: string[] }> {
  const artist = Keypair.random();
  const args = new xdr.InvokeContractArgs({
    contractAddress: new Address(CONTRACT).toScAddress(),
    functionName: "issue_challenge",
    args: [nativeToScVal(`${artist.publicKey()}/work`, { type: "string" }), new Address(artist.publicKey()).toScVal()],
  });
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: new Address(artist.publicKey()).toScAddress(),
        nonce: BigInt(7),
        signatureExpirationLedger: 0,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(args),
      subInvocations: [],
    }),
  });
  const signed = await authorizeEntry(entry, artist, 1000, passphrase);
  return {
    func: xdr.HostFunction.hostFunctionTypeInvokeContract(args).toXDR("base64"),
    auth: [signed.toXDR("base64")],
  };
}

const passed = {
  result: { auth: [], retval: xdr.ScVal.scvVoid() },
  transactionData: {},
  latestLedger: 1,
} as unknown as rpc.Api.SimulateTransactionResponse;
const failed = (error: string) => ({ error, latestLedger: 1 }) as unknown as rpc.Api.SimulateTransactionResponse;

/** Answers in order; the last answer repeats. Counts the calls. */
function scripted(...answers: (rpc.Api.SimulateTransactionResponse | Error)[]): Simulate & { calls: number } {
  const simulate = Object.assign(
    async () => {
      const answer = answers[Math.min(simulate.calls, answers.length - 1)]!;
      simulate.calls += 1;
      if (answer instanceof Error) throw answer;
      return answer;
    },
    { calls: 0 },
  );
  return simulate;
}

const options = { networkPassphrase: passphrase, kind: "invoke" as const, sleep: async () => {} };

describe("simulationEnvelope", () => {
  it("carries the host function and the entries unchanged", async () => {
    const call = await signedCall();
    const tx = simulationEnvelope(call.func, call.auth, options);
    expect(tx.operations).toHaveLength(1);
    const operation = tx.operations[0]!;
    if (operation.type !== "invokeHostFunction") throw new Error("not a host function call");
    expect(operation.func.toXDR("base64")).toBe(call.func);
    expect((operation.auth ?? []).map((entry) => entry.toXDR("base64"))).toEqual(call.auth);
  });
});

describe("checkRelayAuth", () => {
  it("passes a call the host authorizes, with one simulation", async () => {
    const simulate = scripted(passed);
    expect(await checkRelayAuth(await signedCall(), simulate, options)).toEqual({ ok: true, attempts: 1 });
    expect(simulate.calls).toBe(1);
  });

  it("refuses with 403 what fails require_auth", async () => {
    const simulate = scripted(failed("HostError: Error(Auth, InvalidAction)"));
    const result = await checkRelayAuth(await signedCall(), simulate, options);
    expect(result).toMatchObject({ ok: false, status: 403, code: "not_authorized" });
    expect(simulate.calls).toBe(3);
  });

  it("names the Hisseki error when the contract refuses the call", async () => {
    const result = await checkRelayAuth(await signedCall(), scripted(failed("HostError: Error(Contract, #6)")), options);
    expect(result).toMatchObject({ ok: false, status: 422, code: "ChallengeExpired" });
  });

  it("does not name a Hisseki error for a deployment or an unknown code", async () => {
    const call = await signedCall();
    const refusedDeploy = await checkRelayAuth(call, scripted(failed("HostError: Error(Contract, #6)")), {
      ...options,
      kind: "deploy",
    });
    expect(refusedDeploy).toMatchObject({ ok: false, status: 422, code: "simulation_failed" });
    const unknown = await checkRelayAuth(call, scripted(failed("HostError: Error(Contract, #99)")), options);
    expect(unknown).toMatchObject({ ok: false, status: 422, code: "simulation_failed" });
  });

  it("refuses other host errors without calling them auth failures", async () => {
    const simulate = scripted(failed("HostError: Error(Storage, ExistingValue)"));
    const result = await checkRelayAuth(await signedCall(), simulate, options);
    expect(result).toMatchObject({ ok: false, status: 422, code: "simulation_failed" });
  });

  it("believes a failure only when it repeats", async () => {
    // A node that has not seen the previous ledger yet, then one that has.
    const lagging = scripted(failed("HostError: Error(Contract, #2)"), passed);
    expect(await checkRelayAuth(await signedCall(), lagging, options)).toEqual({ ok: true, attempts: 2 });
    const flaky = scripted(new Error("fetch failed"), failed("HostError: Error(Auth, InvalidAction)"), passed);
    expect(await checkRelayAuth(await signedCall(), flaky, options)).toEqual({ ok: true, attempts: 3 });
  });

  it("is unavailable, not authorized, when the RPC never answers", async () => {
    const down = await checkRelayAuth(await signedCall(), scripted(new Error("fetch failed")), options);
    expect(down).toMatchObject({ ok: false, status: 503, code: "auth_check_unavailable", attempts: 3 });
    const hangs: Simulate = () => new Promise(() => {});
    const slow = await checkRelayAuth(await signedCall(), hangs, { ...options, attemptTimeoutMs: 5, retryDelaysMs: [] });
    expect(slow).toMatchObject({ ok: false, status: 503, code: "auth_check_unavailable", attempts: 1 });
  });

  it("waits the configured delays between attempts", async () => {
    const waits: number[] = [];
    await checkRelayAuth(await signedCall(), scripted(failed("HostError: Error(Auth, InvalidAction)")), {
      ...options,
      retryDelaysMs: [10, 20],
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(waits).toEqual([10, 20]);
  });
});
