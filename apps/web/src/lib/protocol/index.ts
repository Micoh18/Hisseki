import "server-only";
import { InMemoryProtocolAdapter } from "./memory";

/**
 * La UI habla con este adaptador. El protocolo sale de `@hisseki/sdk`:
 *
 * - Por defecto, el contrato publicado en Testnet y
 *   `OpenZeppelinRelayerAdapter` si hay `CHANNELS_API_KEY`.
 * - Con `NEXT_PUBLIC_HISSEKI_CONTRACT_ID` vacío, `InMemoryMockTransport`.
 *   En ese modo no hay txHash ni ledger que se puedan abrir en stellar.expert.
 * - `sealWork` exige el challengeId de cierre. El adaptador en
 *   `sdk-forward.ts` llama la firma del PR #3 cuando el SDK ya la trae.
 *
 * El id on-chain es `canonicalWorkId(dirección G…, slug)`.
 * `/w/tucara/obra-demo-01`, `/w/@tucara/obra-demo-01` y `/w/work_demo_01`
 * resuelven a esa obra.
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
export { DEMO_WORK_ID, DEMO_WORK_ALIAS } from "./ids";
