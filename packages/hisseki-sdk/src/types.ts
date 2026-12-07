import type { xdr } from '@stellar/stellar-sdk';
import type { HissekiErrorCode } from './errors.js';

/** Context handed to an {@link AuthSigner}. */
export interface AuthSignerContext {
  /** Last ledger at which the signatures may be used. */
  validUntilLedger: number;
  networkPassphrase: string;
}

/**
 * Signs Soroban authorization entries outside the SDK, for example with a
 * passkey smart wallet. Receives every entry the simulation recorded and
 * returns the same entries, in order, with the caller's ones signed.
 * Entries for other addresses must be returned unchanged.
 */
export type AuthSigner = (
  entries: xdr.SorobanAuthorizationEntry[],
  ctx: AuthSignerContext,
) => Promise<xdr.SorobanAuthorizationEntry[]>;

export type HissekiNetwork = 'testnet' | 'mainnet' | 'futurenet' | 'local';

export type WorkStatus = 'in_process' | 'sealed';

export interface WorkRecord {
  artist: string;
  workId: string;
  medium: string;
  status: WorkStatus;
  openedLedger: number;
  openedAt: number;
  milestoneCount: number;
  /** Live challenge id, when one is outstanding. */
  activeChallengeId?: string;
  finalExportHash?: string;
  timelapseHash?: string;
  sealedLedger?: number;
  sealedAt?: number;
  spanSeconds?: number;
}

export interface ChallengeRecord {
  /** Monotonic nonce. A string so u64 values survive JSON. */
  challengeId: string;
  workId: string;
  /** `HK-XXXX` from the unambiguous 32-character alphabet. */
  code: string;
  /** 16-byte salt, lowercase hex. Mixed into the challenge preimage. */
  salt: string;
  issuedLedger: number;
  issuedAt: number;
  expiresAt: number;
}

export interface MilestoneRecord {
  index: number;
  workId: string;
  challengeId: string;
  challengeCode: string;
  /** Same 16-byte salt as the challenge, lowercase hex. */
  salt: string;
  challengeIssuedLedger: number;
  challengeIssuedAt: number;
  ledger: number;
  timestamp: number;
  /** Lowercase hex SHA-256 digests, without a 0x prefix. */
  evidenceHashes: string[];
  label: string;
}

export interface SealRecord {
  workId: string;
  finalExportHash: string;
  timelapseHash?: string;
  sealedLedger: number;
  sealedAt: number;
  spanSeconds: number;
  milestoneCount: number;
  /** Live challenge consumed by this seal. String so a u64 survives JSON. */
  challengeId: string;
  challengeCode: string;
  /** 16-byte salt, lowercase hex, copied from the closing challenge. */
  challengeSalt: string;
  challengeIssuedLedger: number;
  challengeIssuedAt: number;
}

/** Admin, challenge TTL, and minimum seconds between milestones. */
export interface ProtocolConfig {
  admin: string;
  challengeTtlSecs: number;
  minMilestoneIntervalSecs: number;
}

export interface MilestoneInterval {
  fromIndex: number;
  toIndex: number;
  fromLabel: string;
  toLabel: string;
  seconds: number;
  /** Human-readable gap, for example `2 days 3 hours`. */
  human: string;
}

export interface ExplorerLink {
  hash: string;
  url: string;
  label: string;
}

export interface VerificationTimeline {
  workId: string;
  network: HissekiNetwork;
  contractId: string;
  work: WorkRecord;
  milestones: MilestoneRecord[];
  seal?: SealRecord;
  spanSeconds: number;
  milestoneCount: number;
  status: WorkStatus;
  /** One sentence a walletless verifier can show as-is. */
  summary: string;
  intervals: MilestoneInterval[];
  explorer: {
    contractUrl: string;
    transactions: ExplorerLink[];
  };
}

export interface CallReceipt {
  network: HissekiNetwork;
  contractId: string;
  /** Present once a transaction has been built or accepted. */
  txHash?: string;
  /**
   * True when the return value was read from an included transaction.
   * Simulation-only results are false: challenge codes depend on the
   * inclusion ledger, so confirm them with `verify` before drawing.
   */
  confirmed: boolean;
}

export interface OpenWorkResult extends CallReceipt {
  work: WorkRecord;
}

export interface IssueChallengeResult extends CallReceipt {
  challenge: ChallengeRecord;
}

export interface RecordMilestoneResult extends CallReceipt {
  milestone: MilestoneRecord;
}

export interface SealWorkResult extends CallReceipt {
  seal: SealRecord;
  work: WorkRecord;
}

