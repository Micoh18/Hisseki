import { createHash } from "node:crypto";
import { canonicalWorkId, DEMO_ARTIST_HANDLE, DEMO_WORK_ID } from "./ids";
import type { ArtistRecord, StoreData, WorkRecord } from "./types";
import { NETWORK } from "./types";

/**
 * Obra demo precargada. Los códigos HK-7F2A y HK-19C4 son los de la
 * ficha pública y de la estampilla de marca. HK-19C4 conserva el «1»
 * del arte de la estampilla; el emisor en vivo ya no lo genera (D5).
 */
export { DEMO_WORK_ID };
export const DEMO_ARTIST_ID = "artist_tucara";
export const MAREA_WORK_ID = canonicalWorkId(DEMO_ARTIST_HANDLE, "estudio-de-marea-nocturna");
export const TINTA_WORK_ID = canonicalWorkId(DEMO_ARTIST_HANDLE, "retrato-con-tinta-azul");

const SALT_M1 = "a4c1e0b27d6f8193a5c4e2b18d7096af";
const SALT_M2 = "b7e2d1c09a8f6473e5b4a1c28d7096fe";
const SALT_M3 = "c8f3e2d10b9a7584f6c5b2d39e8107af";
const SALT_MAREA_1 = "d9a4f3e21c0b8695a7d6c3e40f9218b0";
const SALT_MAREA_2 = "e0b5a4f32d1c9706b8e7d4f510a329c1";
const SALT_TINTA = "f1c6b5a43e2d0817c9f8e5a621b430d2";

export const DEMO_EXPORT_HASH =
  "9f2c41d0a8e3c4b17e9a2d6f0b8c3e5a7d1f4b6c8e0a2d4f6b8c0e2ab7e41a3c";
export const DEMO_TIMELAPSE_HASH =
  "3ad07be912f4a6c8e0b2d4f6789abcde1234567890abcdef123456780c58d27e";

