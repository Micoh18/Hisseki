import "server-only";
import { InMemoryProtocolAdapter } from "./memory";

/**
 * Punto único de enchufe del protocolo.
 *
 * Hoy resuelve al adaptador en memoria (Stellar Testnet simulado,
 * persistido en el servidor, obra demo `work_demo_01` precargada).
 *
 * Cuando `@hisseki/sdk` esté en el monorepo, este archivo es el único
 * que cambia:
 *
 *   import { Hisseki } from "@hisseki/sdk";
 *   export const protocol = new Hisseki({
 *     network: "testnet",
 *     relayer: process.env.HISSEKI_RELAYER_URL,
 *   });
 *
 * La UI llama openWork, issueChallenge, recordMilestone, sealWork,
 * verify y sha256Hex. No conoce el transporte.
 */
const globalForProtocol = globalThis as unknown as {
  __hissekiProtocol?: InMemoryProtocolAdapter;
};

export function getProtocol(): InMemoryProtocolAdapter {
  if (!globalForProtocol.__hissekiProtocol) {
    globalForProtocol.__hissekiProtocol = new InMemoryProtocolAdapter();
  }
  return globalForProtocol.__hissekiProtocol;
}

export const protocol = getProtocol();

export type { HissekiProtocol, Timeline, WorkRecord, ArtistRecord } from "./types";
export { ProtocolError, isProtocolError } from "./errors";
export { sha256Hex } from "./sha256";
export { DEMO_WORK_ID } from "./demo";
