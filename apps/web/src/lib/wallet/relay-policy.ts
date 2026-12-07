import { Address, Keypair, hash, xdr } from "@hisseki/sdk/stellar";

/**
 * What `/api/relay` is willing to pay for. Anything else is refused so the
 * server's Channels key cannot be used as a free generic relayer.
 *
 * Pure: no network, no env. The route supplies the policy.
 */

/** Hisseki functions an artist may call through the relay. Admin functions are excluded. */
export const RELAYABLE_FUNCTIONS: ReadonlySet<string> = new Set([
  "open_work",
  "issue_challenge",
  "record_milestone",
  "seal_work",
]);

/** Most auth entries a relayable call can carry (the artist, possibly once more as admin caller). */
const MAX_AUTH_ENTRIES = 2;
/** Generous bound on one base64 XDR value; real ones are under 4 KB. */
const MAX_XDR_LENGTH = 16_384;

/**
 * passkey-kit's canonical, sign-only deployer: `Keypair.fromRawEd25519Seed(sha256("kalepail"))`.
 * Wallet addresses derive from it, so it is part of the wallet's identity.
 */
export function canonicalDeployer(): string {
  return Keypair.fromRawEd25519Seed(hash(new TextEncoder().encode("kalepail"))).publicKey();
}

export interface RelayPolicy {
  contractId: string;
  walletWasmHash: string;
  deployer: string;
}

export type RelayDecision =
  | { ok: true; kind: "invoke"; method: string; func: string; auth: string[] }
  | { ok: true; kind: "deploy"; func: string; auth: string[] }
  | { ok: false; status: 400 | 403; code: "invalid_request" | "not_allowed"; message: string };

function invalid(message: string): RelayDecision {
  return { ok: false, status: 400, code: "invalid_request", message };
}

function refused(message: string): RelayDecision {
  return { ok: false, status: 403, code: "not_allowed", message };
}

function isBase64(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_XDR_LENGTH && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function addressCredentials(entry: xdr.SorobanAuthorizationEntry): xdr.SorobanAddressCredentials | null {
  const credentials = entry.credentials;
  switch (credentials.type) {
    case "sorobanCredentialsAddress":
      return credentials.address;
    case "sorobanCredentialsAddressV2":
      return credentials.addressV2;
    default:
      return null;
  }
}

function sameXdr(a: { toXDR(format: "base64"): string }, b: { toXDR(format: "base64"): string }): boolean {
  return a.toXDR("base64") === b.toXDR("base64");
}

function checkInvoke(
  args: xdr.InvokeContractArgs,
  auth: xdr.SorobanAuthorizationEntry[],
  policy: RelayPolicy,
): RelayDecision | { method: string } {
  const target = Address.fromScAddress(args.contractAddress).toString();
  if (target !== policy.contractId) return refused("Only calls to the Hisseki contract are relayed.");
  const method = args.functionName.toString();
  if (!RELAYABLE_FUNCTIONS.has(method)) return refused(`Hisseki function "${method}" is not relayed.`);
  if (auth.length === 0) return refused("A relayed call must carry the artist's signed authorization.");
  for (const entry of auth) {
    if (!addressCredentials(entry)) return refused("Only address-signed authorizations are relayed.");
    const root = entry.rootInvocation;
    if (root.subInvocations.length > 0) return refused("Authorizations with sub-invocations are not relayed.");
    if (root.function.type !== "sorobanAuthorizedFunctionTypeContractFn" || !sameXdr(root.function.contractFn, args)) {
      return refused("Each authorization must cover exactly the relayed call.");
    }
  }
  return { method };
}

function checkDeploy(
  args: xdr.CreateContractArgsV2,
  auth: xdr.SorobanAuthorizationEntry[],
  policy: RelayPolicy,
): RelayDecision | null {
  const preimage = args.contractIdPreimage;
  if (preimage.type !== "contractIdPreimageFromAddress") return refused("Only passkey-wallet deployments are relayed.");
  if (Address.fromScAddress(preimage.fromAddress.address).toString() !== policy.deployer) {
    return refused("Only deployments from the canonical passkey-kit deployer are relayed.");
  }
  const executable = args.executable;
  if (executable.type !== "contractExecutableWasm" || toHex(executable.wasmHash.toBytes()) !== policy.walletWasmHash) {
    return refused("Only the configured passkey-wallet WASM is relayed.");
  }
  if (auth.length !== 1) return refused("A wallet deployment carries exactly one deployer authorization.");
  const [entry] = auth;
  const credentials = entry ? addressCredentials(entry) : null;
  if (!entry || !credentials || Address.fromScAddress(credentials.address).toString() !== policy.deployer) {
    return refused("The deployment must be authorized by the canonical deployer.");
  }
  const root = entry.rootInvocation;
  if (
    root.subInvocations.length > 0 ||
    root.function.type !== "sorobanAuthorizedFunctionTypeCreateContractV2HostFn" ||
    !sameXdr(root.function.createContractV2HostFn, args)
  ) {
    return refused("The deployer authorization must cover exactly this deployment.");
  }
  return null;
}

/** Decide whether a `{ func, auth }` body is something the relay pays for. */
export function evaluateRelayRequest(body: unknown, policy: RelayPolicy): RelayDecision {
  const candidate = body as { func?: unknown; auth?: unknown } | null;
  if (!candidate || typeof candidate !== "object") return invalid("Expected a JSON object { func, auth }.");
  const { func, auth } = candidate;
  if (!isBase64(func)) return invalid("`func` must be base64 XDR of a host function.");
  if (!Array.isArray(auth) || auth.length > MAX_AUTH_ENTRIES || !auth.every(isBase64)) {
    return invalid(`\`auth\` must be a list of at most ${MAX_AUTH_ENTRIES} base64 authorization entries.`);
  }

  let hostFunction: xdr.HostFunction;
  let entries: xdr.SorobanAuthorizationEntry[];
  try {
    hostFunction = xdr.HostFunction.fromXDR(func, "base64");
    entries = auth.map((raw) => xdr.SorobanAuthorizationEntry.fromXDR(raw, "base64"));
  } catch {
    return invalid("`func` or `auth` is not valid XDR.");
  }

  switch (hostFunction.type) {
    case "hostFunctionTypeInvokeContract": {
      const checked = checkInvoke(hostFunction.invokeContract, entries, policy);
      if ("ok" in checked) return checked;
      return { ok: true, kind: "invoke", method: checked.method, func, auth };
    }
    case "hostFunctionTypeCreateContractV2": {
      const rejected = checkDeploy(hostFunction.createContractV2, entries, policy);
      if (rejected) return rejected;
      return { ok: true, kind: "deploy", func, auth };
    }
    default:
      return refused("Only Hisseki calls and passkey-wallet deployments are relayed.");
  }
}