function tx(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

function smartAccount(seed: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const digest = createHash("sha256").update(seed).digest();
  let body = "";
  for (let i = 0; i < 55; i++) body += alphabet[digest[i % digest.length] % alphabet.length];
  return `G${body}`;
}

export function demoArtist(now: Date): ArtistRecord {
  return {
    id: DEMO_ARTIST_ID,
    displayName: "Tucara",
    handle: "tucara",
    createdAt: new Date(now.getTime() - 12 * 86_400_000).toISOString(),
    auth: {
      method: "passkey",
      curve: "secp256r1",
      smartAccount: smartAccount("hisseki:tucara:secp256r1"),
      relayer: "hisseki-relayer",
    },
  };
}

export function buildDemoStore(now = new Date()): StoreData {
  if (DEMO_EXPORT_HASH.length !== 64 || DEMO_TIMELAPSE_HASH.length !== 64) {
    throw new Error("Las huellas de la obra demo deben ser SHA-256 hex de 64 caracteres.");
  }

  const artist = demoArtist(now);
  const m1At = "2026-12-08T13:42:17.000Z";
  const m2At = "2026-12-09T15:58:03.000Z";
  const m3At = "2026-12-11T21:05:42.000Z";

  const demo: WorkRecord = {
    id: DEMO_WORK_ID,
    artistId: artist.id,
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
        salt: SALT_M1,
        kind: "start",
        ledger: 54829102,
        txHash: tx("hisseki:demo:m1"),
        issuedAt: m1At,
        expiresAt: new Date(Date.parse(m1At) + 1800_000).toISOString(),
        windowSeconds: 1800,
        used: true,
      },
      {
        code: "HK-19C4",
        salt: SALT_M2,
        kind: "progress",
        ledger: 54847810,
        txHash: tx("hisseki:demo:m2"),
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
        ledger: 54829102,
        txHash: tx("hisseki:demo:m1:anchor"),
        timestamp: m1At,
        evidenceHashes: [tx("hisseki:demo:m1:canvas")],
        fileName: "captura_M1_boceto.png",
      },
      {
        id: "m2_progress",
        label: "Avance de la pieza",
        kind: "progress",
        challenge: "HK-19C4",
        salt: SALT_M2,
        ledger: 54847810,
        txHash: tx("hisseki:demo:m2:anchor"),
        timestamp: m2At,
        evidenceHashes: [tx("hisseki:demo:m2:canvas")],
        fileName: "captura_M2_avance.png",
      },
      {
        id: "m3_final",
        label: "Exportación final",
        kind: "close",
        challenge: "HK-19C4",
        salt: SALT_M3,
        ledger: 54899412,
        txHash: tx("hisseki:demo:m3:anchor"),
        timestamp: m3At,
        evidenceHashes: [DEMO_EXPORT_HASH, DEMO_TIMELAPSE_HASH],
        fileName: "exportacion_final.png",
      },
    ],
    finalExportHash: DEMO_EXPORT_HASH,
    timelapseHash: DEMO_TIMELAPSE_HASH,
    seal: {
      sealRef: "seal_tucara_obra-demo-01",
      ledger: 54899412,
      txHash: tx("hisseki:demo:seal"),
      sealedAt: m3At,
      closingChallenge: "HK-19C4",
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

  const threeHoursAgo = new Date(now.getTime() - 3 * 3_600_000).toISOString();
  const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000).toISOString();
  const marea: WorkRecord = {
    id: MAREA_WORK_ID,
    artistId: artist.id,
    title: "Estudio de marea nocturna",
    medium: "Ilustración digital",
    status: "InProcess",
    network: NETWORK,
    createdAt: twoDaysAgo,
    activeChallengeCode: null,
    challenges: [
      {
        code: "HK-4K7M",
        salt: SALT_MAREA_1,
        kind: "start",
        ledger: 54880011,
        txHash: tx("hisseki:marea:m1"),
        issuedAt: twoDaysAgo,
        expiresAt: new Date(Date.parse(twoDaysAgo) + 1800_000).toISOString(),
        windowSeconds: 1800,
        used: true,
      },
      {
        code: "HK-P3NQ",
        salt: SALT_MAREA_2,
        kind: "progress",
        ledger: 54880140,
        txHash: tx("hisseki:marea:m2"),
        issuedAt: threeHoursAgo,
        expiresAt: new Date(Date.parse(threeHoursAgo) + 1800_000).toISOString(),
        windowSeconds: 1800,
        used: true,
      },
    ],
    milestones: [
      {
        id: "marea_m1",
        label: "Boceto / inicio",
        kind: "start",
        challenge: "HK-4K7M",
        salt: SALT_MAREA_1,
        ledger: 54880011,
        txHash: tx("hisseki:marea:m1:anchor"),
        timestamp: twoDaysAgo,
        evidenceHashes: [tx("hisseki:marea:m1:canvas")],
        fileName: "marea_boceto.png",
      },
      {
        id: "marea_m2",
        label: "Avance de la pieza",
        kind: "progress",
        challenge: "HK-P3NQ",
        salt: SALT_MAREA_2,
        ledger: 54880140,
        txHash: tx("hisseki:marea:m2:anchor"),
        timestamp: threeHoursAgo,
        evidenceHashes: [tx("hisseki:marea:m2:canvas")],
        fileName: "marea_avance.png",
      },
    ],
    moderation: { status: "clear" },
    preview: "night",
  };

  const startOfLocalMorning = new Date(now);
  startOfLocalMorning.setUTCHours(12, 12, 0, 0);
  const tintaStart = startOfLocalMorning.toISOString();
  const tinta: WorkRecord = {
    id: TINTA_WORK_ID,
    artistId: artist.id,
    title: "Retrato con tinta azul",
    medium: "Pintura digital",
    status: "InProcess",
    network: NETWORK,
    createdAt: tintaStart,
    preview: "sketch",
    activeChallengeCode: null,
    challenges: [
      {
        code: "HK-8R2C",
        salt: SALT_TINTA,
        kind: "start",
        ledger: 54881002,
        txHash: tx("hisseki:tinta:m1"),
        issuedAt: tintaStart,
        expiresAt: new Date(Date.parse(tintaStart) + 1800_000).toISOString(),
        windowSeconds: 1800,
        used: true,
      },
    ],
    milestones: [
      {
        id: "tinta_m1",
        label: "Boceto / inicio",
        kind: "start",
        challenge: "HK-8R2C",
        salt: SALT_TINTA,
        ledger: 54881002,
        txHash: tx("hisseki:tinta:m1:anchor"),
        timestamp: tintaStart,
        evidenceHashes: [tx("hisseki:tinta:m1:canvas")],
        fileName: "tinta_boceto.png",
      },
    ],
    moderation: { status: "clear" },
  };

  return {
    version: 2,
    ledgerCursor: 54882000,
    challengeNonce: 1,
    artists: [artist],
    works: [demo, marea, tinta],
    reports: [],
    credentials: [],
    sessions: [],
    pendingChallenges: [],
  };
}
