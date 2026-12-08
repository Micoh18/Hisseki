import type { CreateWalletResult, PasskeyKit } from "passkey-kit";

/*
 * Recovery for an account whose deployment outcome is unknown.
 *
 * The wallet address is derived from the passkey before anything is sent, and
 * /api/relay forwards our signed host function unchanged. So when the relay
 * times out (504) or the connection drops, the wallet may exist on-chain while
 * the browser has no session. Instead of letting a retry create a second
 * passkey, the pending creation is kept in localStorage and finished from the
 * chain: the wallet's instance entry gives its creation ledger, and the
 * transaction in that ledger carrying our exact host function gives the hash
 * passkey-kit needs to verify the wallet's birth. No extra passkey prompt.
 *
 * Everything stored here is public (address, credential id, public key, the
 * signed deploy call). None of it can sign anything.
 */

const PENDING_KEY = "hisseki.wallet.pending.v1";
/** After this, an undeployed pending creation is abandoned (its deploy auth has expired anyway). */
const PENDING_MAX_AGE_MS = 60 * 60 * 1000;

export interface PendingCreation {
  contractId: string;
  keyIdBase64: string;
  /** 65-byte SEC-1 public key, base64. */
  publicKey: string;
  alias: string;
  func: string;
  auth: string[];
  createdAtMs: number;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return fromBase64(padded);
}

export function savePending(created: CreateWalletResult, alias: string, payload: { func: string; auth: string[] }): void {
  const pending: PendingCreation = {
    contractId: created.contractId,
    keyIdBase64: created.keyIdBase64,
    publicKey: toBase64(created.publicKey),
    alias,
    func: payload.func,
    auth: payload.auth,
    createdAtMs: Date.now(),
  };
  try {
    storage()?.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // Storage full or blocked: recovery is unavailable, creation still works.
  }
}

export function readPending(): PendingCreation | null {
  const raw = storage()?.getItem(PENDING_KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingCreation>;
    if (
      typeof value.contractId !== "string" ||
      typeof value.keyIdBase64 !== "string" ||
      typeof value.publicKey !== "string" ||
      typeof value.alias !== "string" ||
      typeof value.func !== "string" ||
      !Array.isArray(value.auth) ||
      typeof value.createdAtMs !== "number"
    ) {
      clearPending();
      return null;
    }
    return value as PendingCreation;
  } catch {
    clearPending();
    return null;
  }
}

export function isPendingExpired(pending: PendingCreation, now = Date.now()): boolean {
  return now - pending.createdAtMs > PENDING_MAX_AGE_MS;
}

export function clearPending(): void {
  try {
    storage()?.removeItem(PENDING_KEY);
  } catch {
    // ignore
  }
}

/** The fields of `CreateWalletResult` that `confirmWalletCreation` reads. */
export function pendingAsCreated(pending: PendingCreation): CreateWalletResult {
  return {
    contractId: pending.contractId,
    keyIdBase64: pending.keyIdBase64,
    keyId: fromBase64Url(pending.keyIdBase64),
    publicKey: fromBase64(pending.publicKey),
  } as CreateWalletResult;
}

/** Ledger where the wallet's instance was created, or null when it does not exist (yet). */
async function creationLedger(kit: PasskeyKit, contractId: string): Promise<number | null> {
  const { xdr, rpc } = await import("@stellar/stellar-sdk");
  try {
    const entry = await kit.rpc.getContractData(contractId, xdr.ScVal.scvLedgerKeyContractInstance(), rpc.Durability.Persistent);
    return entry.lastModifiedLedgerSeq ?? null;
  } catch {
    return null;
  }
}

/** Hash of the successful transaction in `ledger` whose single operation is exactly `func`. */
async function findDeployHash(kit: PasskeyKit, ledger: number, func: string): Promise<string | null> {
  const { xdr, rpc } = await import("@stellar/stellar-sdk");
  let request: Parameters<typeof kit.rpc.getTransactions>[0] = { startLedger: ledger, pagination: { limit: 200 } };
  for (let page = 0; page < 10; page += 1) {
    const response = await kit.rpc.getTransactions(request);
    for (const tx of response.transactions) {
      if (tx.ledger > ledger) return null;
      if (tx.status !== rpc.Api.GetTransactionStatus.SUCCESS) continue;
      const envelope = tx.envelopeXdr;
      const inner =
        envelope.switch() === xdr.EnvelopeType.envelopeTypeTxFeeBump()
          ? envelope.feeBump().tx().innerTx().v1().tx()
          : envelope.switch() === xdr.EnvelopeType.envelopeTypeTx()
            ? envelope.v1().tx()
            : null;
      const op = inner?.operations()[0];
      if (!op || op.body().switch() !== xdr.OperationType.invokeHostFunction()) continue;
      if (op.body().invokeHostFunctionOp().hostFunction().toXDR("base64") === func) return tx.txHash;
    }
    if (response.transactions.length === 0 || !response.cursor) return null;
    request = { pagination: { cursor: response.cursor, limit: 200 } };
  }
  return null;
}

/**
 * Finishes a pending creation from the chain. Returns the creation hash when
 * the wallet exists and its deploy transaction was found, otherwise null.
 * Polls for up to `waitMs` (the deploy may still be on its way).
 */
export async function findDeployment(
  kit: PasskeyKit,
  pending: PendingCreation,
  waitMs: number,
): Promise<string | null> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    const ledger = await creationLedger(kit, pending.contractId);
    if (ledger !== null) return findDeployHash(kit, ledger, pending.func);
    if (Date.now() >= deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
