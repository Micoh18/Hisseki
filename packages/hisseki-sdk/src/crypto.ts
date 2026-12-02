import { HissekiProtocolError } from './errors.js';
import type { HissekiNetwork } from './types.js';

/** Domain string mixed into every challenge preimage. Keep in sync with the contract. */
export const CHALLENGE_DOMAIN = 'HISSEKI/CHALLENGE/v2';

/** 32 characters. Excludes 0, O, 1, and I so the code stays legible when handwritten. */
export const CHALLENGE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export const DEFAULT_CHALLENGE_TTL_SECS = 1800;
export const MIN_CHALLENGE_TTL_SECS = 60;
export const MAX_CHALLENGE_TTL_SECS = 7200;
/** Local slug passed to `openWork`. The stored id is `artist/slug`. */
export const MAX_SLUG_BYTES = 64;
/** strkey (56) + `/` + slug (64) = 121. */
export const MAX_CANONICAL_WORK_ID_BYTES = 128;
/** Slug cap. Same value as `MAX_SLUG_BYTES`. */
export const MAX_WORK_ID_BYTES = MAX_SLUG_BYTES;
export const MAX_LABEL_BYTES = 64;
export const MIN_EVIDENCE_HASHES = 1;
export const MAX_EVIDENCE_HASHES = 8;
export const MAX_MILESTONES = 64;
export const MIN_MILESTONES_TO_SEAL = 1;
/** Upper bound for the on-chain gap between milestones. 7 days. `0` disables it. */
export const MAX_MIN_MILESTONE_INTERVAL_SECS = 604_800;
export const DEFAULT_MIN_MILESTONE_INTERVAL_SECS = 0;

const CHALLENGE_CODE = /^HK-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;

export function isValidChallengeCode(code: string): boolean {
  return CHALLENGE_CODE.test(code);
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

export function hexToBytes(hex: string): Uint8Array {
  const normalized = hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
  if (normalized.length === 0 || normalized.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(normalized)) {
    throw new Error('Expected an even-length hex string');
  }
  const out = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBytes(input: Uint8Array | ArrayBuffer | string): Uint8Array {
  if (typeof input === 'string') return new TextEncoder().encode(input);
  if (input instanceof Uint8Array) return new Uint8Array(input);
  return new Uint8Array(input);
}

async function subtleDigest(bytes: Uint8Array): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto subtle.digest is not available in this runtime');
  }
  // Copy into a fresh ArrayBuffer so the DOM BufferSource type accepts it.
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  const digest = await subtle.digest('SHA-256', copy);
  return new Uint8Array(digest);
}

/** SHA-256 digest as lowercase hex. Works in browsers and Node.js via WebCrypto. */
export async function sha256Hex(input: Uint8Array | ArrayBuffer | string): Promise<string> {
  return bytesToHex(await subtleDigest(toBytes(input)));
}

export async function sha256Bytes(input: Uint8Array | ArrayBuffer | string): Promise<Uint8Array> {
  return subtleDigest(toBytes(input));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u32be(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, false);
  return bytes;
}

function u64be(value: bigint): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, value, false);
  return bytes;
}

function lengthPrefixed(data: Uint8Array): Uint8Array {
  return concat([u32be(data.length), data]);
}

export interface ChallengePreimage {
  workId: string;
  ledgerSequence: number;
  ledgerTimestamp: number;
  nonce: bigint;
  /** 16-byte salt published on the challenge. */
  salt: Uint8Array;
  contractAddress: string;
}

/** Byte-for-byte preimage hashed by the Soroban contract. */
export function challengePreimage(parts: ChallengePreimage): Uint8Array {
  if (parts.salt.length !== 16) {
    throw new HissekiProtocolError('InvalidInput', 'challenge salt must be 16 bytes');
  }
  const text = new TextEncoder();
  return concat([
    lengthPrefixed(text.encode(CHALLENGE_DOMAIN)),
    lengthPrefixed(text.encode(parts.workId)),
    u32be(parts.ledgerSequence >>> 0),
    u64be(BigInt(parts.ledgerTimestamp)),
    u64be(parts.nonce),
    lengthPrefixed(parts.salt),
    lengthPrefixed(text.encode(parts.contractAddress)),
  ]);
}

export function assertSlug(slug: string): void {
  if (slug.includes('/')) {
    throw new HissekiProtocolError('InvalidInput', 'workId slug cannot contain "/"');
  }
  const size = utf8ByteLength(slug);
  if (size === 0 || size > MAX_SLUG_BYTES) {
    throw new HissekiProtocolError('InvalidInput', `workId slug must be 1..=${MAX_SLUG_BYTES} UTF-8 bytes`);
  }
}

/** On-chain work id: `artist/slug`. `verify` takes this string. */
export function canonicalWorkId(artist: string, slug: string): string {
  if (!artist || artist.includes('/')) {
    throw new HissekiProtocolError('InvalidInput', 'artist must be an address and cannot contain "/"');
  }
  assertSlug(slug);
  const canonical = `${artist}/${slug}`;
  if (utf8ByteLength(canonical) > MAX_CANONICAL_WORK_ID_BYTES) {
    throw new HissekiProtocolError('InvalidInput', 'canonical work id exceeds 128 bytes');
  }
  return canonical;
}

/** True when `workId` is `artist/slug` with exactly one slash. */
export function isCanonicalWorkId(workId: string): boolean {
  const size = utf8ByteLength(workId);
  if (size === 0 || size > MAX_CANONICAL_WORK_ID_BYTES) return false;
  const slash = workId.indexOf('/');
  return slash > 0 && slash === workId.lastIndexOf('/') && slash < workId.length - 1;
}

export function assertCanonicalWorkId(workId: string): void {
  if (!isCanonicalWorkId(workId)) {
    throw new HissekiProtocolError(
      'InvalidInput',
      'workId must be the canonical artist/slug id returned by openWork',
    );
  }
}

export function challengeCodeFromHash(hash: Uint8Array): string {
  if (hash.length < 4) {
    throw new Error('SHA-256 digest must be at least 4 bytes');
  }
  let code = 'HK-';
  for (let i = 0; i < 4; i += 1) {
    code += CHALLENGE_ALPHABET[(hash[i] ?? 0) & 31];
  }
  return code;
}

/**
 * Deterministic `HK-XXXX` code. Matches `derive_challenge_code` in the contract.
 * The on-chain value uses the ledger where the transaction is included.
 */
export async function deriveChallengeCode(parts: ChallengePreimage): Promise<string> {
  const digest = await sha256Bytes(challengePreimage(parts));
  return challengeCodeFromHash(digest);
}

const EXPLORER_NETWORK: Record<HissekiNetwork, string> = {
  testnet: 'testnet',
  mainnet: 'public',
  futurenet: 'futurenet',
  local: 'testnet',
};

/**
 * Stellar Expert URL for a transaction hash (64 hex chars) or a contract id.
 * Mainnet uses the `public` explorer. Local standalone ids are linked on testnet
 * so a demo still has a clickable trail.
 */
export function formatWorkExplorerUrl(network: HissekiNetwork, txHashOrContractId: string): string {
  const slug = EXPLORER_NETWORK[network];
  const kind = /^[0-9a-fA-F]{64}$/.test(txHashOrContractId) ? 'tx' : 'contract';
  return `https://stellar.expert/explorer/${slug}/${kind}/${txHashOrContractId}`;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function isSorobanSymbol(value: string): boolean {
  return /^[A-Za-z0-9_]{1,32}$/.test(value);
}