export interface OpenWorkOptions {
  /**
   * Local slug, 1..=64 UTF-8 bytes, no `/`. Generated when omitted.
   * The stored id is `artist/slug` and is what every later call takes.
   */
  workId?: string;
  /** Soroban symbol, default `digital`. */
  medium?: string;
  signerSecret?: string;
  /** Overrides the client's `authSigner` for this call. Takes precedence over `signerSecret`. */
  authSigner?: AuthSigner;
}

export interface IssueChallengeOptions {
  /**
   * Artist or protocol admin. Required. On-chain this address authorizes the call.
   * The mock rejects a missing or mismatched caller.
   */
  caller?: string;
  signerSecret?: string;
  /** Overrides the client's `authSigner` for this call. Takes precedence over `signerSecret`. */
  authSigner?: AuthSigner;
}

export interface RecordMilestoneOptions {
  /**
   * Must be the work's artist. The contract enforces that with `require_auth`.
   * The mock rejects a missing or different artist.
   */
  artist?: string;
  signerSecret?: string;
  /** Overrides the client's `authSigner` for this call. Takes precedence over `signerSecret`. */
  authSigner?: AuthSigner;
}

export interface SealWorkOptions {
  artist?: string;
  signerSecret?: string;
  /** Overrides the client's `authSigner` for this call. Takes precedence over `signerSecret`. */
  authSigner?: AuthSigner;
}

export interface PreparedSorobanCall {
  method: string;
  contractId: string;
  network: HissekiNetwork;
  networkPassphrase: string;
  rpcUrl: string;
  /** Base64 host-function XDR for OpenZeppelin Channels (`func` + `auth`). */
  funcXdr?: string;
  /** Base64 Soroban authorization entries. */
  authXdr?: string[];
  /** Base64 signed transaction envelope, for fee-bump or direct submit. */
  transactionXdr?: string;
}

export interface RelayerSubmitResult {
  hash: string;
  status: 'pending' | 'success' | 'error' | 'mock';
  raw?: unknown;
}

export interface HissekiClientConfig {
  /** Deployed contract id (`C...`). Required for RPC; the mock may supply it. */
  contractId?: string;
  network?: HissekiNetwork;
  rpcUrl?: string;
  networkPassphrase?: string;
  /**
   * Public key used as the simulation source. It is not charged for a
   * read-only `verify`. Writes that use a relayer still simulate from here
   * when an account sequence is required.
   */
  sourceAccount?: string;
  /** Default key for auth entries and `DirectSubmissionAdapter`. */
  signerSecret?: string;
  /**
   * Default external signer for auth entries (for example a passkey wallet).
   * Takes precedence over `signerSecret`. After signing, the call is
   * simulated again in enforcing mode so the footprint includes the
   * account contract's `__check_auth` reads.
   */
  authSigner?: AuthSigner;
  relayer?: RelayerAdapter;
  /** Offline or custom transport. When set, the network is not contacted. */
  transport?: ProtocolTransport;
  /** How many times to poll `getTransaction` after submit. Default 8. */
  confirmationAttempts?: number;
  confirmationDelayMs?: number;
}

export interface ProtocolTransport {
  readonly network: HissekiNetwork;
  readonly contractId: string;
  openWork(input: {
    artist: string;
    workId: string;
    medium: string;
    signerSecret?: string;
    authSigner?: AuthSigner;
  }): Promise<OpenWorkResult>;
  issueChallenge(input: {
    workId: string;
    caller?: string;
    signerSecret?: string;
    authSigner?: AuthSigner;
  }): Promise<IssueChallengeResult>;
  recordMilestone(input: {
    workId: string;
    challengeId: string;
    evidenceHashes: string[];
    label: string;
    artist?: string;
    signerSecret?: string;
    authSigner?: AuthSigner;
  }): Promise<RecordMilestoneResult>;
  sealWork(input: {
    workId: string;
    challengeId: string;
    finalExportHash: string;
    timelapseHash?: string;
    artist?: string;
    signerSecret?: string;
    authSigner?: AuthSigner;
  }): Promise<SealWorkResult>;
  /** Read admin, challenge TTL, and the configured milestone interval. */
  getConfig(): Promise<ProtocolConfig>;
  verify(workId: string): Promise<VerificationTimeline>;
}

/**
 * Submits a prepared Soroban call so the artist does not pay the fee.
 * Implementations must not log secrets.
 */
export interface RelayerAdapter {
  submitSorobanCall(preparedTxOrAuth: PreparedSorobanCall): Promise<RelayerSubmitResult>;
}

export type { HissekiErrorCode };
