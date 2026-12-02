import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { HissekiProtocolError, type MilestoneRecord as SdkMilestone, type VerificationTimeline } from "@hisseki/sdk";
import { MAREA_SLUG, TINTA_SLUG } from "./demo";
import { ProtocolError } from "./errors";
import { DEMO_WORK_ALIAS, isStellarAddress } from "./ids";
import { loadStore, saveStore } from "./persistence";
import {
  chainWorkId,
  contentHash,
  explorerLedgerUrl,
  explorerTxUrl,
  getHissekiRuntime,
  isRealTxHash,
  mapSdkError,
  markRuntimeSeeded,
  mediumSymbol,
  runtimeNeedsSeed,
  type HissekiRuntime,
} from "./runtime";
import { readForwardSeal, sealWorkForward } from "./sdk-forward";
import { isSha256Hex } from "./sha256";
import { elapsedLabel, spanDaysInclusive } from "./stellar";
import {
  DEMO_ANCHOR_LABEL,
  DEFAULT_CHALLENGE_WINDOW_SECONDS,
  NETWORK,
  TESTNET_ANCHOR_LABEL,
  type ArtistRecord,
  type ChallengeKind,
  type ChallengeRecord,
  type CredentialRecord,
  type HissekiProtocol,
  type IssuedChallenge,
  type MilestoneRecord,
  type PendingChallenge,
  type ReportRecord,
  type SessionRecord,
  type StoreData,
  type Timeline,
  type TimelineMilestone,
  type TransportMode,
  type TxRef,
  type WorkRecord,
} from "./types";

const RELAYER = "hisseki-relayer" as const;

function smartAccount(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = randomBytes(55);
  let body = "";
  for (let i = 0; i < 55; i++) body += alphabet[bytes[i]! % alphabet.length];
  return `G${body}`;
}

function artistOf(store: StoreData, work: WorkRecord): ArtistRecord {
  const artist = store.artists.find((item) => item.id === work.artistId);
  if (!artist) throw new ProtocolError("NO_ARTIST", "No encontramos a quien creó esta obra.");
  return artist;
}

function assertActor(store: StoreData, work: WorkRecord, actor: string | undefined): ArtistRecord {
  if (!actor?.trim()) {
    throw new ProtocolError("UNAUTHORIZED", "Falta la autoría de este paso.");
  }
  const artist = artistOf(store, work);
  if (actor !== artist.handle && actor !== artist.auth.smartAccount && actor !== artist.id) {
    throw new ProtocolError("UNAUTHORIZED", "Solo quien creó la obra puede anclar este paso.");
  }
  return artist;
}

function findWork(store: StoreData, raw: string): WorkRecord | undefined {
  const text = decodeURIComponent(raw).trim();
  if (text === DEMO_WORK_ALIAS) return store.works.find((work) => work.demoFixture);
  const parts = text.split("/").filter(Boolean);
  if (parts.length !== 2) return undefined;
  let [who, slug] = parts as [string, string];
  if (who.startsWith("@")) who = who.slice(1);
  const friendly = `${who}/${slug}`;
  const byName = store.works.find((work) => work.id.toLowerCase() === friendly.toLowerCase());
  if (byName) return byName;
  if (isStellarAddress(who)) return store.works.find((work) => work.chainId === `${who}/${slug}`);
  const artist = store.artists.find((item) => item.handle === who.toLowerCase());
  if (!artist) return undefined;
  return store.works.find((work) => work.chainId === `${artist.auth.smartAccount}/${slug}`);
}

