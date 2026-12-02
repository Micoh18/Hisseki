/**
 * Puerto del protocolo Hisseki, alineado 1:1 con el SDK:
 * openWork · issueChallenge · recordMilestone · sealWork · verify · sha256Hex.
 *
 * Decisiones cerradas que este tipo respeta:
 * - D1: sealWork acepta un desafío de cierre y exige hitos previos.
 * - D2: la cuenta del artista es un Passkey Smart Account (secp256r1);
 *   el relayer ancla y el artista no ve comisiones.
 * - D4: el desafío dura 1800 s por defecto, la ventana es configurable
 *   y el código es de un solo uso.
 * - D5: los códigos nuevos usan solo el alfabeto HK sin ambiguos.
 * - D6: en la cadena solo existen InProcess y Sealed. La moderación
 *   vive en la capa de app y no reescribe la evidencia.
 */

export const PROTOCOL_ID = "hisseki/v0" as const;
export const DEFAULT_CHALLENGE_WINDOW_SECONDS = 1800;
export const NETWORK = "stellar-testnet" as const;
export const DEMO_ANCHOR_LABEL = "Demo local · pendiente de anclaje en Testnet";
export const TESTNET_ANCHOR_LABEL = "Stellar Testnet";

export type TransportMode = "demo" | "testnet";

export type WorkStatus = "InProcess" | "Sealed";
export type ChallengeKind = "start" | "progress" | "close";
export type ModerationStatus = "clear" | "under_review" | "revoked" | "hidden";

export type AuthMethod = {
  method: "passkey";
  /** Curva de los Passkey Smart Accounts. COSE ES256 = -7. */
  curve: "secp256r1";
  smartAccount: string;
  relayer: "hisseki-relayer";
};

export type ArtistRecord = {
  id: string;
  displayName: string;
  handle: string;
  createdAt: string;
  auth: AuthMethod;
};

export type ArtistIdentity = {
  id: string;
  displayName: string;
  handle: string;
};

export type TxRef = {
  ledger: number;
  txHash: string;
  at: string;
};

export type ChallengeRecord = {
  code: string;
  /** Id numérico del SDK (`challengeId`). */
  challengeId?: string;
  kind: ChallengeKind;
  /** 32 hex = 16 bytes. Publicado para recomputar el código. */
  salt: string;
  /** Solo cuando la transacción está confirmada en Testnet. */
  ledger?: number;
  txHash?: string;
  issuedAt: string;
  expiresAt: string;
  windowSeconds: number;
  used: boolean;
};

export type MilestoneRecord = {
  id: string;
  label: string;
  kind: ChallengeKind;
  challenge: string;
  /** Copia del salt del desafío consumido. 32 hex. */
  salt: string;
  /** Solo con anclaje real confirmado. */
  ledger?: number;
  txHash?: string;
  timestamp: string;
  evidenceHashes: string[];
  fileName?: string;
};

export type WorkRecord = {
  /** Id amigable `handle/slug`, el que va en `/w/tucara/obra-demo-01`. */
  id: string;
  /** Id canónico on-chain `G…/slug`. */
  chainId: string;
  artistId: string;
  /** Obra de la ficha de marca. No se reescribe con el mock. */
  demoFixture?: boolean;
  title: string | null;
  medium: string;
  status: WorkStatus;
  network: typeof NETWORK;
  createdAt: string;
  milestones: MilestoneRecord[];
  challenges: ChallengeRecord[];
  activeChallengeCode: string | null;
  finalExportHash?: string;
  timelapseHash?: string;
  seal?: {
    sealRef: string;
    ledger?: number;
    txHash?: string;
    sealedAt: string;
    closingChallenge?: string;
    /** Campos del SealRecord nuevo. El SDK de main todavía no los trae. */
    challengeId?: string;
    challengeCode?: string;
    challengeSalt?: string;
    challengeIssuedLedger?: number;
    challengeIssuedAt?: string;
  };
  moderation: {
    status: ModerationStatus;
    note?: string;
  };
  /** Marcadores de reproducción. Los pone la app; no son estado de cadena. */
  timelapse?: {
    durationSeconds: number;
    markers: { id: string; label: string; seconds: number }[];
  };
  /** Variante visual de la miniatura de demo. No viaja a la cadena. */
  preview?: "day" | "night" | "sketch" | "progress";
};

