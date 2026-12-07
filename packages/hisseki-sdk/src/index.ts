import { HissekiClient } from './client.js';
import { HissekiProtocolError } from './errors.js';
import type {
  IssueChallengeOptions,
  IssueChallengeResult,
  OpenWorkOptions,
  OpenWorkResult,
  ProtocolConfig,
  RecordMilestoneOptions,
  RecordMilestoneResult,
  SealWorkOptions,
  SealWorkResult,
  VerificationTimeline,
  HissekiClientConfig,
} from './types.js';

export { HissekiClient } from './client.js';
export { HissekiProtocolError, HISSEKI_ERROR_CODES, hissekiErrorFromMessage } from './errors.js';
export type { HissekiErrorCode } from './errors.js';

export {
  CHALLENGE_ALPHABET,
  CHALLENGE_DOMAIN,
  DEFAULT_CHALLENGE_TTL_SECS,
  MAX_CHALLENGE_TTL_SECS,
  MAX_EVIDENCE_HASHES,
  MAX_LABEL_BYTES,
  MAX_MILESTONES,
  MAX_WORK_ID_BYTES,
  MIN_CHALLENGE_TTL_SECS,
  MIN_EVIDENCE_HASHES,
  MIN_MILESTONES_TO_SEAL,
  MAX_MIN_MILESTONE_INTERVAL_SECS,
  DEFAULT_MIN_MILESTONE_INTERVAL_SECS,
  MAX_CANONICAL_WORK_ID_BYTES,
  MAX_SLUG_BYTES,
  assertCanonicalWorkId,
  assertSlug,
  bytesToHex,
  canonicalWorkId,
  challengeCodeFromHash,
  challengePreimage,
  deriveChallengeCode,
  isCanonicalWorkId,
  formatWorkExplorerUrl,
  hexToBytes,
  isSorobanSymbol,
  isValidChallengeCode,
  sha256Bytes,
  sha256Hex,
} from './crypto.js';
export type { ChallengePreimage } from './crypto.js';

export {
  decodeChallenge,
  decodeConfig,
  decodeMilestone,
  decodeOptionalSeal,
  decodeSeal,
  decodeVerificationBundle,
  decodeWork,
  decodeWorkStatus,
  variantName,
} from './decode.js';
export type { DecodedBundle } from './decode.js';

export { InMemoryMockTransport } from './mock.js';
export type { InMemoryMockOptions } from './mock.js';

export {
  DirectSubmissionAdapter,
  FeeBumpRelayerAdapter,
  OpenZeppelinRelayerAdapter,
} from './relayer.js';
export type { DirectSubmissionOptions, FeeBumpOptions } from './relayer.js';

export { AUTH_VALIDITY_LEDGERS, DEFAULT_SIMULATION_SOURCE, SorobanTransport, networkDefaults, relayerSubmissionError, sealFollowUpError, workRecordAfterSeal } from './chain.js';
export type { HissekiRpc, SorobanTransportOptions } from './chain.js';

export { assembleTimeline, formatDuration, milestoneIntervals, verificationSummary } from './timeline.js';

export type {
  AuthSigner,
  AuthSignerContext,
  CallReceipt,
  ChallengeRecord,
  ExplorerLink,
  HissekiClientConfig,
  HissekiNetwork,
  IssueChallengeOptions,
  IssueChallengeResult,
  MilestoneInterval,
  MilestoneRecord,
  OpenWorkOptions,
  OpenWorkResult,
  PreparedSorobanCall,
  ProtocolConfig,
  ProtocolTransport,
  RecordMilestoneOptions,
  RecordMilestoneResult,
  RelayerAdapter,
  RelayerSubmitResult,
  SealRecord,
  SealWorkOptions,
  SealWorkResult,
  VerificationTimeline,
  WorkRecord,
  WorkStatus,
} from './types.js';

let defaultClient: HissekiClient | undefined;

/** Install the client used by the functional exports. */
export function configureHisseki(config: HissekiClientConfig): HissekiClient {
  defaultClient = new HissekiClient(config);
  return defaultClient;
}

export function getHissekiClient(): HissekiClient {
  if (!defaultClient) {
    throw new HissekiProtocolError(
      'InvalidInput',
      'Call configureHisseki() before the functional helpers, or construct HissekiClient directly',
    );
  }
  return defaultClient;
}

export function openWork(artist: string, options?: OpenWorkOptions): Promise<OpenWorkResult> {
  return getHissekiClient().openWork(artist, options);
}

export function issueChallenge(
  workId: string,
  options?: IssueChallengeOptions,
): Promise<IssueChallengeResult> {
  return getHissekiClient().issueChallenge(workId, options);
}

export function recordMilestone(
  workId: string,
  challengeId: number | string,
  evidenceHashes: string[],
  label: string,
  options?: RecordMilestoneOptions,
): Promise<RecordMilestoneResult> {
  return getHissekiClient().recordMilestone(workId, challengeId, evidenceHashes, label, options);
}

export function sealWork(
  workId: string,
  challengeId: number | string,
  finalExportHash: string,
  timelapseHash?: string,
  options?: SealWorkOptions,
): Promise<SealWorkResult> {
  return getHissekiClient().sealWork(workId, challengeId, finalExportHash, timelapseHash, options);
}

/** Walletless read of admin, challenge TTL, and the milestone interval. */
export function getConfig(): Promise<ProtocolConfig> {
  return getHissekiClient().getConfig();
}

/** Walletless public verification. Uses whichever client `configureHisseki` installed. */
export function verify(workIdOrSealRef: string): Promise<VerificationTimeline> {
  return getHissekiClient().verify(workIdOrSealRef);
}
