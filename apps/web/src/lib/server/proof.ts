import "server-only";
import { createHash, randomBytes } from "node:crypto";
import {
  Account,
  Address,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "./stellar";
import { networkDefaults } from "@hisseki/sdk";
import { chainEnv } from "../env";
import { failedWithContractError } from "../simulation-error";
import { ApiError } from "./http";

/**
 * Proof of control (Contract B `proof`)
 * =====================================
 *
 * The caller proves it controls `address` by signing a Soroban authorization
 * entry, with the same signer it uses for Hisseki contract calls (ed25519 key
 * for G… accounts, passkey for C… smart accounts). No new key type, no extra
 * contract.
 *
 * The entry authorizes `issue_challenge("<address>/hisseki-proof-<32 hex>", <address>)`
 * on the configured Hisseki contract. The contract calls `caller.require_auth()`
 * before it loads the work, and that work never exists. So:
 *
 *  - The server simulates the call with the signed entry in enforcing auth
 *    mode. A valid signature gets past `require_auth` and then fails with
 *    `Error(Contract, #2)` (WorkNotFound). A bad signature fails inside
 *    `require_auth` (Auth / check_auth error). Account contracts run their own
 *    `__check_auth`, so passkeys work without special cases.
 *  - Only the host error itself counts: the simulation must have ended with
 *    exactly `HostError: Error(Contract, #2)`. The same text further down the
 *    message (an event log repeats the signature the caller sent and errors
 *    raised by the account contract) proves nothing. See ../simulation-error.ts.
 *  - Submitting the signed entry on-chain only produces a failed transaction:
 *    the proof grants nothing on Stellar.
 *  - The entry is bound to this network and contract by the signature payload,
 *    and expires at `signatureExpirationLedger`, which the server caps at
 *    PROOF_MAX_LEDGERS from the current ledger (about 10 minutes). Within that
 *    window it is a reusable bearer token, so one passkey prompt covers the
 *    few requests of a studio step. It is not single-use.
 *
 * Wire format: `proof` is the signed `SorobanAuthorizationEntry`, base64 XDR.
 * `GET /api/proof?address=` returns the unsigned entry to sign.
 */

/** About 10 minutes at ~5 s per ledger. */
export const PROOF_MAX_LEDGERS = 120;
const PROOF_FUNCTION = "issue_challenge";
const PROOF_SLUG_PREFIX = "hisseki-proof-";
const PROOF_SLUG_RE = /^hisseki-proof-[0-9a-f]{32}$/;
/** Contract error code of `HissekiError::WorkNotFound`. */
const WORK_NOT_FOUND_CODE = 2;

interface ChainContext {
  server: rpc.Server;
  contractId: string;
  passphrase: string;
  sourceAccount?: string;
}

let context: ChainContext | undefined;

function chain(): ChainContext {
  if (!context) {
    const env = chainEnv();
    const defaults = networkDefaults(env.network);
    const rpcUrl = env.rpcUrl ?? defaults.rpcUrl;
    context = {
      server: new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http://") }),
      contractId: env.contractId,
      passphrase: defaults.passphrase,
      sourceAccount: env.sourceAccount,
    };
  }
  return context;
}

export interface ProofChallenge {
  /** Unsigned SorobanAuthorizationEntry, base64 XDR. Sign it and send it back as `proof`. */
  entry: string;
  /** Pass to the signer (`authorizeEntry(..., validUntilLedger, networkPassphrase)`). */
  validUntilLedger: number;
  networkPassphrase: string;
  contractId: string;
  /** Approximate wall-clock expiry, for display only. The ledger bound is authoritative. */
  expiresAt: string;
}

export async function createProofChallenge(addressValue: string): Promise<ProofChallenge> {
  const { server, contractId, passphrase } = chain();
  const latest = await server.getLatestLedger();
  const validUntilLedger = latest.sequence + PROOF_MAX_LEDGERS;
  const account = new Address(addressValue);
  const workId = `${addressValue}/${PROOF_SLUG_PREFIX}${randomBytes(16).toString("hex")}`;

  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: account.toScAddress(),
        nonce: randomBytes(8).readBigInt64BE(),
        signatureExpirationLedger: validUntilLedger,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(contractId).toScAddress(),
          functionName: PROOF_FUNCTION,
          args: [nativeToScVal(workId, { type: "string" }), account.toScVal()],
        }),
      ),
      subInvocations: [],
    }),
  });

  return {
    entry: entry.toXdr("base64"),
    validUntilLedger,
    networkPassphrase: passphrase,
    contractId,
    expiresAt: new Date(Date.now() + PROOF_MAX_LEDGERS * 5000).toISOString(),
  };
}

