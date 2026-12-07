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

export interface DemoEnv {
  /** Canonical id of the work shown on the landing and on /compare. */
  work: { artist: string; slug: string } | null;
  /** AI-generated comparison image (public path or URL) supplied by the team. */
  aiImage: string | null;
  /** Optional override for the real artwork; otherwise the work's sealed final export is used. */
  artworkImage: string | null;
}

/**
 * Demo Day configuration. Everything is optional: missing values make the
 * landing hide its demo links and /compare render a "not configured" state.
 */
export function demoEnv(): DemoEnv {
  const raw = process.env.NEXT_PUBLIC_DEMO_WORK?.trim() ?? "";
  const match = /^([GC][A-Z2-7]{55})\/([^/?#\s]+)$/.exec(raw);
  return {
    work: match ? { artist: match[1]!, slug: match[2]! } : null,
    aiImage: process.env.NEXT_PUBLIC_DEMO_AI_IMAGE?.trim() || null,
    artworkImage: process.env.NEXT_PUBLIC_DEMO_ARTWORK_IMAGE?.trim() || null,
  };
}
