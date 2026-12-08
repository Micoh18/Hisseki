/**
 * Contract A — the artist wallet. Browser only: every function needs WebAuthn
 * and `localStorage`. See ./README.md.
 */
import { HissekiClient, HissekiProtocolError } from "@hisseki/sdk";
import type { CreateWalletResult, PasskeyKit } from "passkey-kit";
import { PASSKEY_APP_NAME, walletConfig } from "./config";
import { WalletError, assertPasskeySupport, toWalletError } from "./errors";
import { attachWallet, getKit } from "./kit";
import { clearPending, findDeployment, isPendingExpired, pendingAsCreated, readPending, savePending, type PendingCreation } from "./recover";
import { BrowserRelayAdapter, relay } from "./relay-client";
import { clearSession, knownAlias, readSession, writeSession, type WalletSession } from "./session";
import { passkeyAuthSigner, signEntryXdr } from "./signer";

export { WalletError } from "./errors";
export type { WalletErrorCode } from "./errors";
export type { WalletSession } from "./session";
export type { RelayFailure, RelayRequest, RelaySuccess } from "./relay-protocol";

const MAX_ALIAS_LENGTH = 64;

function normalizeAlias(alias: string): string {
  const trimmed = alias.normalize("NFC").trim().replace(/\s+/g, " ");
  if (!trimmed) throw new WalletError("unsupported", "Choose a name for the account.");
  if (trimmed.length > MAX_ALIAS_LENGTH) {
    throw new WalletError("unsupported", `The name must be at most ${MAX_ALIAS_LENGTH} characters.`);
  }
  return trimmed;
}

/** The deploy carrier is one invokeHostFunction; the relay takes it as `{ func, auth }`. */
async function deployPayload(created: CreateWalletResult): Promise<{ func: string; auth: string[] }> {
  const { TransactionBuilder } = await import("@stellar/stellar-sdk");
  const tx = TransactionBuilder.fromXDR(created.signedTx, walletConfig().networkPassphrase);
  const operations = "operations" in tx ? tx.operations : [];
  const op = operations[0];
  if (operations.length !== 1 || !op || op.type !== "invokeHostFunction") {
    throw new WalletError("relayer", "The wallet deployment is not a single contract operation.");
  }
  return {
    func: op.func.toXDR("base64"),
    auth: (op.auth ?? []).map((entry) => entry.toXDR("base64")),
  };
}

/** How long to watch the chain for a deployment whose relay answer was lost. */
const DEPLOY_WATCH_MS = 45_000;

const STILL_CREATING =
  "Your access is still being created. Wait a minute and press the button again: the same access will be used, without a new passkey.";

async function finishCreation(kit: PasskeyKit, created: CreateWalletResult, hash: string, alias: string): Promise<WalletSession> {
  await kit.confirmWalletCreation(created, hash);
  await attachWallet(kit, created.contractId, created.keyIdBase64);
  const session: WalletSession = { address: created.contractId, alias, credentialId: created.keyIdBase64 };
  writeSession(session);
  clearPending();
  return session;
}

/**
 * Finishes an earlier creation whose relay answer was lost (504, dropped
 * connection). Returns null when there is nothing to recover and a new
 * passkey may be created.
 */
async function resumePending(kit: PasskeyKit, pending: PendingCreation, alias: string): Promise<WalletSession | null> {
  const created = pendingAsCreated(pending);
  const landed = await findDeployment(kit, pending, 0);
  if (landed) return finishCreation(kit, created, landed, alias);
  if (isPendingExpired(pending)) {
    clearPending();
    return null;
  }
  // Not on-chain yet: send the same signed deployment again (no new prompt).
  try {
    const deployed = await relay({ func: pending.func, auth: pending.auth });
    return await finishCreation(kit, created, deployed.hash, alias);
  } catch (error) {
    const hash = await findDeployment(kit, pending, DEPLOY_WATCH_MS);
    if (hash) return finishCreation(kit, created, hash, alias);
    if (error instanceof WalletError && /did not answer in time/i.test(error.message)) {
      throw new WalletError("network", STILL_CREATING, { cause: error });
    }
    // Refused (e.g. its authorization expired): give up on it and start fresh.
    clearPending();
    return null;
  }
}

/**
 * Creates a passkey and a smart-wallet account. Triggers the native Face ID /
 * fingerprint / Windows Hello prompt once. The relayer pays the deployment.
 * The session is stored only once the wallet exists on-chain.
 *
 * If the relay answer is lost, the wallet may still be deployed. The pending
 * creation is kept on this device and finished from the chain, now or on the
 * next attempt, so a retry never makes a second passkey (see ./recover.ts).
 */
export async function createAccount(alias: string): Promise<WalletSession> {
  const name = normalizeAlias(alias);
  assertPasskeySupport();
  try {
    const kit = await getKit();
    const pending = readPending();
    if (pending) {
      const resumed = await resumePending(kit, pending, name);
      if (resumed) return resumed;
    }

    const created = await kit.createWallet(PASSKEY_APP_NAME, name, {
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
    });
    const payload = await deployPayload(created);
    savePending(created, name, payload);
    let hash: string;
    try {
      hash = (await relay(payload)).hash;
    } catch (error) {
      const landed = await findDeployment(kit, readPending() ?? { ...pendingFrom(created, name, payload) }, DEPLOY_WATCH_MS);
      if (!landed) {
        if (error instanceof HissekiProtocolError) {
          clearPending();
          throw error;
        }
        throw new WalletError("network", STILL_CREATING, { cause: error });
      }
      hash = landed;
    }
    return await finishCreation(kit, created, hash, name);
  } catch (error) {
    throw toWalletError(error);
  }
}

