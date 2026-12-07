import {
  MAX_EVIDENCE_HASHES,
  MAX_LABEL_BYTES,
  MIN_EVIDENCE_HASHES,
  assertCanonicalWorkId,
  assertSlug,
  isSorobanSymbol,
  utf8ByteLength,
} from './crypto.js';
import { HissekiProtocolError } from './errors.js';
import { SorobanTransport } from './chain.js';
import type {
  HissekiClientConfig,
  IssueChallengeOptions,
  IssueChallengeResult,
  OpenWorkOptions,
  OpenWorkResult,
  ProtocolConfig,
  ProtocolTransport,
  RecordMilestoneOptions,
  RecordMilestoneResult,
  SealWorkOptions,
  SealWorkResult,
  VerificationTimeline,
} from './types.js';

function randomWorkId(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return `work-${hex}`;
}

function assertLabel(label: string): void {
  if (utf8ByteLength(label) > MAX_LABEL_BYTES) {
    throw new HissekiProtocolError('InvalidInput', `label must be at most ${MAX_LABEL_BYTES} UTF-8 bytes`);
  }
}

function normalizeHash(hash: string, name: string): string {
  const normalized = hash.startsWith('0x') || hash.startsWith('0X') ? hash.slice(2) : hash;
  if (!/^[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new HissekiProtocolError('InvalidInput', `${name} must be a 32-byte SHA-256 hex digest`);
  }
  return normalized.toLowerCase();
}

function assertEvidence(hashes: string[]): string[] {
  if (hashes.length < MIN_EVIDENCE_HASHES || hashes.length > MAX_EVIDENCE_HASHES) {
    throw new HissekiProtocolError(
      'InvalidInput',
      `evidenceHashes must contain ${MIN_EVIDENCE_HASHES}..=${MAX_EVIDENCE_HASHES} digests`,
    );
  }
  return hashes.map((hash, index) => normalizeHash(hash, `evidenceHashes[${index}]`));
}

function parseChallengeId(challengeId: number | string): string {
  if (typeof challengeId === 'number') {
    if (!Number.isSafeInteger(challengeId) || challengeId < 0) {
      throw new HissekiProtocolError('InvalidInput', 'challengeId must be a non-negative integer');
    }
    return challengeId.toString();
  }
  if (!/^\d+$/.test(challengeId)) {
    throw new HissekiProtocolError('InvalidInput', 'challengeId must be a base-10 u64');
  }
  return challengeId.replace(/^0+(?=\d)/, '');
}

/**
 * Builder-facing client. Pass `transport: new InMemoryMockTransport()` to run
 * the protocol offline, or a `RelayerAdapter` to submit fee-sponsored calls.
 */
export class HissekiClient {
  readonly transport: ProtocolTransport;

  constructor(config: HissekiClientConfig) {
    if (config.transport) {
      this.transport = config.transport;
      return;
    }
    if (!config.contractId) {
      throw new HissekiProtocolError('InvalidInput', 'contractId is required when no transport is provided');
    }
    this.transport = new SorobanTransport({
      contractId: config.contractId,
      network: config.network ?? 'testnet',
      rpcUrl: config.rpcUrl,
      networkPassphrase: config.networkPassphrase,
      sourceAccount: config.sourceAccount,
      signerSecret: config.signerSecret,
      authSigner: config.authSigner,
      relayer: config.relayer,
      confirmationAttempts: config.confirmationAttempts,
      confirmationDelayMs: config.confirmationDelayMs,
    });
  }

  async openWork(artist: string, options: OpenWorkOptions = {}): Promise<OpenWorkResult> {
    if (!artist) throw new HissekiProtocolError('InvalidInput', 'artist is required');
    const workId = options.workId ?? randomWorkId();
    assertSlug(workId);
    const medium = options.medium ?? 'digital';
    if (!isSorobanSymbol(medium)) {
      throw new HissekiProtocolError('InvalidInput', 'medium must be a Soroban symbol (1..=32 of [A-Za-z0-9_])');
    }
    return this.transport.openWork({
      artist,
      workId,
      medium,
      signerSecret: options.signerSecret,
      authSigner: options.authSigner,
    });
  }

  async issueChallenge(workId: string, options: IssueChallengeOptions = {}): Promise<IssueChallengeResult> {
    assertCanonicalWorkId(workId);
    return this.transport.issueChallenge({
      workId,
      caller: options.caller,
      signerSecret: options.signerSecret,
      authSigner: options.authSigner,
    });
  }

  async recordMilestone(
    workId: string,
    challengeId: number | string,
    evidenceHashes: string[],
    label: string,
    options: RecordMilestoneOptions = {},
  ): Promise<RecordMilestoneResult> {
    assertCanonicalWorkId(workId);
    assertLabel(label);
    return this.transport.recordMilestone({
      workId,
      challengeId: parseChallengeId(challengeId),
      evidenceHashes: assertEvidence(evidenceHashes),
      label,
      artist: options.artist,
      signerSecret: options.signerSecret,
      authSigner: options.authSigner,
    });
  }

  async sealWork(
    workId: string,
    challengeId: number | string,
    finalExportHash: string,
    timelapseHash?: string,
    options?: SealWorkOptions,
  ): Promise<SealWorkResult>;
  async sealWork(
    workId: string,
    challengeId: number | string,
    finalExportHash: string,
    timelapseHashOrOptions?: string | SealWorkOptions,
    options?: SealWorkOptions,
  ): Promise<SealWorkResult> {
    assertCanonicalWorkId(workId);
    const timelapseHash =
      typeof timelapseHashOrOptions === 'string' ? timelapseHashOrOptions : undefined;
    const resolved = (typeof timelapseHashOrOptions === 'object' ? timelapseHashOrOptions : options) ?? {};
    return this.transport.sealWork({
      workId,
      challengeId: parseChallengeId(challengeId),
      finalExportHash: normalizeHash(finalExportHash, 'finalExportHash'),
      timelapseHash: timelapseHash ? normalizeHash(timelapseHash, 'timelapseHash') : undefined,
      artist: resolved.artist,
      signerSecret: resolved.signerSecret,
      authSigner: resolved.authSigner,
    });
  }

  /** Walletless read of the admin, challenge TTL, and milestone interval. */
  getConfig(): Promise<ProtocolConfig> {
    return this.transport.getConfig();
  }

  /** Public read. No account, no signature, no relayer. */
  verify(workIdOrSealRef: string): Promise<VerificationTimeline> {
    assertCanonicalWorkId(workIdOrSealRef);
    return this.transport.verify(workIdOrSealRef);
  }
}
