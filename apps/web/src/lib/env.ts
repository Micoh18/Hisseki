import type { HissekiNetwork } from "@hisseki/sdk";

/**
 * Audited Hisseki deployment on Stellar Testnet (see contracts/hisseki/README.md).
 * Override with HISSEKI_CONTRACT_ID when pointing at another deployment.
 */
const TESTNET_CONTRACT_ID = "CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA";

const NETWORKS: readonly HissekiNetwork[] = ["testnet", "mainnet", "futurenet", "local"];

export interface ChainEnv {
  network: HissekiNetwork;
  contractId: string;
  rpcUrl?: string;
  /** Any funded account. Only used as the simulation source for walletless reads. */
  sourceAccount?: string;
}

export function chainEnv(): ChainEnv {
  const raw = process.env.HISSEKI_NETWORK ?? "testnet";
  if (!NETWORKS.includes(raw as HissekiNetwork)) {
    throw new Error(`HISSEKI_NETWORK must be one of ${NETWORKS.join(", ")}`);
  }
  const network = raw as HissekiNetwork;
  const contractId = process.env.HISSEKI_CONTRACT_ID ?? (network === "testnet" ? TESTNET_CONTRACT_ID : undefined);
  if (!contractId) {
    throw new Error(`HISSEKI_CONTRACT_ID is required for network ${network}`);
  }
  return {
    network,
    contractId,
    rpcUrl: process.env.HISSEKI_RPC_URL || undefined,
    sourceAccount: process.env.HISSEKI_SOURCE_ACCOUNT || undefined,
  };
}

/** Public origin used for share links, QR codes and Open Graph. */
export function siteUrl(): string {
  const url = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return url.replace(/\/+$/, "");
}

export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

/**
 * Supabase stores the off-chain half of a work (title, captures, timelapse,
 * moderation). Returns null until the project is provisioned, so callers can
 * render on-chain data alone instead of failing.
 */
export function supabaseEnv(): SupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url, anonKey };
}