function pendingFrom(created: CreateWalletResult, alias: string, payload: { func: string; auth: string[] }): PendingCreation {
  return {
    contractId: created.contractId,
    keyIdBase64: created.keyIdBase64,
    publicKey: "",
    alias,
    func: payload.func,
    auth: payload.auth,
    createdAtMs: Date.now(),
  };
}

/**
 * Signs in with an existing passkey (one prompt). The wallet is found in this
 * browser's verified records, or through the public passkey indexer on a new
 * device, and every candidate is verified on-chain by passkey-kit.
 */
export async function signIn(): Promise<WalletSession> {
  assertPasskeySupport();
  try {
    const kit = await getKit();
    const { MercuryIndexer, SignerKey } = await import("passkey-kit");
    const indexer = MercuryIndexer.forNetwork({ rpc: kit.rpc }, kit.networkPassphrase);
    const connected = await kit.connectWallet(
      indexer
        ? {
            // passkey-kit rejects a lookup that is behind the current ledger. A
            // wallet made minutes ago may not be indexed yet, so wait for the
            // indexer to catch up instead of asking for another passkey prompt.
            getWalletCandidates: async (keyId) => {
              const floor = (await kit.rpc.getLatestLedger()).sequence;
              let lookup = await indexer.findWallets(SignerKey.Secp256r1(keyId));
              for (let attempt = 0; attempt < INDEXER_ATTEMPTS && isBehind(lookup, floor); attempt += 1) {
                await new Promise((resolve) => setTimeout(resolve, INDEXER_DELAY_MS));
                lookup = await indexer.findWallets(SignerKey.Secp256r1(keyId));
              }
              return lookup;
            },
          }
        : undefined,
    );
    const session: WalletSession = {
      address: connected.contractId,
      alias: knownAlias(connected.contractId) ?? "",
      credentialId: connected.keyIdBase64,
    };
    writeSession(session);
    return session;
  } catch (error) {
    throw signInError(error);
  }
}

const INDEXER_ATTEMPTS = 10;
const INDEXER_DELAY_MS = 3000;

function isBehind(lookup: { complete: boolean; indexedThroughLedger?: number }, floor: number): boolean {
  return !lookup.complete || (lookup.indexedThroughLedger ?? 0) < floor;
}

/** passkey-kit error codes that need their own wording at sign-in. */
const WALLET_NOT_FOUND = 2003;
const WALLET_OWNERSHIP_MISMATCH = 2004;
const INDEXER_REQUEST_FAILED = 6002;

function signInError(error: unknown): Error {
  const code = (error as { code?: unknown }).code;
  if (code === WALLET_NOT_FOUND) {
    return new WalletError("unsupported", "No Hisseki account uses this passkey.", { cause: error });
  }
  const context = (error as { context?: { requiredLedger?: unknown } }).context;
  const staleLookup = code === WALLET_OWNERSHIP_MISMATCH && context?.requiredLedger !== undefined;
  if (staleLookup || code === INDEXER_REQUEST_FAILED) {
    return new WalletError(
      "network",
      "Your account could not be confirmed yet. Wait a minute and sign in again.",
      { cause: error },
    );
  }
  return toWalletError(error);
}

/** The stored public session, or null. Never triggers a prompt. */
export function currentSession(): WalletSession | null {
  return readSession();
}

export function signOut(): void {
  clearSession();
  try {
    void getKit()
      .then((kit) => kit.disconnect())
      .catch(() => undefined);
  } catch {
    // No passkey support: there is no kit to disconnect.
  }
}

/**
 * A HissekiClient whose writes are signed by the passkey (one prompt per
 * call) and paid by the relayer. Reads (`verify`, `getConfig`) need no prompt.
 */
export function artistClient(session: WalletSession): HissekiClient {
  const config = walletConfig();
  return new HissekiClient({
    contractId: config.contractId,
    network: config.network,
    rpcUrl: config.rpcUrl,
    networkPassphrase: config.networkPassphrase,
    authSigner: passkeyAuthSigner(session),
    relayer: new BrowserRelayAdapter(),
    // Ledgers close every ~5 s; give inclusion up to ~60 s before giving up.
    confirmationAttempts: 30,
    confirmationDelayMs: 2000,
  });
}

/** Challenge issued by the off-chain API (`GET /api/proof`, Contract B). */
export interface ProofChallenge {
  /** Unsigned `SorobanAuthorizationEntry`, base64 XDR. */
  entry: string;
  validUntilLedger: number;
  networkPassphrase: string;
}

/**
 * Proof of control for Contract B routes: signs the server's challenge entry
 * with the session passkey (one prompt) and returns the signed entry as
 * base64 XDR. The server verifies it with an enforcing simulation.
 */
export async function signProof(session: WalletSession, challenge: ProofChallenge): Promise<string> {
  if (challenge.networkPassphrase !== walletConfig().networkPassphrase) {
    throw new WalletError("unsupported", "The proof challenge is for a different Stellar network.");
  }
  return signEntryXdr(session, challenge.entry, challenge.validUntilLedger);
}
