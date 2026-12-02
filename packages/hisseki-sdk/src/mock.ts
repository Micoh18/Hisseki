import {
  DEFAULT_CHALLENGE_TTL_SECS,
  DEFAULT_MIN_MILESTONE_INTERVAL_SECS,
  MAX_CHALLENGE_TTL_SECS,
  MAX_EVIDENCE_HASHES,
  MAX_LABEL_BYTES,
  MAX_MILESTONES,
  MAX_MIN_MILESTONE_INTERVAL_SECS,
  MIN_CHALLENGE_TTL_SECS,
  MIN_EVIDENCE_HASHES,
  MIN_MILESTONES_TO_SEAL,
  assertCanonicalWorkId,
  bytesToHex,
  canonicalWorkId,
  deriveChallengeCode,
  isSorobanSymbol,
  isValidChallengeCode,
  sha256Hex,
  utf8ByteLength,
} from './crypto.js';
import { HissekiProtocolError } from './errors.js';
import { assembleTimeline } from './timeline.js';
import type {
  ChallengeRecord,
  ExplorerLink,
  HissekiNetwork,
  IssueChallengeResult,
  MilestoneRecord,
  OpenWorkResult,
  ProtocolConfig,
  ProtocolTransport,
  RecordMilestoneResult,
  SealRecord,
  SealWorkResult,
  VerificationTimeline,
  WorkRecord,
} from './types.js';

const DEFAULT_CONTRACT = 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR';

