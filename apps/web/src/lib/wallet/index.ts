/**
 * Contract A — the artist wallet. Browser only: every function needs WebAuthn
 * and `localStorage`. See ./README.md.
 */
import { HissekiClient } from "@hisseki/sdk";
import type { CreateWalletResult } from "passkey-kit";
import { PASSKEY_APP_NAME, walletConfig } from "./config";
import { WalletError, assertPasskeySupport, toWalletError } from "./errors";
import { attachWallet, getKit } from "./kit";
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

/**
 * Creates a passkey and a smart-wallet account. Triggers the native Face ID /
 * fingerprint / Windows Hello prompt once. The relayer pays the deployment.
 * Nothing is stored until the wallet exists on-chain.
 */
export async function createAccount(alias: string): Promise<WalletSession> {
  const name = normalizeAlias(alias);
  assertPasskeySupport();
  try {
    const kit = await getKit();
    const created = await kit.createWallet(PASSKEY_APP_NAME, name, {
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
    });
    const deployed = await relay(await deployPayload(created));
    await kit.confirmWalletCreation(created, deployed.hash);
    await attachWallet(kit, created.contractId, created.keyIdBase64);
    const session: WalletSession = { address: created.contractId, alias: name, credentialId: created.keyIdBase64 };
    writeSession(session);
    return session;
  } catch (error) {
    throw toWalletError(error);
  }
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
