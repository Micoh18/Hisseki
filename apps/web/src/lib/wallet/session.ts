/**
 * Public session persistence. Only the wallet address, the display alias and
 * the passkey credential id are stored. None of them is secret: the private
 * key never leaves the authenticator.
 */

export interface WalletSession {
  /** Smart-account contract address (C…) or account (G…). This is the on-chain `artist`. */
  address: string;
  alias: string;
  /** Base64url WebAuthn credential id of the passkey that signs for `address`. */
  credentialId: string;
}

const SESSION_KEY = "hisseki.wallet.session.v1";
/** address → alias, so signing back in on this device restores the chosen name. */
const ALIASES_KEY = "hisseki.wallet.aliases.v1";

const CONTRACT_ADDRESS = /^C[A-Z2-7]{55}$/;
const ACCOUNT_ADDRESS = /^G[A-Z2-7]{55}$/;
const CREDENTIAL_ID = /^[A-Za-z0-9_-]{16,1024}$/;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isSession(value: unknown): value is WalletSession {
  const session = value as Partial<WalletSession> | null;
  return (
    !!session &&
    typeof session.address === "string" &&
    (CONTRACT_ADDRESS.test(session.address) || ACCOUNT_ADDRESS.test(session.address)) &&
    typeof session.alias === "string" &&
    typeof session.credentialId === "string" &&
    CREDENTIAL_ID.test(session.credentialId)
  );
}

export function readSession(): WalletSession | null {
  const raw = storage()?.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isSession(parsed)) return null;
    return { address: parsed.address, alias: parsed.alias, credentialId: parsed.credentialId };
  } catch {
    return null;
  }
}

export function writeSession(session: WalletSession): void {
  const store = storage();
  if (!store) return;
  store.setItem(
    SESSION_KEY,
    JSON.stringify({ address: session.address, alias: session.alias, credentialId: session.credentialId }),
  );
  const aliases = readAliases();
  aliases[session.address] = session.alias;
  store.setItem(ALIASES_KEY, JSON.stringify(aliases));
}

export function clearSession(): void {
  storage()?.removeItem(SESSION_KEY);
}

function readAliases(): Record<string, string> {
  const raw = storage()?.getItem(ALIASES_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

export function knownAlias(address: string): string | undefined {
  return readAliases()[address];
}