function normalizeDigest(hash: string, name: string): string {
  const normalized = hash.startsWith('0x') || hash.startsWith('0X') ? hash.slice(2) : hash;
  if (!/^[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new HissekiProtocolError('InvalidInput', `${name} must be a 32-byte hex digest`);
  }
  return normalized.toLowerCase();
}

interface ActiveChallenge {
  record: ChallengeRecord;
  used: boolean;
}

interface StoredWork {
  work: WorkRecord;
  milestones: MilestoneRecord[];
  challenges: Map<string, ActiveChallenge>;
  seal?: SealRecord;
  transactions: ExplorerLink[];
  activeChallengeId?: string;
}

export interface InMemoryMockOptions {
  network?: HissekiNetwork;
  contractId?: string;
  challengeTtlSecs?: number;
  /** Unix seconds. Defaults to a fixed ledger clock so tests stay deterministic. */
  now?: number;
  ledgerSequence?: number;
  /** Protocol admin. May issue challenges the same way the on-chain admin can. */
  admin?: string;
  /**
   * Minimum seconds between milestones. `0` (the default) matches a demo deploy
   * and allows back-to-back records. Maximum is 604800.
   */
  minMilestoneIntervalSecs?: number;
}

/**
 * In-memory twin of the Hisseki contract. Enforces the same `HK-XXXX` alphabet,
 * TTL, single-use challenges, milestone cap, and seal rules so app teams can
 * build without RPC. Records are never deleted.
 */
export class InMemoryMockTransport implements ProtocolTransport {
  readonly network: HissekiNetwork;
  readonly contractId: string;
  admin: string;
  challengeTtlSecs: number;
  minMilestoneIntervalSecs: number;
  private ledgerSequence: number;
  private ledgerTimestamp: number;
  private nonce = 1n;
  private readonly works = new Map<string, StoredWork>();

  constructor(options: InMemoryMockOptions = {}) {
    this.network = options.network ?? 'testnet';
    this.contractId = options.contractId ?? DEFAULT_CONTRACT;
    this.admin = options.admin ?? 'GADMINHISSEKI';
    this.challengeTtlSecs = options.challengeTtlSecs ?? DEFAULT_CHALLENGE_TTL_SECS;
    this.minMilestoneIntervalSecs = options.minMilestoneIntervalSecs ?? DEFAULT_MIN_MILESTONE_INTERVAL_SECS;
    this.ledgerSequence = options.ledgerSequence ?? 100;
    this.ledgerTimestamp = options.now ?? 1_700_000_000;
    this.assertTtl(this.challengeTtlSecs);
    this.assertInterval(this.minMilestoneIntervalSecs);
  }

  now(): number {
    return this.ledgerTimestamp;
  }

  sequence(): number {
    return this.ledgerSequence;
  }

  /** Move the simulated ledger. Seconds drive TTL; ledgers change the next code. */
  advance(seconds: number, ledgers = Math.max(1, Math.floor(seconds / 5))): void {
    if (seconds < 0 || ledgers < 0) {
      throw new HissekiProtocolError('InvalidInput', 'Cannot move the ledger backwards');
    }
    this.ledgerTimestamp += seconds;
    this.ledgerSequence += ledgers;
  }

  setChallengeTtl(caller: string, ttlSecs: number): void {
    if (caller !== this.admin) {
      throw new HissekiProtocolError('Unauthorized', 'Only the protocol admin can change the challenge TTL');
    }
    this.assertTtl(ttlSecs);
    this.challengeTtlSecs = ttlSecs;
  }

  setMinMilestoneInterval(caller: string, intervalSecs: number): void {
    if (caller !== this.admin) {
      throw new HissekiProtocolError(
        'Unauthorized',
        'Only the protocol admin can change the milestone interval',
      );
    }
    this.assertInterval(intervalSecs);
    this.minMilestoneIntervalSecs = intervalSecs;
  }

  async getConfig(): Promise<ProtocolConfig> {
    return {
      admin: this.admin,
      challengeTtlSecs: this.challengeTtlSecs,
      minMilestoneIntervalSecs: this.minMilestoneIntervalSecs,
    };
  }

  async openWork(input: {
    artist: string;
    workId: string;
    medium: string;
  }): Promise<OpenWorkResult> {
    if (!input.artist) {
      throw new HissekiProtocolError('InvalidInput', 'artist is required');
    }
    if (!isSorobanSymbol(input.medium)) {
      throw new HissekiProtocolError('InvalidInput', 'medium must be a non-empty Soroban symbol');
    }
    const workId = canonicalWorkId(input.artist, input.workId);
    if (this.works.has(workId)) {
      throw new HissekiProtocolError('WorkAlreadyExists', `Work ${workId} already exists`);
    }
    const work: WorkRecord = {
      artist: input.artist,
      workId,
      medium: input.medium,
      status: 'in_process',
      openedLedger: this.ledgerSequence,
      openedAt: this.ledgerTimestamp,
      milestoneCount: 0,
    };
    const txHash = await this.txHash('open', workId);
    this.works.set(workId, {
      work,
      milestones: [],
      challenges: new Map(),
      transactions: [{ hash: txHash, url: '', label: 'open_work' }],
    });
    return {
      work,
      txHash,
      confirmed: true,
      network: this.network,
      contractId: this.contractId,
    };
  }

  async issueChallenge(input: { workId: string; caller?: string }): Promise<IssueChallengeResult> {
    const stored = this.requireWork(input.workId);
    if (!input.caller) {
      throw new HissekiProtocolError('InvalidInput', 'caller is required to issue a challenge');
    }
    if (input.caller !== stored.work.artist && input.caller !== this.admin) {
      throw new HissekiProtocolError('Unauthorized', 'Only the artist or the protocol admin can issue a challenge');
    }
    this.requireInProcess(stored.work);
    if (stored.work.milestoneCount >= MAX_MILESTONES) {
      throw new HissekiProtocolError('InvalidInput', `A work can hold at most ${MAX_MILESTONES} milestones`);
    }
    if (stored.activeChallengeId) {
      stored.challenges.delete(stored.activeChallengeId);
      stored.activeChallengeId = undefined;
    }
    const challengeId = this.nonce;
    this.nonce += 1n;
    const saltBytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(saltBytes);
    const code = await deriveChallengeCode({
      workId: input.workId,
      ledgerSequence: this.ledgerSequence,
      ledgerTimestamp: this.ledgerTimestamp,
      nonce: challengeId,
      salt: saltBytes,
      contractAddress: this.contractId,
    });
    if (!isValidChallengeCode(code)) {
      throw new HissekiProtocolError('InvalidInput', `Derived an invalid challenge code ${code}`);
    }
    const record: ChallengeRecord = {
      challengeId: challengeId.toString(),
      workId: input.workId,
      code,
      salt: bytesToHex(saltBytes),
      issuedLedger: this.ledgerSequence,
      issuedAt: this.ledgerTimestamp,
      expiresAt: this.ledgerTimestamp + this.challengeTtlSecs,
    };
    stored.challenges.set(record.challengeId, { record, used: false });
    stored.activeChallengeId = record.challengeId;
    stored.work = { ...stored.work, activeChallengeId: record.challengeId };
    const txHash = await this.txHash('challenge', `${input.workId}:${record.challengeId}`);
    stored.transactions.push({ hash: txHash, url: '', label: `issue_challenge ${record.code}` });
    return {
      challenge: record,
      txHash,
      confirmed: true,
      network: this.network,
      contractId: this.contractId,
    };
  }

  async recordMilestone(input: {
    workId: string;
    challengeId: string;
    evidenceHashes: string[];
    label: string;
    artist?: string;
  }): Promise<RecordMilestoneResult> {
    const stored = this.requireWork(input.workId);
    if (!input.artist) {
      throw new HissekiProtocolError('InvalidInput', 'artist is required to record a milestone');
    }
    if (input.artist !== stored.work.artist) {
      throw new HissekiProtocolError('Unauthorized', 'Only the artist can record a milestone');
    }
    this.requireInProcess(stored.work);
    if (utf8ByteLength(input.label) > MAX_LABEL_BYTES) {
      throw new HissekiProtocolError('InvalidInput', `label must be at most ${MAX_LABEL_BYTES} bytes`);
    }
    if (
      input.evidenceHashes.length < MIN_EVIDENCE_HASHES ||
      input.evidenceHashes.length > MAX_EVIDENCE_HASHES
    ) {
      throw new HissekiProtocolError(
        'InvalidInput',
        `evidence hashes must contain ${MIN_EVIDENCE_HASHES}..=${MAX_EVIDENCE_HASHES} digests`,
      );
    }
    const evidenceHashes = input.evidenceHashes.map((hash, index) => normalizeDigest(hash, `evidence[${index}]`));
    if (stored.work.milestoneCount >= MAX_MILESTONES) {
      throw new HissekiProtocolError('InvalidInput', `A work can hold at most ${MAX_MILESTONES} milestones`);
    }
    if (stored.activeChallengeId !== input.challengeId) {
      throw new HissekiProtocolError('ChallengeNotFound', `Challenge ${input.challengeId} is not the active challenge`);
    }
    const active = stored.challenges.get(input.challengeId);
    if (!active || active.used) {
      throw new HissekiProtocolError('ChallengeNotFound', `Challenge ${input.challengeId} is not active`);
    }
    if (this.ledgerTimestamp >= active.record.expiresAt) {
      throw new HissekiProtocolError('ChallengeExpired', `Challenge ${active.record.code} has expired`);
    }
    if (stored.milestones.length > 0 && this.minMilestoneIntervalSecs > 0) {
      const previous = stored.milestones[stored.milestones.length - 1]!;
      const earliest = previous.timestamp + this.minMilestoneIntervalSecs;
      if (this.ledgerTimestamp < earliest) {
        throw new HissekiProtocolError(
          'MilestoneTooSoon',
          `Next milestone for ${input.workId} is available at ${earliest}`,
        );
      }
    }
    active.used = true;
    const milestone: MilestoneRecord = {
      index: stored.milestones.length,
      workId: input.workId,
      challengeId: input.challengeId,
      challengeCode: active.record.code,
      salt: active.record.salt,
      challengeIssuedLedger: active.record.issuedLedger,
      challengeIssuedAt: active.record.issuedAt,
      ledger: this.ledgerSequence,
      timestamp: this.ledgerTimestamp,
      evidenceHashes,
      label: input.label,
    };
    stored.milestones.push(milestone);
    stored.activeChallengeId = undefined;
    stored.work = {
      ...stored.work,
      milestoneCount: stored.milestones.length,
      activeChallengeId: undefined,
    };
    const txHash = await this.txHash('milestone', `${input.workId}:${milestone.index}`);
    stored.transactions.push({ hash: txHash, url: '', label: `record_milestone ${milestone.index}` });
    return {
      milestone,
      txHash,
      confirmed: true,
      network: this.network,
      contractId: this.contractId,
    };
  }

  async sealWork(input: {
    workId: string;
    challengeId: string;
    finalExportHash: string;
    timelapseHash?: string;
    artist?: string;
  }): Promise<SealWorkResult> {
    const stored = this.requireWork(input.workId);
    if (!input.artist) {
      throw new HissekiProtocolError('InvalidInput', 'artist is required to seal a work');
    }
    if (input.artist !== stored.work.artist) {
      throw new HissekiProtocolError('Unauthorized', 'Only the artist can seal a work');
    }
    this.requireInProcess(stored.work);
    if (stored.milestones.length < MIN_MILESTONES_TO_SEAL) {
      throw new HissekiProtocolError('NoMilestones', 'Seal requires at least one recorded milestone');
    }
    if (stored.activeChallengeId !== input.challengeId) {
      throw new HissekiProtocolError(
        'ChallengeNotFound',
        `Challenge ${input.challengeId} is not the active challenge`,
      );
    }
    const active = stored.challenges.get(input.challengeId);
    if (!active || active.used) {
      throw new HissekiProtocolError('ChallengeNotFound', `Challenge ${input.challengeId} is not active`);
    }
    // Inclusive of expiresAt, matching `timestamp <= challenge.expires_at` on chain.
    if (this.ledgerTimestamp > active.record.expiresAt) {
      throw new HissekiProtocolError('ChallengeExpired', `Challenge ${active.record.code} has expired`);
    }
    active.used = true;
    stored.activeChallengeId = undefined;
    const first = stored.milestones[0]!;
    const spanSeconds = this.ledgerTimestamp - first.timestamp;
    const seal: SealRecord = {
      workId: input.workId,
      finalExportHash: normalizeDigest(input.finalExportHash, 'finalExportHash'),
      timelapseHash: input.timelapseHash
        ? normalizeDigest(input.timelapseHash, 'timelapseHash')
        : undefined,
      sealedLedger: this.ledgerSequence,
      sealedAt: this.ledgerTimestamp,
      spanSeconds,
      milestoneCount: stored.milestones.length,
      challengeId: active.record.challengeId,
      challengeCode: active.record.code,
      challengeSalt: active.record.salt,
      challengeIssuedLedger: active.record.issuedLedger,
      challengeIssuedAt: active.record.issuedAt,
    };
    stored.seal = seal;
    stored.work = {
      ...stored.work,
      status: 'sealed',
      finalExportHash: seal.finalExportHash,
      timelapseHash: seal.timelapseHash,
      sealedLedger: seal.sealedLedger,
      sealedAt: seal.sealedAt,
      spanSeconds,
      activeChallengeId: undefined,
    };
    const txHash = await this.txHash('seal', input.workId);
    stored.transactions.push({ hash: txHash, url: '', label: 'seal_work' });
    return {
      seal,
      work: stored.work,
      txHash,
      confirmed: true,
      network: this.network,
      contractId: this.contractId,
    };
  }

  async verify(workId: string): Promise<VerificationTimeline> {
    const stored = this.requireWork(workId);
    return assembleTimeline({
      network: this.network,
      contractId: this.contractId,
      work: stored.work,
      milestones: stored.milestones.map((milestone) => ({ ...milestone, evidenceHashes: [...milestone.evidenceHashes] })),
      seal: stored.seal ? { ...stored.seal } : undefined,
      transactions: stored.transactions.map((link) => ({ ...link })),
    });
  }

  private requireWork(workId: string): StoredWork {
    assertCanonicalWorkId(workId);
    const stored = this.works.get(workId);
    if (!stored) throw new HissekiProtocolError('WorkNotFound', `Work ${workId} was not found`);
    return stored;
  }

  private requireInProcess(work: WorkRecord): void {
    if (work.status !== 'in_process') {
      throw new HissekiProtocolError('WorkAlreadySealed', `Work ${work.workId} is sealed`);
    }
  }

  private assertTtl(ttlSecs: number): void {
    if (
      !Number.isInteger(ttlSecs) ||
      ttlSecs < MIN_CHALLENGE_TTL_SECS ||
      ttlSecs > MAX_CHALLENGE_TTL_SECS
    ) {
      throw new HissekiProtocolError(
        'InvalidInput',
        `challenge TTL must be an integer in ${MIN_CHALLENGE_TTL_SECS}..=${MAX_CHALLENGE_TTL_SECS}`,
      );
    }
  }

  private assertInterval(intervalSecs: number): void {
    if (
      !Number.isInteger(intervalSecs) ||
      intervalSecs < 0 ||
      intervalSecs > MAX_MIN_MILESTONE_INTERVAL_SECS
    ) {
      throw new HissekiProtocolError(
        'InvalidInput',
        `milestone interval must be an integer in 0..=${MAX_MIN_MILESTONE_INTERVAL_SECS}`,
      );
    }
  }

  private txHash(kind: string, key: string): Promise<string> {
    return sha256Hex(`hisseki:${this.network}:${this.contractId}:${kind}:${key}`);
  }
}