function invalid(message: string): never {
  throw new ApiError(401, "invalid_proof", message);
}

/** Successful verifications, keyed by proof digest, so a studio step does not re-simulate per request. */
const verified = new Map<string, { address: string; expiresLedger: number; until: number }>();
const VERIFIED_CACHE_MS = 60_000;
const VERIFIED_CACHE_MAX = 500;

/**
 * Throws ApiError(401) unless `proof` is a valid, unexpired authorization
 * signed by `addressValue` for the proof invocation described above.
 */
export async function assertProofOfControl(addressValue: string, proof: string): Promise<void> {
  const digest = createHash("sha256").update(proof).digest("hex");
  const cached = verified.get(digest);
  if (cached && cached.address === addressValue && cached.until > Date.now()) return;

  let entry: xdr.SorobanAuthorizationEntry;
  try {
    entry = xdr.SorobanAuthorizationEntry.fromXdr(proof, "base64");
  } catch {
    invalid("proof is not a base64 SorobanAuthorizationEntry.");
  }

  const credentials = entry.credentials;
  let creds: xdr.SorobanAddressCredentials;
  if (credentials.type === "sorobanCredentialsAddress") creds = credentials.address;
  else if (credentials.type === "sorobanCredentialsAddressV2") creds = credentials.addressV2;
  else invalid("proof must use address credentials.");

  if (Address.fromScAddress(creds.address).toString() !== addressValue) {
    invalid("proof was signed for a different address.");
  }
  if (creds.signature.type === "scvVoid") invalid("proof is not signed.");

  const { server, contractId, passphrase, sourceAccount } = chain();
  const root = entry.rootInvocation;
  if (root.subInvocations.length !== 0 || root.function.type !== "sorobanAuthorizedFunctionTypeContractFn") {
    invalid("proof must authorize only the Hisseki proof call.");
  }
  const call = root.function.contractFn;
  if (Address.fromScAddress(call.contractAddress).toString() !== contractId) {
    invalid("proof targets a different contract.");
  }
  if (call.functionName.toString() !== PROOF_FUNCTION || call.args.length !== 2) {
    invalid("proof must authorize the Hisseki proof call.");
  }
  let workId: unknown;
  let caller: unknown;
  try {
    workId = scValToNative(call.args[0]);
    caller = scValToNative(call.args[1]);
  } catch {
    invalid("proof arguments are malformed.");
  }
  const prefix = `${addressValue}/`;
  if (
    typeof workId !== "string" ||
    !workId.startsWith(prefix) ||
    !PROOF_SLUG_RE.test(workId.slice(prefix.length)) ||
    caller !== addressValue
  ) {
    invalid("proof arguments do not match the address.");
  }

  const latest = await server.getLatestLedger();
  const expires = creds.signatureExpirationLedger;
  if (expires <= latest.sequence) invalid("proof expired. Sign a new one.");
  if (expires > latest.sequence + PROOF_MAX_LEDGERS) {
    invalid(`proof must expire within ${PROOF_MAX_LEDGERS} ledgers.`);
  }

  // Read-only simulation. Never submitted.
  const source = new Account(sourceAccount ?? Keypair.random().publicKey(), "0");
  const tx = new TransactionBuilder(source, { fee: "100", networkPassphrase: passphrase })
    .addOperation(
      Operation.invokeHostFunction({
        func: xdr.HostFunction.hostFunctionTypeInvokeContract(call),
        auth: [entry],
      }),
    )
    .setTimeout(60)
    .build();

  const simulation = await server.simulateTransaction(tx, undefined, "enforce");
  const passedAuth = rpc.Api.isSimulationError(simulation)
    ? failedWithContractError(simulation.error, WORK_NOT_FOUND_CODE)
    : rpc.Api.isSimulationSuccess(simulation);
  if (!passedAuth) invalid("proof signature was rejected by the account.");

  if (verified.size >= VERIFIED_CACHE_MAX) verified.clear();
  verified.set(digest, {
    address: addressValue,
    expiresLedger: expires,
    until: Math.min(Date.now() + VERIFIED_CACHE_MS, Date.now() + (expires - latest.sequence) * 5000),
  });
}
