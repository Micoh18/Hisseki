import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { assertLiveChallengeCode } from "./alphabet";
import { deriveChallengeCode, HISSEKI_CONTRACT_ID, saltToHex } from "./challenge-code";
import { ProtocolError } from "./errors";
import { canonicalWorkId, resolveWorkId } from "./ids";
import { loadStore, saveStore } from "./persistence";
import { isSha256Hex, sha256HexSync } from "./sha256";
import { elapsedLabel, spanDaysInclusive } from "./stellar";
import {
  DEFAULT_CHALLENGE_WINDOW_SECONDS,
  NETWORK,
  type ArtistRecord,
  type ChallengeKind,
  type ChallengeRecord,
  type CredentialRecord,
  type HissekiProtocol,
  type IssuedChallenge,
  type PendingChallenge,
  type ReportRecord,
  type SessionRecord,
  type StoreData,
  type Timeline,
  type TxRef,
  type WorkRecord,
} from "./types";

const RELAYER = "hisseki-relayer" as const;

function smartAccount(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = randomBytes(55);
  let body = "";
  for (let i = 0; i < 55; i++) body += alphabet[bytes[i] % alphabet.length];
  return `G${body}`;
}

function stampTx(store: StoreData, purpose: string): TxRef {
  store.ledgerCursor += 1;
  return {
    ledger: store.ledgerCursor,
    txHash: sha256HexSync(`hisseki:${purpose}:${store.ledgerCursor}:${Date.now()}`),
    at: new Date().toISOString(),
  };
}

function usedCodes(store: StoreData): Set<string> {
  const codes = new Set<string>();
  for (const work of store.works) {
    for (const challenge of work.challenges) codes.add(challenge.code);
  }
  return codes;
}

function issueDerivedCode(
  store: StoreData,
  workId: string,
  ledger: number,
  atIso: string,
): { code: string; salt: string } {
  const taken = usedCodes(store);
  for (let attempt = 0; attempt < 8; attempt++) {
    const salt = randomBytes(16);
    const nonce = store.challengeNonce;
    store.challengeNonce += 1;
    const code = deriveChallengeCode({
      workId,
      ledgerSequence: ledger,
      ledgerTimestamp: Math.floor(Date.parse(atIso) / 1000),
      nonce,
      salt,
      contractAddress: HISSEKI_CONTRACT_ID,
    });
    assertLiveChallengeCode(code);
    if (!taken.has(code)) return { code, salt: saltToHex(salt) };
  }
  throw new ProtocolError("CHALLENGE_SPACE", "No pudimos emitir un código nuevo. Intenta de nuevo.");
}

function ownerHandle(store: StoreData, work: WorkRecord): string {
  const artist = store.artists.find((item) => item.id === work.artistId);
  if (!artist) throw new ProtocolError("NO_ARTIST", "No encontramos a quien creó esta obra.");
  return artist.handle;
}

function assertActor(store: StoreData, work: WorkRecord, actor: string | undefined, label: "caller" | "artist"): void {
  if (!actor?.trim()) {
    throw new ProtocolError(
      "UNAUTHORIZED",
      label === "caller"
        ? "Falta options.caller para emitir el desafío."
        : "Falta options.artist para anclar este paso.",
    );
  }
  const handle = ownerHandle(store, work);
  if (actor !== handle && actor !== work.artistId) {
    throw new ProtocolError("UNAUTHORIZED", "Solo quien creó la obra puede anclar este paso.");
  }
}

function requireWork(store: StoreData, workId: string): WorkRecord {
  const resolved = resolveWorkId(workId);
  const work = store.works.find((item) => item.id === resolved);
  if (!work) throw new ProtocolError("NOT_FOUND", "No encontramos esta obra.");
  return work;
}

function assertOpen(work: WorkRecord): void {
  if (work.status === "Sealed") {
    throw new ProtocolError("SEALED", "Una obra sellada no se modifica. Puedes abrir otra.");
  }
}

function hashesOk(hashes: string[]): void {
  if (hashes.length === 0 || hashes.some((hash) => !isSha256Hex(hash))) {
    throw new ProtocolError("BAD_HASH", "La huella del archivo no es válida. Vuelve a elegir el archivo.");
  }
}

