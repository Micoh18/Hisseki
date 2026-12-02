import "server-only";
import {
  HissekiClient,
  HissekiProtocolError,
  InMemoryMockTransport,
  OpenZeppelinRelayerAdapter,
  canonicalWorkId,
  sha256Hex,
} from "@hisseki/sdk";
import type { HissekiNetwork } from "@hisseki/sdk";
import { ProtocolError } from "./errors";
import { TESTNET_CHALLENGE_TTL_SECS, TESTNET_CONTRACT_ID } from "./testnet";
import type { TransportMode } from "./types";

export const DEMO_ANCHOR = "Demo local · pendiente de anclaje en Testnet";
export const TESTNET_ANCHOR = "Stellar Testnet";

export type HissekiRuntime = {
  mode: TransportMode;
  /** True solo con Contract ID. El mock nunca cuenta como cadena. */
  onChain: boolean;
  /** Hay clave de Channels. El valor no sale de este proceso. */
  hasRelayer: boolean;
  client: HissekiClient;
  mock?: InMemoryMockTransport;
  contractId?: string;
};

type Cache = { key: string; runtime: HissekiRuntime; seeded: boolean };

const globalForRuntime = globalThis as unknown as { __hissekiRuntime?: Cache };

function env() {
  const raw = process.env.NEXT_PUBLIC_HISSEKI_CONTRACT_ID;
  // Cadena vacía explícita: demo local. Si la variable no está, el contrato publicado.
  const contractId = raw === undefined ? TESTNET_CONTRACT_ID : raw.trim();
  const network = (process.env.NEXT_PUBLIC_STELLAR_NETWORK?.trim() || "testnet") as HissekiNetwork;
  const rpcUrl = process.env.NEXT_PUBLIC_STELLAR_RPC_URL?.trim() || undefined;
  const apiKey = process.env.CHANNELS_API_KEY?.trim() ?? "";
  const baseUrl = process.env.CHANNELS_BASE_URL?.trim() || "https://channels.openzeppelin.com/testnet";
  return { contractId, network, rpcUrl, apiKey, baseUrl };
}

/**
 * Por defecto, el contrato publicado en Stellar Testnet.
 * `NEXT_PUBLIC_HISSEKI_CONTRACT_ID=` (vacío) deja el mock local.
 * La clave de OpenZeppelin Channels se lee solo en el servidor.
 */
export function getHissekiRuntime(): HissekiRuntime {
  const config = env();
  const key = `${config.contractId}|${config.network}|${config.rpcUrl ?? ""}|${config.baseUrl}|${config.apiKey ? "relayer" : "none"}`;
  const cached = globalForRuntime.__hissekiRuntime;
  if (cached && cached.key === key) return cached.runtime;

  if (config.contractId) {
    const relayer = config.apiKey
      ? new OpenZeppelinRelayerAdapter({ apiKey: config.apiKey, baseUrl: config.baseUrl })
      : undefined;
    const runtime: HissekiRuntime = {
      mode: "testnet",
      onChain: true,
      hasRelayer: Boolean(config.apiKey),
      contractId: config.contractId,
      client: new HissekiClient({
        contractId: config.contractId,
        network: config.network === "mainnet" || config.network === "futurenet" || config.network === "local" ? config.network : "testnet",
        rpcUrl: config.rpcUrl,
        relayer,
      }),
    };
    globalForRuntime.__hissekiRuntime = { key, runtime, seeded: true };
    return runtime;
  }

  const mock = new InMemoryMockTransport({ network: "testnet", challengeTtlSecs: TESTNET_CHALLENGE_TTL_SECS });
  const runtime: HissekiRuntime = {
    mode: "demo",
    onChain: false,
    hasRelayer: false,
    mock,
    client: new HissekiClient({ transport: mock }),
  };
  globalForRuntime.__hissekiRuntime = { key, runtime, seeded: false };
  return runtime;
}

export function runtimeNeedsSeed(): boolean {
  const cached = globalForRuntime.__hissekiRuntime;
  return Boolean(cached && !cached.seeded && cached.runtime.mode === "demo");
}

export function markRuntimeSeeded(): void {
  const cached = globalForRuntime.__hissekiRuntime;
  if (cached) cached.seeded = true;
}

export function chainWorkId(artistAddress: string, slug: string): string {
  try {
    return canonicalWorkId(artistAddress, slug);
  } catch (error) {
    throw mapSdkError(error);
  }
}

export async function contentHash(seed: string): Promise<string> {
  return sha256Hex(seed);
}

export function mediumSymbol(label: string): string {
  const known: Record<string, string> = {
    "ilustración digital": "digital",
    "ilustracion digital": "digital",
    "pintura digital": "painting",
  };
  const mapped = known[label.trim().toLowerCase()];
  if (mapped) return mapped;
  const symbol = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return symbol || "digital";
}

const MESSAGES: Partial<Record<HissekiProtocolError["code"], string>> = {
  WorkAlreadyExists: "Ese nombre de obra ya está usado.",
  WorkNotFound: "No encontramos esta obra.",
  WorkAlreadySealed: "Una obra sellada no se modifica. Puedes abrir otra.",
  Unauthorized: "Solo quien creó la obra puede anclar este paso.",
  ChallengeNotFound: "Ese código no corresponde a esta obra. Pide otro.",
  ChallengeExpired: "Venció. Pide otro, es inmediato.",
  NoMilestones: "Antes de sellar registra al menos el hito de inicio.",
  MilestoneTooSoon: "Falta esperar el intervalo mínimo entre hitos.",
  InvalidInput: "El protocolo rechazó este paso. Revisa el archivo y el código.",
};

export function mapSdkError(error: unknown): ProtocolError {
  if (error instanceof ProtocolError) return error;
  if (error instanceof HissekiProtocolError) {
    if (error.message.includes("RelayerAdapter is required")) {
      return new ProtocolError(
        "NO_RELAYER",
        "Falta CHANNELS_API_KEY para anclar en Testnet sin que el artista pague fees.",
      );
    }
    return new ProtocolError(error.code, MESSAGES[error.code] ?? "No se pudo anclar este paso.");
  }
  if (error instanceof Error && error.message) {
    return new ProtocolError("PROTOCOL", "No se pudo hablar con el protocolo. Intenta de nuevo.");
  }
  return new ProtocolError("PROTOCOL", "No se pudo hablar con el protocolo. Intenta de nuevo.");
}

export function explorerLedgerUrl(ledger: number): string {
  return `https://stellar.expert/explorer/testnet/ledger/${ledger}`;
}

export function explorerTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function isRealTxHash(value: string | undefined): value is string {
  return Boolean(value && /^[0-9a-fA-F]{64}$/.test(value));
}
