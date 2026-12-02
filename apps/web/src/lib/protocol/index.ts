import "server-only";
import { InMemoryProtocolAdapter } from "./memory";

/**
 * Punto único de enchufe del protocolo.
 *
 * Hoy resuelve al adaptador en memoria (Stellar Testnet simulado,
 * persistido en el servidor, obra demo `tucara/obra-demo-01` precargada).
 * `/w/work_demo_01` sigue resolviendo esa misma obra.
 *
 * Cuando `@hisseki/sdk` esté en el monorepo, este archivo es el único
 * que cambia. Las firmas ya coinciden con el cliente:
 *
 *   openWork(artist, slug, options?)
 *   issueChallenge(workId, { caller })
 *   recordMilestone(workId, challenge, hashes, label, { artist })
 *   sealWork(workId, exportHash, timelapseHash, { artist })
 *   verify(workId)   // workId = canonicalWorkId(artist, slug)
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
export { canonicalWorkId, DEMO_WORK_ID, DEMO_WORK_ALIAS, resolveWorkId } from "./ids";
export { deriveChallengeCode } from "./challenge-code";