export type ReportRecord = {
  id: string;
  workId: string;
  reason: string;
  detail: string;
  evidenceUrl?: string;
  email?: string;
  createdAt: string;
};

export type CredentialRecord = {
  id: string;
  artistId: string;
  publicKey: string;
  counter: number;
  transports?: string[];
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
};

export type SessionRecord = {
  token: string;
  artistId: string;
  demo: boolean;
  createdAt: string;
};

export type PendingChallenge = {
  id: string;
  artistId: string | null;
  challenge: string;
  kind: "registration" | "authentication";
  expiresAt: string;
};

export type StoreData = {
  version: 4;
  artists: ArtistRecord[];
  works: WorkRecord[];
  reports: ReportRecord[];
  credentials: CredentialRecord[];
  sessions: SessionRecord[];
  pendingChallenges: PendingChallenge[];
};

export type IssuedChallenge = {
  challenge: string;
  challengeId?: string;
  kind: ChallengeKind;
  /** 32 caracteres hex. */
  salt: string;
  expiresAt: string;
  windowSeconds: number;
  reused: boolean;
  isOnChain: boolean;
  anchorLabel: string;
  /** Presente solo si la emisión quedó confirmada en Testnet. */
  ledgerRef?: TxRef;
};

export type TimelineMilestone = {
  id: string;
  label: string;
  kind: ChallengeKind;
  challenge: string;
  salt: string;
  ledger?: number;
  txHash?: string;
  ledgerUrl?: string;
  txUrl?: string;
  timestamp: string;
  evidenceHashes: string[];
  elapsedFromPrevious?: string;
};

export type Timeline = {
  protocol: typeof PROTOCOL_ID;
  /** Id con el que se abre la ficha. Puede ser el alias amigable. */
  workId: string;
  chainId: string;
  isOnChain: boolean;
  demoFixture?: boolean;
  anchorLabel: string;
  /** Enlace a stellar.expert solo con ledger o tx real confirmado. */
  auditUrl?: string;
  status: WorkStatus;
  network: typeof NETWORK;
  title: string | null;
  medium: string;
  artist: { displayName: string; handle: string };
  process: {
    milestoneCount: number;
    ledgerCount: number;
    spanDays: number;
  };
  milestones: TimelineMilestone[];
  exportHash?: string;
  timelapseHash?: string;
  seal?: WorkRecord["seal"];
  moderation: WorkRecord["moderation"];
  timelapse?: WorkRecord["timelapse"];
  preview?: WorkRecord["preview"];
  createdAt: string;
};

export interface HissekiProtocol {
  /**
   * `artist` es el handle (o la dirección) y `slug` es local.
   * El `workId` devuelto es el alias `handle/slug`.
   * En cadena el id es `canonicalWorkId(dirección G…, slug)`.
   */
  openWork(
    artist: string,
    slug: string,
    options?: { title?: string | null; medium?: string },
  ): Promise<{ workId: string }>;

  /** `options.caller` es obligatorio: el artista dueño de la obra. */
  issueChallenge(
    workId: string,
    options: { caller: string; kind?: ChallengeKind; windowSeconds?: number },
  ): Promise<IssuedChallenge>;

  /** `options.artist` es obligatorio y tiene que coincidir con el dueño. */
  recordMilestone(
    workId: string,
    challenge: string,
    evidenceHashes: string[],
    label: string,
    options: { artist: string; fileName?: string },
  ): Promise<{ milestoneId: string; txRef: TxRef }>;

  /**
   * `options.artist` y `options.challengeId` son obligatorios.
   * El desafío de cierre tiene que estar vigente, sin usar y ser de esta obra.
   * Siempre exige al menos un hito previo.
   */
  sealWork(
    workId: string,
    exportHash: string,
    timelapseHash: string | undefined,
    options: { artist: string; challengeId: string; closingChallenge?: string },
  ): Promise<{ sealRef: string; txRef: TxRef }>;

  /** Público. Sin wallet y sin sesión. */
  verify(workId: string): Promise<Timeline | null>;

  sha256Hex(data: Uint8Array | string): Promise<string>;
}
