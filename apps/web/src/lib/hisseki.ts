import {
  HissekiClient,
  HissekiProtocolError,
  canonicalWorkId,
  isCanonicalWorkId,
  type HissekiNetwork,
  type VerificationTimeline,
} from "@hisseki/sdk";
import { chainEnv } from "./env";

/** Stellar account (G…) or contract (C…) strkey. Checksums are validated by the RPC. */
const ADDRESS_RE = /^[GC][A-Z2-7]{55}$/;

let client: HissekiClient | undefined;

function readClient(): HissekiClient {
  if (!client) {
    const env = chainEnv();
    client = new HissekiClient({
      contractId: env.contractId,
      network: env.network,
      rpcUrl: env.rpcUrl,
      sourceAccount: env.sourceAccount,
    });
  }
  return client;
}

export type WorkLookup =
  | { kind: "found"; timeline: VerificationTimeline }
  | { kind: "not_found" }
  | { kind: "invalid" };

/**
 * Walletless read of a work's on-chain record. `artist/slug` is the canonical
 * id the contract stores; the public route splits it into two segments.
 */
export async function lookupWork(artist: string, slug: string): Promise<WorkLookup> {
  if (!ADDRESS_RE.test(artist)) return { kind: "invalid" };
  let workId: string;
  try {
    workId = canonicalWorkId(artist, slug);
  } catch {
    return { kind: "invalid" };
  }
  if (!isCanonicalWorkId(workId)) return { kind: "invalid" };

  try {
    const timeline = await readClient().verify(workId);
    return { kind: "found", timeline };
  } catch (error) {
    if (error instanceof HissekiProtocolError && error.code === "WorkNotFound") {
      return { kind: "not_found" };
    }
    throw error;
  }
}

const EXPLORER_SLUG: Record<HissekiNetwork, string | null> = {
  testnet: "testnet",
  mainnet: "public",
  futurenet: "futurenet",
  local: null,
};

export function ledgerUrl(network: HissekiNetwork, ledger: number): string | null {
  const slug = EXPLORER_SLUG[network];
  return slug ? `https://stellar.expert/explorer/${slug}/ledger/${ledger}` : null;
}

export function networkLabel(network: HissekiNetwork): string {
  switch (network) {
    case "mainnet":
      return "Stellar Mainnet";
    case "testnet":
      return "Stellar Testnet";
    case "futurenet":
      return "Stellar Futurenet";
    case "local":
      return "Local Stellar network";
  }
}
