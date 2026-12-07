import { networkDefaults, type HissekiNetwork } from "@hisseki/sdk";

/**
 * Public wallet configuration. Safe for the browser: every value here is
 * inlined at build time from `NEXT_PUBLIC_*` variables, and none is secret.
 */

const TESTNET_CONTRACT_ID = "CDRTWLTRSNLIOWHD6CG4HMTFS2JXJ7GW4BZETJ6TLFDNYGC4API5PUHA";

/**
 * Canonical passkey-kit smart-wallet WASM (passkey-kit 0.20.1, uploaded to
 * testnet and mainnet on 2026-09-01; see stellar/passkey-kit
 * docs/deployments-2026-09-01.md).
 */
export const CANONICAL_WALLET_WASM_HASH = "97ce047884106b1c6c3bb40b8973cc48db1c4dad95c9e20462bf2c701daa764e";

/** Shown in the OS passkey prompt next to the account name. */
export const PASSKEY_APP_NAME = "Hisseki";

/** Same-origin route that submits prepared calls with the server's relayer key. */
export const RELAY_PATH = "/api/relay";

const NETWORKS: readonly HissekiNetwork[] = ["testnet", "mainnet", "futurenet", "local"];

export interface WalletConfig {
  network: HissekiNetwork;
  contractId: string;
  rpcUrl: string;
  networkPassphrase: string;
  walletWasmHash: string;
}

export function walletConfig(): WalletConfig {
  const raw = process.env.NEXT_PUBLIC_HISSEKI_NETWORK || "testnet";
  if (!NETWORKS.includes(raw as HissekiNetwork)) {
    throw new Error(`NEXT_PUBLIC_HISSEKI_NETWORK must be one of ${NETWORKS.join(", ")}`);
  }
  const network = raw as HissekiNetwork;
  const contractId =
    process.env.NEXT_PUBLIC_HISSEKI_CONTRACT_ID || (network === "testnet" ? TESTNET_CONTRACT_ID : undefined);
  if (!contractId) {
    throw new Error(`NEXT_PUBLIC_HISSEKI_CONTRACT_ID is required for network ${network}`);
  }
  const defaults = networkDefaults(network);
  return {
    network,
    contractId,
    rpcUrl: process.env.NEXT_PUBLIC_HISSEKI_RPC_URL || defaults.rpcUrl,
    networkPassphrase: defaults.passphrase,
    walletWasmHash: (process.env.NEXT_PUBLIC_PASSKEY_WALLET_WASM_HASH || CANONICAL_WALLET_WASM_HASH).toLowerCase(),
  };
}