function requireWork(store: StoreData, workId: string): WorkRecord {
  const work = findWork(store, workId);
  if (!work) throw new ProtocolError("NOT_FOUND", "No encontramos esta obra.");
  return work;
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

function onChainReceipt(runtime: HissekiRuntime, confirmed: boolean, txHash?: string): boolean {
  return runtime.onChain && confirmed && isRealTxHash(txHash);
}

function refuseUnconfirmed(runtime: HissekiRuntime, confirmed: boolean, message: string): void {
  if (runtime.onChain && !confirmed) throw new ProtocolError("UNCONFIRMED", message);
}

function assertWritable(runtime: HissekiRuntime): void {
  if (runtime.onChain && !runtime.hasRelayer) {
    throw new ProtocolError(
      "NO_RELAYER",
      "Falta CHANNELS_API_KEY para anclar en Testnet sin que el artista pague fees.",
    );
  }
}

function anchorLabel(onChain: boolean): string {
  return onChain ? TESTNET_ANCHOR_LABEL : DEMO_ANCHOR_LABEL;
}

function presentMilestone(milestone: MilestoneRecord, onChain: boolean): TimelineMilestone {
  const previousReady = onChain && typeof milestone.ledger === "number";
  const txReady = onChain && isRealTxHash(milestone.txHash);
  return {
    id: milestone.id,
    label: milestone.label,
    kind: milestone.kind,
    challenge: milestone.challenge,
    salt: milestone.salt,
    timestamp: milestone.timestamp,
    evidenceHashes: milestone.evidenceHashes,
    ledger: previousReady ? milestone.ledger : undefined,
    txHash: txReady ? milestone.txHash : undefined,
    ledgerUrl: previousReady ? explorerLedgerUrl(milestone.ledger!) : undefined,
    txUrl: txReady ? explorerTxUrl(milestone.txHash!) : undefined,
  };
}

function toTimeline(store: StoreData, work: WorkRecord, onChain: boolean): Timeline | null {
  if (work.moderation.status === "hidden") return null;
  if (work.status === "InProcess" && work.milestones.length === 0) return null;
  const artist = store.artists.find((item) => item.id === work.artistId);
  if (!artist) return null;
  const showChain = onChain && !work.demoFixture;
  const milestones = work.milestones.map((milestone, index) => {
    const previous = work.milestones[index - 1];
    return {
      ...presentMilestone(milestone, showChain),
      elapsedFromPrevious: previous ? elapsedLabel(previous.timestamp, milestone.timestamp) : undefined,
    };
  });
  const ledgers = new Set(milestones.map((milestone) => milestone.ledger).filter((ledger) => ledger !== undefined));
  const audit = milestones.find((milestone) => milestone.txUrl)?.txUrl ?? milestones.at(-1)?.ledgerUrl;
  return {
    protocol: "hisseki/v0",
    workId: work.id,
    chainId: work.chainId,
    isOnChain: showChain,
    demoFixture: work.demoFixture,
    anchorLabel: anchorLabel(showChain),
    auditUrl: showChain ? audit : undefined,
    status: work.status,
    network: work.network,
    title: work.title,
    medium: work.medium,
    artist: { displayName: artist.displayName, handle: artist.handle },
    process: {
      milestoneCount: milestones.length,
      ledgerCount: showChain ? ledgers.size : 0,
      spanDays: spanDaysInclusive(milestones.map((milestone) => milestone.timestamp)),
    },
    milestones,
    exportHash: work.finalExportHash,
    timelapseHash: work.timelapseHash,
    seal: work.seal
      ? {
          ...work.seal,
          ledger: showChain ? work.seal.ledger : undefined,
          txHash: showChain && isRealTxHash(work.seal.txHash) ? work.seal.txHash : undefined,
          challengeIssuedLedger: showChain ? work.seal.challengeIssuedLedger : undefined,
        }
      : undefined,
    moderation: work.moderation,
    timelapse: work.timelapse,
    preview: work.preview,
    createdAt: work.createdAt,
  };
}

function slugOf(work: WorkRecord): string {
  const slash = work.chainId.indexOf("/");
  return slash >= 0 ? work.chainId.slice(slash + 1) : work.id.slice(work.id.indexOf("/") + 1);
}

async function rememberMilestone(
  work: WorkRecord,
  sdk: SdkMilestone,
  kind: ChallengeKind,
  code: string,
  fileName: string | undefined,
  onChain: boolean,
  txHash?: string,
): Promise<void> {
  work.milestones.push({
    id: `ms_${work.chainId.replaceAll("/", "_")}_${sdk.index}`,
    label: sdk.label,
    kind,
    challenge: code,
    salt: sdk.salt,
    timestamp: new Date(sdk.timestamp * 1000).toISOString(),
    evidenceHashes: sdk.evidenceHashes,
    fileName,
    ledger: onChain ? sdk.ledger : undefined,
    txHash: onChain && isRealTxHash(txHash) ? txHash : undefined,
  });
}

/**
 * App store (sesión, títulos, reportes) más el cliente de `@hisseki/sdk`.
 * Sin Contract ID el transporte es el mock y la UI no finge un anclaje.
 */
export class InMemoryProtocolAdapter implements HissekiProtocol {
  private queue: Promise<unknown> = Promise.resolve();

  transportMode(): TransportMode {
    return getHissekiRuntime().mode;
  }

  private async mutate<T>(fn: (store: StoreData, runtime: HissekiRuntime) => Promise<T> | T): Promise<T> {
    const run = this.queue.then(async () => {
      const store = loadStore();
      const runtime = getHissekiRuntime();
      await this.prepare(store, runtime);
      const result = await fn(store, runtime);
      saveStore(store);
      return result;
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async read<T>(fn: (store: StoreData, runtime: HissekiRuntime) => Promise<T> | T): Promise<T> {
    const run = this.queue.then(async () => {
      const store = loadStore();
      const runtime = getHissekiRuntime();
      const changed = await this.prepare(store, runtime);
      const result = await fn(store, runtime);
      if (changed) saveStore(store);
      return result;
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async prepare(store: StoreData, runtime: HissekiRuntime): Promise<boolean> {
    if (!runtimeNeedsSeed() || runtime.mode !== "demo" || !runtime.mock) return false;
    const mock = runtime.mock;
    let changed = false;
    for (const work of store.works) {
      if (work.demoFixture || work.status === "Sealed") continue;
      const artist = store.artists.find((item) => item.id === work.artistId);
      if (!artist) continue;
      let missing = false;
      try {
        await runtime.client.verify(work.chainId);
      } catch (error) {
        if (!(error instanceof HissekiProtocolError) || error.code !== "WorkNotFound") throw mapSdkError(error);
        missing = true;
      }
      if (!missing) continue;
      try {
        await runtime.client.openWork(artist.auth.smartAccount, {
          workId: slugOf(work),
          medium: mediumSymbol(work.medium),
        });
      } catch (error) {
        throw mapSdkError(error);
      }
      if (work.milestones.length || work.challenges.length) {
        work.milestones = [];
        work.challenges = [];
        work.activeChallengeCode = null;
        work.status = "InProcess";
        changed = true;
      }
    }

    changed = (await this.seedNarrative(store, runtime, mock, MAREA_SLUG, [
      { label: "Boceto / inicio", kind: "start", fileName: "marea_boceto.png", gap: 0 },
      { label: "Avance de la pieza", kind: "progress", fileName: "marea_avance.png", gap: 2 * 86_400 - 3 * 3_600 },
    ])) || changed;
    changed = (await this.seedNarrative(store, runtime, mock, TINTA_SLUG, [
      { label: "Boceto / inicio", kind: "start", fileName: "tinta_boceto.png", gap: 0 },
    ])) || changed;
    const now = Math.floor(Date.now() / 1000);
    if (mock.now() < now) mock.advance(now - mock.now(), 1);
    markRuntimeSeeded();
    return changed;
  }

  private async seedNarrative(
    store: StoreData,
    runtime: HissekiRuntime,
    mock: NonNullable<HissekiRuntime["mock"]>,
    slug: string,
    steps: { label: string; kind: ChallengeKind; fileName: string; gap: number }[],
  ): Promise<boolean> {
    const work = store.works.find((item) => slugOf(item) === slug && !item.demoFixture);
    if (!work || work.milestones.length > 0) return false;
    const artist = artistOf(store, work);
    const now = Math.floor(Date.now() / 1000);
    const origin = slug === MAREA_SLUG ? now - 2 * 86_400 : now - 3 * 3_600;
    if (mock.now() < origin) mock.advance(origin - mock.now(), 12);
    for (const step of steps) {
      if (step.gap > 0) mock.advance(step.gap, Math.max(1, Math.floor(step.gap / 5)));
      const issued = await runtime.client.issueChallenge(work.chainId, { caller: artist.auth.smartAccount });
      const evidence = await contentHash(`${work.chainId}:${step.label}`);
      const recorded = await runtime.client.recordMilestone(
        work.chainId,
        issued.challenge.challengeId,
        [evidence],
        step.label,
        { artist: artist.auth.smartAccount },
      );
      work.challenges.push({
        code: issued.challenge.code,
        challengeId: issued.challenge.challengeId,
        kind: step.kind,
        salt: issued.challenge.salt,
        issuedAt: new Date(issued.challenge.issuedAt * 1000).toISOString(),
        expiresAt: new Date(issued.challenge.expiresAt * 1000).toISOString(),
        windowSeconds: issued.challenge.expiresAt - issued.challenge.issuedAt,
        used: true,
      });
      await rememberMilestone(work, recorded.milestone, step.kind, issued.challenge.code, step.fileName, false);
    }
    work.activeChallengeCode = null;
    return true;
  }

  async sha256Hex(data: Uint8Array | string): Promise<string> {
    const { sha256Hex: hash } = await import("@hisseki/sdk");
    return hash(data);
  }

  async openWork(
    artist: string,
    slug: string,
    options?: { title?: string | null; medium?: string },
  ): Promise<{ workId: string }> {
    return this.mutate(async (store, runtime) => {
      const key = artist.trim().replace(/^@/, "").toLowerCase();
      const owner = store.artists.find((item) => item.handle === key || item.id === artist || item.auth.smartAccount === artist);
      if (!owner) throw new ProtocolError("NO_ARTIST", "Entra de nuevo para abrir una obra.");
      assertWritable(runtime);
      const mediumLabel = options?.medium?.trim() || "Ilustración digital";
      let finalSlug = slug.trim();
      let chainId = chainWorkId(owner.auth.smartAccount, finalSlug);
      const publicId = `${owner.handle}/${finalSlug}`;
      if (store.works.some((item) => item.id === publicId || item.chainId === chainId)) {
        finalSlug = `${finalSlug.replace(/-+$/g, "").slice(0, 40)}-${randomBytes(2).toString("hex")}`;
        chainId = chainWorkId(owner.auth.smartAccount, finalSlug);
      }
      try {
        const opened = await runtime.client.openWork(owner.auth.smartAccount, {
          workId: finalSlug,
          medium: mediumSymbol(mediumLabel),
        });
        refuseUnconfirmed(runtime, opened.confirmed, "La obra no se confirmó en Testnet. No la damos por abierta.");
      } catch (error) {
        throw mapSdkError(error);
      }
      const work: WorkRecord = {
        id: `${owner.handle}/${finalSlug}`,
        chainId,
        artistId: owner.id,
        title: options?.title?.trim() ? options.title.trim() : null,
        medium: mediumLabel,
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
      return { workId: work.id };
    });
  }

  async issueChallenge(
    workId: string,
    options: { caller: string; kind?: ChallengeKind; windowSeconds?: number },
  ): Promise<IssuedChallenge> {
    return this.mutate(async (store, runtime) => {
      const work = requireWork(store, workId);
      const artist = assertActor(store, work, options.caller);
      if (work.status === "Sealed" || work.demoFixture) {
        throw new ProtocolError("SEALED", "Una obra sellada no se modifica. Puedes abrir otra.");
      }
      const windowSeconds = options.windowSeconds ?? DEFAULT_CHALLENGE_WINDOW_SECONDS;
      if (!Number.isFinite(windowSeconds) || windowSeconds < 60 || windowSeconds > 7_200) {
        throw new ProtocolError("BAD_WINDOW", "La ventana del desafío tiene que quedar entre 1 minuto y 2 horas.");
      }
      const current = work.challenges.find((item) => item.code === work.activeChallengeCode && !item.used);
      const currentLive = Boolean(current && onChainReceipt(runtime, true, current.txHash));
      if (current && Date.parse(current.expiresAt) > Date.now() && (!runtime.onChain || currentLive)) {
        const live = currentLive;
        return {
          challenge: current.code,
          challengeId: current.challengeId,
          kind: current.kind,
          salt: current.salt,
          expiresAt: current.expiresAt,
          windowSeconds: current.windowSeconds,
          reused: true,
          isOnChain: live,
          anchorLabel: anchorLabel(live),
          ledgerRef: live && current.ledger && current.txHash
            ? { ledger: current.ledger, txHash: current.txHash, at: current.issuedAt }
            : undefined,
        };
      }
      const kind = inferKind(work, options.kind);
      assertWritable(runtime);
      let issued;
      try {
        issued = await runtime.client.issueChallenge(work.chainId, { caller: artist.auth.smartAccount });
      } catch (error) {
        throw mapSdkError(error);
      }
      refuseUnconfirmed(
        runtime,
        issued.confirmed,
        "El envío no se confirmó en Testnet. No mostramos un código simulado.",
      );
      const live = onChainReceipt(runtime, issued.confirmed, issued.txHash);
      const challenge: ChallengeRecord = {
        code: issued.challenge.code,
        challengeId: issued.challenge.challengeId,
        kind,
        salt: issued.challenge.salt,
        issuedAt: new Date(issued.challenge.issuedAt * 1000).toISOString(),
        expiresAt: new Date(issued.challenge.expiresAt * 1000).toISOString(),
        windowSeconds: Math.max(1, issued.challenge.expiresAt - issued.challenge.issuedAt),
        used: false,
        ledger: live ? issued.challenge.issuedLedger : undefined,
        txHash: live ? issued.txHash : undefined,
      };
      work.challenges.push(challenge);
      work.activeChallengeCode = challenge.code;
      const ledgerRef: TxRef | undefined = live && issued.txHash
        ? { ledger: issued.challenge.issuedLedger, txHash: issued.txHash, at: challenge.issuedAt }
        : undefined;
      return {
        challenge: challenge.code,
        challengeId: challenge.challengeId,
        kind,
        salt: challenge.salt,
        expiresAt: challenge.expiresAt,
        windowSeconds: challenge.windowSeconds,
        reused: false,
        isOnChain: live,
        anchorLabel: anchorLabel(live),
        ledgerRef,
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
    return this.mutate(async (store, runtime) => {
      const work = requireWork(store, workId);
      const artist = assertActor(store, work, options.artist);
      if (work.status === "Sealed" || work.demoFixture) {
        throw new ProtocolError("SEALED", "Una obra sellada no se modifica. Puedes abrir otra.");
      }
      assertWritable(runtime);
      hashesOk(evidenceHashes);
      const cleanLabel = label.trim();
      if (!cleanLabel) throw new ProtocolError("BAD_LABEL", "El hito necesita un nombre.");
      const issued = work.challenges.find((item) => item.code === challenge);
      if (!issued?.challengeId) throw new ProtocolError("CHALLENGE_MISMATCH", "Ese código no corresponde a esta obra.");
      if (issued.used) throw new ProtocolError("CHALLENGE_USED", "Ese código ya se usó. Pide otro.");
      if (Date.parse(issued.expiresAt) <= Date.now()) {
        throw new ProtocolError("CHALLENGE_EXPIRED", "Venció. Pide otro, es inmediato.");
      }
      let recorded;
      try {
        recorded = await runtime.client.recordMilestone(
          work.chainId,
          issued.challengeId,
          evidenceHashes,
          cleanLabel,
          { artist: artist.auth.smartAccount },
        );
      } catch (error) {
        throw mapSdkError(error);
      }
      refuseUnconfirmed(
        runtime,
        recorded.confirmed,
        "El hito no se confirmó en Testnet. No guardamos un resultado simulado.",
      );
      const live = onChainReceipt(runtime, recorded.confirmed, recorded.txHash);
      issued.used = true;
      if (work.activeChallengeCode === issued.code) work.activeChallengeCode = null;
      await rememberMilestone(work, recorded.milestone, issued.kind, issued.code, options.fileName, live, recorded.txHash);
      const txRef: TxRef = {
        ledger: live ? recorded.milestone.ledger : 0,
        txHash: live && recorded.txHash ? recorded.txHash : "",
        at: new Date(recorded.milestone.timestamp * 1000).toISOString(),
      };
      return { milestoneId: work.milestones.at(-1)!.id, txRef };
    });
  }

  async sealWork(
    workId: string,
    exportHash: string,
    timelapseHash: string | undefined,
    options: { artist: string; challengeId: string; closingChallenge?: string },
  ): Promise<{ sealRef: string; txRef: TxRef }> {
    return this.mutate(async (store, runtime) => {
      const work = requireWork(store, workId);
      const artist = assertActor(store, work, options.artist);
      if (work.demoFixture) {
        throw new ProtocolError("SEALED", "La obra demo ya está sellada.");
      }
      assertWritable(runtime);
      if (!isSha256Hex(exportHash)) throw new ProtocolError("BAD_HASH", "La huella de la exportación no es válida.");
      if (timelapseHash && !isSha256Hex(timelapseHash)) {
        throw new ProtocolError("BAD_HASH", "La huella del timelapse no es válida.");
      }
      if (!options.challengeId) {
        throw new ProtocolError("CHALLENGE_REQUIRED", "El sello exige el desafío de cierre.");
      }
      const issued = work.challenges.find((item) => item.challengeId === options.challengeId);
      if (!issued || issued.kind !== "close") {
        throw new ProtocolError("CHALLENGE_MISMATCH", "Ese desafío de cierre no corresponde a esta obra.");
      }
      if (issued.used) throw new ProtocolError("CHALLENGE_USED", "Ese código ya se usó. Pide otro.");
      if (Date.parse(issued.expiresAt) <= Date.now()) {
        throw new ProtocolError("CHALLENGE_EXPIRED", "Venció. Pide otro, es inmediato.");
      }
      if (work.milestones.length < 1) {
        throw new ProtocolError("MISSING_MILESTONES", "Antes de sellar registra al menos el hito de inicio.");
      }
      let sealed;
      try {
        sealed = await sealWorkForward(runtime.client, {
          workId: work.chainId,
          challengeId: options.challengeId,
          finalExportHash: exportHash,
          timelapseHash,
          options: { artist: artist.auth.smartAccount },
        });
      } catch (error) {
        throw mapSdkError(error);
      }
      refuseUnconfirmed(runtime, sealed.confirmed, "El sello no se confirmó en Testnet. No guardamos un resultado simulado.");
      const forward = readForwardSeal(sealed.seal);
      const live = onChainReceipt(runtime, sealed.confirmed, sealed.txHash);
      const sealedAt = new Date(sealed.seal.sealedAt * 1000).toISOString();
      issued.used = true;
      if (work.activeChallengeCode === issued.code) work.activeChallengeCode = null;
      work.status = "Sealed";
      work.finalExportHash = exportHash;
      if (timelapseHash) work.timelapseHash = timelapseHash;
      work.seal = {
        sealRef: `seal_${work.chainId.replaceAll("/", "_")}`,
        sealedAt,
        ledger: live ? sealed.seal.sealedLedger : undefined,
        txHash: live ? sealed.txHash : undefined,
        closingChallenge: issued.code,
        challengeId: forward.challengeId || issued.challengeId,
        challengeCode: forward.challengeCode || issued.code,
        challengeSalt: forward.challengeSalt || issued.salt,
        challengeIssuedLedger: live ? (forward.challengeIssuedLedger ?? issued.ledger) : undefined,
        challengeIssuedAt: forward.challengeIssuedAt
          ? new Date(forward.challengeIssuedAt * 1000).toISOString()
          : issued.issuedAt,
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
      return {
        sealRef: work.seal.sealRef,
        txRef: {
          ledger: live ? sealed.seal.sealedLedger : 0,
          txHash: live && sealed.txHash ? sealed.txHash : "",
          at: sealedAt,
        },
      };
    });
  }

  async verify(workId: string): Promise<Timeline | null> {
    return this.read(async (store, runtime) => {
      const work = findWork(store, workId);
      if (runtime.onChain && work && !work.demoFixture) {
        try {
          const chain = await runtime.client.verify(work.chainId);
          this.copyChainLedgers(work, chain);
          return toTimeline(store, work, true);
        } catch (error) {
          if (error instanceof HissekiProtocolError && error.code === "WorkNotFound") {
            return toTimeline(store, work, false);
          }
          throw mapSdkError(error);
        }
      }
      if (runtime.onChain && !work && isStellarAddress(workId.split("/")[0] ?? "")) {
        try {
          const chain = await runtime.client.verify(workId);
          return timelineFromChain(chain);
        } catch (error) {
          if (error instanceof HissekiProtocolError && error.code === "WorkNotFound") return null;
          throw mapSdkError(error);
        }
      }
      if (!work) return null;
      return toTimeline(store, work, false);
    });
  }

  private copyChainLedgers(work: WorkRecord, chain: VerificationTimeline): void {
    for (const milestone of chain.milestones) {
      const local = work.milestones.find((item) => item.challenge === milestone.challengeCode) ?? work.milestones[milestone.index];
      if (!local) continue;
      local.ledger = milestone.ledger;
      local.salt = milestone.salt;
    }
    if (chain.seal && work.seal) {
      const forward = readForwardSeal(chain.seal);
      work.seal.ledger = chain.seal.sealedLedger;
      if (forward.challengeId) work.seal.challengeId = forward.challengeId;
      if (forward.challengeCode) work.seal.challengeCode = forward.challengeCode;
      if (forward.challengeSalt) work.seal.challengeSalt = forward.challengeSalt;
      if (typeof forward.challengeIssuedLedger === "number") work.seal.challengeIssuedLedger = forward.challengeIssuedLedger;
      if (typeof forward.challengeIssuedAt === "number") {
        work.seal.challengeIssuedAt = new Date(forward.challengeIssuedAt * 1000).toISOString();
      }
    }
    work.status = chain.status === "sealed" ? "Sealed" : "InProcess";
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
    return this.read((store) => findWork(store, workId) ?? null);
  }

  async getArtist(artistId: string): Promise<ArtistRecord | null> {
    return this.read((store) => store.artists.find((artist) => artist.id === artistId) ?? null);
  }

  async findArtistByHandle(handle: string): Promise<ArtistRecord | null> {
    const key = handle.trim().replace(/^@/, "").toLowerCase();
    return this.read((store) => store.artists.find((artist) => artist.handle === key) ?? null);
  }

  async ensureArtist(input: { displayName: string; handle: string }): Promise<ArtistRecord> {
    const handle = input.handle.trim().replace(/^@/, "").toLowerCase();
    const displayName = input.displayName.trim() || handle;
    return this.mutate((store) => {
      const existing = store.artists.find((artist) => artist.handle === handle);
      if (existing) return existing;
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

  async addReport(input: {
    workId: string;
    reason: string;
    detail: string;
    evidenceUrl?: string;
    email?: string;
  }): Promise<ReportRecord> {
    return this.mutate((store) => {
      const work = requireWork(store, input.workId);
      if (work.moderation.status === "hidden") throw new ProtocolError("NOT_FOUND", "No encontramos esta obra.");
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
      const work = findWork(store, workId);
      const id = work?.id ?? workId;
      return store.reports.filter((report) => report.workId === id);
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
      if (!pending || Date.parse(pending.expiresAt) <= Date.now()) return null;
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

function timelineFromChain(chain: VerificationTimeline): Timeline {
  const milestones: TimelineMilestone[] = chain.milestones.map((milestone, index) => {
    const previous = chain.milestones[index - 1];
    return {
      id: `chain_${milestone.index}`,
      label: milestone.label,
      kind: index === 0 ? "start" : "progress",
      challenge: milestone.challengeCode,
      salt: milestone.salt,
      ledger: milestone.ledger,
      ledgerUrl: explorerLedgerUrl(milestone.ledger),
      timestamp: new Date(milestone.timestamp * 1000).toISOString(),
      evidenceHashes: milestone.evidenceHashes,
      elapsedFromPrevious: previous
        ? elapsedLabel(new Date(previous.timestamp * 1000).toISOString(), new Date(milestone.timestamp * 1000).toISOString())
        : undefined,
    };
  });
  const ledgers = new Set(milestones.map((milestone) => milestone.ledger));
  const forwardSeal = chain.seal ? readForwardSeal(chain.seal) : undefined;
  return {
    protocol: "hisseki/v0",
    workId: chain.workId,
    chainId: chain.workId,
    isOnChain: true,
    anchorLabel: TESTNET_ANCHOR_LABEL,
    auditUrl: milestones.at(-1)?.ledgerUrl,
    status: chain.status === "sealed" ? "Sealed" : "InProcess",
    network: NETWORK,
    title: null,
    medium: chain.work.medium,
    artist: { displayName: "Artista", handle: chain.work.artist.slice(0, 6).toLowerCase() },
    process: {
      milestoneCount: milestones.length,
      ledgerCount: ledgers.size,
      spanDays: spanDaysInclusive(milestones.map((milestone) => milestone.timestamp)),
    },
    milestones,
    exportHash: chain.work.finalExportHash,
    timelapseHash: chain.work.timelapseHash,
    seal: chain.seal
      ? {
          sealRef: `seal_${chain.workId.replaceAll("/", "_")}`,
          sealedAt: new Date(chain.seal.sealedAt * 1000).toISOString(),
          ledger: chain.seal.sealedLedger,
          closingChallenge: forwardSeal?.challengeCode,
          challengeId: forwardSeal?.challengeId,
          challengeCode: forwardSeal?.challengeCode,
          challengeSalt: forwardSeal?.challengeSalt,
          challengeIssuedLedger: forwardSeal?.challengeIssuedLedger,
          challengeIssuedAt:
            typeof forwardSeal?.challengeIssuedAt === "number"
              ? new Date(forwardSeal.challengeIssuedAt * 1000).toISOString()
              : undefined,
        }
      : undefined,
    moderation: { status: "clear" },
    createdAt: new Date(chain.work.openedAt * 1000).toISOString(),
  };
}