function inferKind(work: WorkRecord, requested?: ChallengeKind): ChallengeKind {
  if (requested) return requested;
  if (work.milestones.length === 0) return "start";
  return "progress";
}

function activeChallenge(work: WorkRecord): ChallengeRecord | null {
  if (!work.activeChallengeCode) return null;
  return work.challenges.find((item) => item.code === work.activeChallengeCode) ?? null;
}

function toTimeline(store: StoreData, work: WorkRecord): Timeline | null {
  if (work.moderation.status === "hidden") return null;
  if (work.status === "InProcess" && work.milestones.length === 0) return null;
  const artist = store.artists.find((item) => item.id === work.artistId);
  if (!artist) return null;

  const milestones = work.milestones.map((milestone, index) => {
    const previous = work.milestones[index - 1];
    return {
      id: milestone.id,
      label: milestone.label,
      kind: milestone.kind,
      challenge: milestone.challenge,
      salt: milestone.salt,
      ledger: milestone.ledger,
      txHash: milestone.txHash,
      timestamp: milestone.timestamp,
      evidenceHashes: milestone.evidenceHashes,
      elapsedFromPrevious: previous
        ? elapsedLabel(previous.timestamp, milestone.timestamp)
        : undefined,
    };
  });

  const ledgers = new Set<number>(milestones.map((milestone) => milestone.ledger));
  if (work.seal) ledgers.add(work.seal.ledger);

  return {
    protocol: "hisseki/v0",
    workId: work.id,
    status: work.status,
    network: work.network,
    title: work.title,
    medium: work.medium,
    artist: { displayName: artist.displayName, handle: artist.handle },
    process: {
      milestoneCount: milestones.length,
      ledgerCount: ledgers.size,
      spanDays: spanDaysInclusive(milestones.map((milestone) => milestone.timestamp)),
    },
    milestones,
    exportHash: work.finalExportHash,
    timelapseHash: work.timelapseHash,
    seal: work.seal,
    moderation: work.moderation,
    timelapse: work.timelapse,
    preview: work.preview,
    createdAt: work.createdAt,
  };
}

/**
 * Adaptador local. Persiste en disco del servidor y simula el anclaje
 * en Stellar Testnet: cada hito recibe ledger y transacción propios.
 * El relayer cubre el fee; la respuesta nunca lo expone.
 *
 * Para enchufar `@hisseki/sdk`, sustituye este adaptador en `index.ts`.
 */
export class InMemoryProtocolAdapter implements HissekiProtocol {
  private queue: Promise<unknown> = Promise.resolve();

