import { bytesToHex } from './crypto.js';
import { HissekiProtocolError } from './errors.js';
import type {
  ChallengeRecord,
  MilestoneRecord,
  ProtocolConfig,
  SealRecord,
  WorkRecord,
  WorkStatus,
} from './types.js';

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (value instanceof Map) {
    return Object.fromEntries(value.entries()) as Record<string, unknown>;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  throw new HissekiProtocolError('InvalidInput', `${label} is not a contract struct`);
}

function field(record: Record<string, unknown>, name: string): unknown {
  if (name in record) return record[name];
  const camel = name.replace(/_([a-z])/g, (_match, char: string) => char.toUpperCase());
  return record[camel];
}

export function variantName(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const keys = Object.keys(value as object);
    if (keys.length === 1 && keys[0]) return keys[0];
  }
  throw new HissekiProtocolError('InvalidInput', 'Unrecognized contract enum');
}

function variantPayload(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.slice(1);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const keys = Object.keys(value as object);
    if (keys.length === 1 && keys[0]) {
      const inner = (value as Record<string, unknown>)[keys[0]];
      if (inner === undefined || inner === null) return [];
      return [inner];
    }
  }
  return [];
}

function asInt(value: unknown, name: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'bigint') {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new HissekiProtocolError('InvalidInput', `${name} does not fit a safe integer`);
    }
    return Number(value);
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
  throw new HissekiProtocolError('InvalidInput', `${name} is not an integer`);
}

function asId(value: unknown, name: string): string {
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number' && Number.isInteger(value)) return Math.trunc(value).toString();
  if (typeof value === 'string' && /^\d+$/.test(value)) return value;
  throw new HissekiProtocolError('InvalidInput', `${name} is not a u64`);
}

function asHexN(value: unknown, name: string, size: number): string {
  const expect = size * 2;
  if (value instanceof Uint8Array) {
    if (value.length !== size) {
      throw new HissekiProtocolError('InvalidInput', `${name} must be ${size} bytes`);
    }
    return bytesToHex(value);
  }
  if (typeof value === 'string') {
    const hex = value.startsWith('0x') ? value.slice(2) : value;
    if (hex.length !== expect || !/^[0-9a-fA-F]+$/.test(hex)) {
      throw new HissekiProtocolError('InvalidInput', `${name} must be ${size} bytes`);
    }
    return hex.toLowerCase();
  }
  throw new HissekiProtocolError('InvalidInput', `${name} must be ${size} bytes`);
}

function asHex32(value: unknown, name: string): string {
  return asHexN(value, name, 32);
}

function asHex16(value: unknown, name: string): string {
  return asHexN(value, name, 16);
}

function asOptionalHex32(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  return asHex32(value, name);
}

function asString(value: unknown, name: string): string {
  if (typeof value === 'string') return value;
  throw new HissekiProtocolError('InvalidInput', `${name} is not a string`);
}

export function decodeWorkStatus(value: unknown): WorkStatus {
  const name = variantName(value);
  if (name === 'InProcess') return 'in_process';
  if (name === 'Sealed') return 'sealed';
  throw new HissekiProtocolError('InvalidInput', `Unknown work status ${name}`);
}

export function decodeWork(value: unknown): WorkRecord {
  const record = asRecord(value, 'work');
  const status = decodeWorkStatus(field(record, 'status'));
  return {
    artist: asString(field(record, 'artist'), 'artist'),
    workId: asString(field(record, 'work_id'), 'work_id'),
    medium: asString(field(record, 'medium'), 'medium'),
    status,
    openedLedger: asInt(field(record, 'opened_ledger'), 'opened_ledger'),
    openedAt: asInt(field(record, 'opened_at'), 'opened_at'),
    milestoneCount: asInt(field(record, 'milestone_count'), 'milestone_count'),
    activeChallengeId:
      field(record, 'active_challenge_id') == null
        ? undefined
        : asId(field(record, 'active_challenge_id'), 'active_challenge_id'),
    finalExportHash: asOptionalHex32(field(record, 'final_export_hash'), 'final_export_hash'),
    timelapseHash: asOptionalHex32(field(record, 'timelapse_hash'), 'timelapse_hash'),
    sealedLedger:
      field(record, 'sealed_ledger') == null
        ? undefined
        : asInt(field(record, 'sealed_ledger'), 'sealed_ledger'),
    sealedAt:
      field(record, 'sealed_at') == null ? undefined : asInt(field(record, 'sealed_at'), 'sealed_at'),
    spanSeconds:
      field(record, 'span_seconds') == null
        ? undefined
        : asInt(field(record, 'span_seconds'), 'span_seconds'),
  };
}

export function decodeChallenge(value: unknown): ChallengeRecord {
  const record = asRecord(value, 'challenge');
  return {
    challengeId: asId(field(record, 'challenge_id'), 'challenge_id'),
    workId: asString(field(record, 'work_id'), 'work_id'),
    code: asString(field(record, 'code'), 'code'),
    salt: asHex16(field(record, 'salt'), 'salt'),
    issuedLedger: asInt(field(record, 'issued_ledger'), 'issued_ledger'),
    issuedAt: asInt(field(record, 'issued_at'), 'issued_at'),
    expiresAt: asInt(field(record, 'expires_at'), 'expires_at'),
  };
}

