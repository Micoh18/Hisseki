import { createHash } from "node:crypto";
import { canonicalWorkId } from "@hisseki/sdk";
import { DEMO_ARTIST_HANDLE, DEMO_SLUG, DEMO_WORK_ID } from "./ids";
import type { ArtistRecord, StoreData, WorkRecord } from "./types";
import { NETWORK } from "./types";

/**
 * Obra demo de marca. HK-7F2A y HK-19C4 son los códigos de la ficha y de
 * la estampilla. HK-19C4 conserva el «1» del arte. No hay ledger ni txHash:
 * esta ficha no está anclada en el contrato de Testnet.
 */
export { DEMO_WORK_ID };
export const DEMO_ARTIST_ID = "artist_tucara";
export const MAREA_SLUG = "estudio-de-marea-nocturna";
export const TINTA_SLUG = "retrato-con-tinta-azul";

export const DEMO_EXPORT_HASH =
  "9f2c41d0a8e3c4b17e9a2d6f0b8c3e5a7d1f4b6c8e0a2d4f6b8c0e2ab7e41a3c";
export const DEMO_TIMELAPSE_HASH =
  "3ad07be912f4a6c8e0b2d4f6789abcde1234567890abcdef123456780c58d27e";

const SALT_M1 = "a4c1e0b27d6f8193a5c4e2b18d7096af";
const SALT_M2 = "b7e2d1c09a8f6473e5b4a1c28d7096fe";
const SALT_M3 = "c8f3e2d10b9a7584f6c5b2d39e8107af";

function hash(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

export function demoSmartAccount(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const digest = createHash("sha256").update("hisseki:tucara:secp256r1").digest();
  let body = "";
  for (let i = 0; i < 55; i++) body += alphabet[digest[i % digest.length] % alphabet.length];
  return `G${body}`;
}

export function demoArtist(now: Date): ArtistRecord {
  return {
    id: DEMO_ARTIST_ID,
    displayName: "Tucara",
    handle: DEMO_ARTIST_HANDLE,
    createdAt: new Date(now.getTime() - 12 * 86_400_000).toISOString(),
    auth: {
      method: "passkey",
      curve: "secp256r1",
      smartAccount: demoSmartAccount(),
      relayer: "hisseki-relayer",
    },
  };
}

export function buildDemoStore(now = new Date()): StoreData {
  const artist = demoArtist(now);
  const address = artist.auth.smartAccount;
  const m1At = "2026-12-08T13:42:17.000Z";
  const m2At = "2026-12-09T15:58:03.000Z";
  const m3At = "2026-12-11T21:05:42.000Z";

  const demo: WorkRecord = {
    id: DEMO_WORK_ID,
    chainId: canonicalWorkId(address, DEMO_SLUG),
    artistId: artist.id,
    demoFixture: true,
    title: "[Título de ilustración de Tucara]",
    medium: "Ilustración digital",
    status: "Sealed",
    network: NETWORK,
    createdAt: m1At,
    preview: "day",
    activeChallengeCode: null,
    challenges: [
      {
        code: "HK-7F2A",
        kind: "start",
        salt: SALT_M1,
        issuedAt: m1At,
        expiresAt: new Date(Date.parse(m1At) + 1800_000).toISOString(),
        windowSeconds: 1800,
        used: true,
      },
      {
        code: "HK-19C4",
        kind: "progress",
        salt: SALT_M2,
        issuedAt: m2At,
        expiresAt: new Date(Date.parse(m2At) + 1800_000).toISOString(),
        windowSeconds: 1800,
        used: true,
      },
    ],
    milestones: [
      {
        id: "m1_start",
        label: "Boceto / inicio",
        kind: "start",
        challenge: "HK-7F2A",
        salt: SALT_M1,
        timestamp: m1At,
        evidenceHashes: [hash("hisseki:demo:m1:canvas")],
        fileName: "captura_M1_boceto.png",
      },
      {
        id: "m2_progress",
        label: "Avance de la pieza",
        kind: "progress",
        challenge: "HK-19C4",
        salt: SALT_M2,
        timestamp: m2At,
        evidenceHashes: [hash("hisseki:demo:m2:canvas")],
        fileName: "captura_M2_avance.png",
      },
      {
        id: "m3_final",
        label: "Exportación final",
        kind: "close",
        challenge: "HK-19C4",
        salt: SALT_M3,
        timestamp: m3At,
        evidenceHashes: [DEMO_EXPORT_HASH, DEMO_TIMELAPSE_HASH],
        fileName: "exportacion_final.png",
      },
    ],
    finalExportHash: DEMO_EXPORT_HASH,
    timelapseHash: DEMO_TIMELAPSE_HASH,
    seal: {
      sealRef: "seal_tucara_obra-demo-01",
      sealedAt: m3At,
      closingChallenge: "HK-19C4",
      challengeCode: "HK-19C4",
      challengeSalt: SALT_M3,
      challengeIssuedAt: m3At,
    },
    moderation: { status: "clear" },
    timelapse: {
      durationSeconds: 400,
      markers: [
        { id: "m1", label: "M1 Inicio", seconds: 12 },
        { id: "m2", label: "M2 Avance", seconds: 167 },
        { id: "m3", label: "M3 Cierre", seconds: 391 },
      ],
    },
  };

  const marea: WorkRecord = {
    id: `${DEMO_ARTIST_HANDLE}/${MAREA_SLUG}`,
    chainId: canonicalWorkId(address, MAREA_SLUG),
    artistId: artist.id,
    title: "Estudio de marea nocturna",
    medium: "Ilustración digital",
    status: "InProcess",
    network: NETWORK,
    createdAt: new Date(now.getTime() - 2 * 86_400_000).toISOString(),
    activeChallengeCode: null,
    challenges: [],
    milestones: [],
    moderation: { status: "clear" },
    preview: "night",
  };

  const tinta: WorkRecord = {
    id: `${DEMO_ARTIST_HANDLE}/${TINTA_SLUG}`,
    chainId: canonicalWorkId(address, TINTA_SLUG),
    artistId: artist.id,
    title: "Retrato con tinta azul",
    medium: "Pintura digital",
    status: "InProcess",
    network: NETWORK,
    createdAt: new Date(now.getTime() - 3 * 3_600_000).toISOString(),
    preview: "sketch",
    activeChallengeCode: null,
    challenges: [],
    milestones: [],
    moderation: { status: "clear" },
  };

  return {
    version: 4,
    artists: [artist],
    works: [demo, marea, tinta],
    reports: [],
    credentials: [],
    sessions: [],
    pendingChallenges: [],
  };
}