  private async mutate<T>(fn: (store: StoreData) => T): Promise<T> {
    const run = this.queue.then(() => {
      const store = loadStore();
      const result = fn(store);
      saveStore(store);
      return result;
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async read<T>(fn: (store: StoreData) => T): Promise<T> {
    const run = this.queue.then(() => fn(loadStore()));
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async sha256Hex(data: Uint8Array | string): Promise<string> {
    return sha256HexSync(data);
  }

  async openWork(
    artist: string,
    slug: string,
    options?: { title?: string | null; medium?: string },
  ): Promise<{ workId: string }> {
    return this.mutate((store) => {
      const key = artist.trim().replace(/^@/, "").toLowerCase();
      const owner = store.artists.find((item) => item.handle === key || item.id === artist);
      if (!owner) throw new ProtocolError("NO_ARTIST", "Entra de nuevo para abrir una obra.");
      let id = canonicalWorkId(owner.handle, slug.trim());
      if (store.works.some((item) => item.id === id)) {
        const suffix = randomBytes(2).toString("hex");
        const base = slug.trim().replace(/-+$/g, "").slice(0, 40);
        id = canonicalWorkId(owner.handle, `${base}-${suffix}`);
      }
      const work: WorkRecord = {
        id,
        artistId: owner.id,
        title: options?.title?.trim() ? options.title.trim() : null,
        medium: options?.medium?.trim() || "Ilustración digital",
        status: "InProcess",
        network: NETWORK,
        createdAt: new Date().toISOString(),
        milestones: [],
        challenges: [],
        activeChallengeCode: null,
        moderation: { status: "clear" },
        preview: "sketch",
      };
      store.works.unshift(work);
      return { workId: id };
    });
  }

  async issueChallenge(
    workId: string,
    options: { caller: string; kind?: ChallengeKind; windowSeconds?: number },
  ): Promise<IssuedChallenge> {
    return this.mutate((store) => {
      const work = requireWork(store, workId);
      assertActor(store, work, options?.caller, "caller");
      assertOpen(work);
      const windowSeconds = options?.windowSeconds ?? DEFAULT_CHALLENGE_WINDOW_SECONDS;
      if (!Number.isFinite(windowSeconds) || windowSeconds < 60 || windowSeconds > 7_200) {
        throw new ProtocolError("BAD_WINDOW", "La ventana del desafío tiene que quedar entre 1 minuto y 2 horas.");
      }

      const current = activeChallenge(work);
      if (current && !current.used && Date.parse(current.expiresAt) > Date.now()) {
        return {
          challenge: current.code,
          kind: current.kind,
          salt: current.salt,
          ledgerRef: { ledger: current.ledger, txHash: current.txHash, at: current.issuedAt },
          expiresAt: current.expiresAt,
          windowSeconds: current.windowSeconds,
          reused: true,
        };
      }

      const kind = inferKind(work, options?.kind);
      const tx = stampTx(store, `challenge:${work.id}`);
      const derived = issueDerivedCode(store, work.id, tx.ledger, tx.at);
      const issuedAt = tx.at;
      const expiresAt = new Date(Date.parse(issuedAt) + windowSeconds * 1000).toISOString();
      const challenge: ChallengeRecord = {
        code: derived.code,
        kind,
        salt: derived.salt,
        ledger: tx.ledger,
        txHash: tx.txHash,
        issuedAt,
        expiresAt,
        windowSeconds,
        used: false,
      };
      work.challenges.push(challenge);
      work.activeChallengeCode = derived.code;
      return {
        challenge: derived.code,
        kind,
        salt: derived.salt,
        ledgerRef: tx,
        expiresAt,
        windowSeconds,
        reused: false,
      };
    });
  }

  async recordMilestone(
    workId: string,
    challenge: string,
    evidenceHashes: string[],
    label: string,
    options: { artist: string; fileName?: string },
  ): Promise<{ milestoneId: string; txRef: TxRef }> {
    return this.mutate((store) => {
      const work = requireWork(store, workId);
      assertActor(store, work, options?.artist, "artist");
      assertOpen(work);
      hashesOk(evidenceHashes);
      const cleanLabel = label.trim();
      if (!cleanLabel) throw new ProtocolError("BAD_LABEL", "El hito necesita un nombre.");

      const issued = work.challenges.find((item) => item.code === challenge);
      if (!issued) {
        throw new ProtocolError("CHALLENGE_MISMATCH", "Ese código no corresponde a esta obra.");
      }
      if (issued.used) {
        throw new ProtocolError("CHALLENGE_USED", "Ese código ya se usó. Pide otro.");
      }
      if (Date.parse(issued.expiresAt) <= Date.now()) {
        work.activeChallengeCode = work.activeChallengeCode === issued.code ? null : work.activeChallengeCode;
        throw new ProtocolError("CHALLENGE_EXPIRED", "Venció. Pide otro, es inmediato.");
      }

      const tx = stampTx(store, `milestone:${work.id}:${challenge}`);
      const milestoneId = `ms_${randomBytes(4).toString("hex")}`;
      issued.used = true;
      if (work.activeChallengeCode === issued.code) work.activeChallengeCode = null;
      work.milestones.push({
        id: milestoneId,
        label: cleanLabel,
        kind: issued.kind,
        challenge: issued.code,
        salt: issued.salt,
        ledger: tx.ledger,
        txHash: tx.txHash,
        timestamp: tx.at,
        evidenceHashes,
        fileName: options.fileName,
      });
      return { milestoneId, txRef: tx };
    });
  }

  async sealWork(
    workId: string,
    exportHash: string,
    timelapseHash: string | undefined,
    options: { artist: string; closingChallenge?: string },
  ): Promise<{ sealRef: string; txRef: TxRef }> {
    return this.mutate((store) => {
      const work = requireWork(store, workId);
      assertActor(store, work, options?.artist, "artist");
      assertOpen(work);
      const closingChallenge = options?.closingChallenge;
      if (!isSha256Hex(exportHash)) {
        throw new ProtocolError("BAD_HASH", "La huella de la exportación no es válida.");
      }
      if (timelapseHash && !isSha256Hex(timelapseHash)) {
        throw new ProtocolError("BAD_HASH", "La huella del timelapse no es válida.");
      }
      if (work.milestones.length < 1) {
        throw new ProtocolError(
          "MISSING_MILESTONES",
          "Antes de sellar registra al menos el hito de inicio.",
        );
      }

      let closeCode: string | undefined;
      if (closingChallenge) {
        const issued = work.challenges.find((item) => item.code === closingChallenge);
        if (!issued || issued.kind !== "close") {
          throw new ProtocolError(
            "CHALLENGE_MISMATCH",
            "El desafío de cierre no corresponde a esta obra.",
          );
        }
        if (!issued.used) {
          if (Date.parse(issued.expiresAt) <= Date.now()) {
            throw new ProtocolError("CHALLENGE_EXPIRED", "El desafío de cierre venció. Pide otro.");
          }
          const evidence = [exportHash, ...(timelapseHash ? [timelapseHash] : [])];
          const anchor = stampTx(store, `close:${work.id}:${issued.code}`);
          issued.used = true;
          if (work.activeChallengeCode === issued.code) work.activeChallengeCode = null;
          work.milestones.push({
            id: `ms_${randomBytes(4).toString("hex")}`,
            label: "Exportación final",
            kind: "close",
            challenge: issued.code,
            salt: issued.salt,
            ledger: anchor.ledger,
            txHash: anchor.txHash,
            timestamp: anchor.at,
            evidenceHashes: evidence,
            fileName: "exportacion_final",
          });
        }
        closeCode = issued.code;
      }

      const tx = stampTx(store, `seal:${work.id}`);
      const sealRef = `seal_${work.id.replaceAll("/", "_")}`;
      work.status = "Sealed";
      work.finalExportHash = exportHash;
      if (timelapseHash) work.timelapseHash = timelapseHash;
      work.seal = {
        sealRef,
        ledger: tx.ledger,
        txHash: tx.txHash,
        sealedAt: tx.at,
        closingChallenge: closeCode,
      };
      if (!work.timelapse) {
        const duration = 400;
        work.timelapse = {
          durationSeconds: duration,
          markers: work.milestones.slice(0, 3).map((milestone, index) => ({
            id: milestone.id,
            label: milestone.label,
            seconds: Math.round(((index + 1) / (work.milestones.length + 1)) * (duration - 20)),
          })),
        };
      }
      return { sealRef, txRef: tx };
    });
  }

  async verify(workId: string): Promise<Timeline | null> {
    return this.read((store) => {
      const resolved = resolveWorkId(workId);
      const work = store.works.find((item) => item.id === resolved);
      if (!work) return null;
      return toTimeline(store, work);
    });
  }

  async listWorks(artistId: string): Promise<WorkRecord[]> {
    return this.read((store) =>
      store.works
        .filter((work) => work.artistId === artistId)
        .slice()
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    );
  }

  async getWork(workId: string): Promise<WorkRecord | null> {
    return this.read((store) => {
      const resolved = resolveWorkId(workId);
      return store.works.find((work) => work.id === resolved) ?? null;
    });
  }

  async getArtist(artistId: string): Promise<ArtistRecord | null> {
    return this.read((store) => store.artists.find((artist) => artist.id === artistId) ?? null);
  }

  async findArtistByHandle(handle: string): Promise<ArtistRecord | null> {
    const key = handle.trim().replace(/^@/, "").toLowerCase();
    return this.read(
      (store) => store.artists.find((artist) => artist.handle === key) ?? null,
    );
  }

  async ensureArtist(input: { displayName: string; handle: string }): Promise<ArtistRecord> {
    const handle = input.handle.trim().replace(/^@/, "").toLowerCase();
    const displayName = input.displayName.trim() || handle;
    return this.mutate((store) => {
      const existing = store.artists.find((artist) => artist.handle === handle);
      if (existing) {
        if (displayName && existing.displayName !== displayName && !existing.displayName) {
          existing.displayName = displayName;
        }
        return existing;
      }
      const artist: ArtistRecord = {
        id: `artist_${randomBytes(4).toString("hex")}`,
        displayName,
        handle,
        createdAt: new Date().toISOString(),
        auth: {
          method: "passkey",
          curve: "secp256r1",
          smartAccount: smartAccount(),
          relayer: RELAYER,
        },
      };
      store.artists.push(artist);
      return artist;
    });
  }

  /**
   * D6. El reporte vive solo en la app. No altera InProcess / Sealed.
   */
  async addReport(input: {
    workId: string;
    reason: string;
    detail: string;
    evidenceUrl?: string;
    email?: string;
  }): Promise<ReportRecord> {
    return this.mutate((store) => {
      const work = requireWork(store, input.workId);
      if (work.moderation.status === "hidden") {
        throw new ProtocolError("NOT_FOUND", "No encontramos esta obra.");
      }
      const report: ReportRecord = {
        id: randomUUID(),
        workId: work.id,
        reason: input.reason,
        detail: input.detail.slice(0, 500),
        evidenceUrl: input.evidenceUrl?.slice(0, 400),
        email: input.email?.slice(0, 160),
        createdAt: new Date().toISOString(),
      };
      store.reports.push(report);
      return report;
    });
  }

  async reportsFor(workId: string): Promise<ReportRecord[]> {
    return this.read((store) => {
      const resolved = resolveWorkId(workId);
      return store.reports.filter((report) => report.workId === resolved);
    });
  }

  async createSession(artistId: string, demo: boolean): Promise<SessionRecord> {
    return this.mutate((store) => {
      const session: SessionRecord = {
        token: randomBytes(24).toString("base64url"),
        artistId,
        demo,
        createdAt: new Date().toISOString(),
      };
      store.sessions.push(session);
      return session;
    });
  }

  async readSession(token: string): Promise<{ session: SessionRecord; artist: ArtistRecord } | null> {
    return this.read((store) => {
      const session = store.sessions.find((item) => item.token === token);
      if (!session) return null;
      const artist = store.artists.find((item) => item.id === session.artistId);
      if (!artist) return null;
      return { session, artist };
    });
  }

  async deleteSession(token: string): Promise<void> {
    await this.mutate((store) => {
      store.sessions = store.sessions.filter((item) => item.token !== token);
    });
  }

  async savePendingChallenge(input: Omit<PendingChallenge, "id" | "expiresAt">): Promise<PendingChallenge> {
    return this.mutate((store) => {
      store.pendingChallenges = store.pendingChallenges.filter(
        (item) => item.expiresAt > new Date().toISOString() && item.artistId !== input.artistId,
      );
      const pending: PendingChallenge = {
        id: randomUUID(),
        ...input,
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      };
      store.pendingChallenges.push(pending);
      return pending;
    });
  }

  async takePendingChallenge(challenge: string): Promise<PendingChallenge | null> {
    return this.mutate((store) => {
      const index = store.pendingChallenges.findIndex((item) => item.challenge === challenge);
      if (index < 0) return null;
      const [pending] = store.pendingChallenges.splice(index, 1);
      if (Date.parse(pending.expiresAt) <= Date.now()) return null;
      return pending;
    });
  }

  async saveCredential(input: Omit<CredentialRecord, "createdAt">): Promise<CredentialRecord> {
    return this.mutate((store) => {
      const record: CredentialRecord = { ...input, createdAt: new Date().toISOString() };
      store.credentials = store.credentials.filter((item) => item.id !== record.id);
      store.credentials.push(record);
      return record;
    });
  }

  async credentialsFor(artistId: string): Promise<CredentialRecord[]> {
    return this.read((store) => store.credentials.filter((item) => item.artistId === artistId));
  }

  async findCredential(id: string): Promise<CredentialRecord | null> {
    return this.read((store) => store.credentials.find((item) => item.id === id) ?? null);
  }

  async updateCredentialCounter(id: string, counter: number): Promise<void> {
    await this.mutate((store) => {
      const credential = store.credentials.find((item) => item.id === id);
      if (credential) credential.counter = counter;
    });
  }
}