export function decodeMilestone(value: unknown): MilestoneRecord {
  const record = asRecord(value, 'milestone');
  const hashes = field(record, 'evidence_hashes');
  if (!Array.isArray(hashes) || hashes.length === 0) {
    throw new HissekiProtocolError('InvalidInput', 'evidence_hashes is empty');
  }
  return {
    index: asInt(field(record, 'index'), 'index'),
    workId: asString(field(record, 'work_id'), 'work_id'),
    challengeId: asId(field(record, 'challenge_id'), 'challenge_id'),
    challengeCode: asString(field(record, 'challenge_code'), 'challenge_code'),
    salt: asHex16(field(record, 'salt'), 'salt'),
    challengeIssuedLedger: asInt(field(record, 'challenge_issued_ledger'), 'challenge_issued_ledger'),
    challengeIssuedAt: asInt(field(record, 'challenge_issued_at'), 'challenge_issued_at'),
    ledger: asInt(field(record, 'ledger'), 'ledger'),
    timestamp: asInt(field(record, 'timestamp'), 'timestamp'),
    evidenceHashes: hashes.map((hash, index) => asHex32(hash, `evidence_hashes[${index}]`)),
    label: asString(field(record, 'label'), 'label'),
  };
}

export function decodeSeal(value: unknown): SealRecord {
  const record = asRecord(value, 'seal');
  return {
    workId: asString(field(record, 'work_id'), 'work_id'),
    finalExportHash: asHex32(field(record, 'final_export_hash'), 'final_export_hash'),
    timelapseHash: asOptionalHex32(field(record, 'timelapse_hash'), 'timelapse_hash'),
    sealedLedger: asInt(field(record, 'sealed_ledger'), 'sealed_ledger'),
    sealedAt: asInt(field(record, 'sealed_at'), 'sealed_at'),
    spanSeconds: asInt(field(record, 'span_seconds'), 'span_seconds'),
    milestoneCount: asInt(field(record, 'milestone_count'), 'milestone_count'),
    challengeId: asId(field(record, 'challenge_id'), 'challenge_id'),
    challengeCode: asString(field(record, 'challenge_code'), 'challenge_code'),
    challengeSalt: asHex16(field(record, 'challenge_salt'), 'challenge_salt'),
    challengeIssuedLedger: asInt(field(record, 'challenge_issued_ledger'), 'challenge_issued_ledger'),
    challengeIssuedAt: asInt(field(record, 'challenge_issued_at'), 'challenge_issued_at'),
  };
}

export function decodeConfig(value: unknown): ProtocolConfig {
  if (Array.isArray(value)) {
    if (value.length !== 3) {
      throw new HissekiProtocolError('InvalidInput', 'config must contain admin, ttl, and interval');
    }
    return {
      admin: asString(value[0], 'admin'),
      challengeTtlSecs: asInt(value[1], 'challenge_ttl_secs'),
      minMilestoneIntervalSecs: asInt(value[2], 'min_milestone_interval_secs'),
    };
  }
  const record = asRecord(value, 'config');
  return {
    admin: asString(field(record, 'admin'), 'admin'),
    challengeTtlSecs: asInt(field(record, 'challenge_ttl_secs'), 'challenge_ttl_secs'),
    minMilestoneIntervalSecs: asInt(
      field(record, 'min_milestone_interval_secs'),
      'min_milestone_interval_secs',
    ),
  };
}

export function decodeOptionalSeal(value: unknown): SealRecord | undefined {
  const name = variantName(value);
  if (name === 'Unsealed') return undefined;
  if (name === 'Sealed') {
    const payload = variantPayload(value);
    if (payload.length !== 1) {
      throw new HissekiProtocolError('InvalidInput', 'Sealed variant is missing its record');
    }
    return decodeSeal(payload[0]);
  }
  throw new HissekiProtocolError('InvalidInput', `Unknown seal state ${name}`);
}

export interface DecodedBundle {
  work: WorkRecord;
  milestones: MilestoneRecord[];
  seal?: SealRecord;
  spanSeconds: number;
  milestoneCount: number;
}

/** Decode the native form of `verify`'s `VerificationBundle` (`scValToNative`). */
export function decodeVerificationBundle(value: unknown): DecodedBundle {
  const record = asRecord(value, 'verification');
  const milestonesRaw = field(record, 'milestones');
  if (!Array.isArray(milestonesRaw)) {
    throw new HissekiProtocolError('InvalidInput', 'milestones is not a vec');
  }
  return {
    work: decodeWork(field(record, 'work')),
    milestones: milestonesRaw.map((item) => decodeMilestone(item)),
    seal: decodeOptionalSeal(field(record, 'seal')),
    spanSeconds: asInt(field(record, 'span_seconds'), 'span_seconds'),
    milestoneCount: asInt(field(record, 'milestone_count'), 'milestone_count'),
  };
}
