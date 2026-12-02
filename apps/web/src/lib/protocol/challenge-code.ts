import "server-only";
import { createHash } from "node:crypto";
import { CHALLENGE_ALPHABET } from "./alphabet";
import { ProtocolError } from "./errors";

/** Dominio mezclado en cada preimagen. Igual que el contrato Soroban. */
export const CHALLENGE_DOMAIN = "HISSEKI/CHALLENGE/v2";

/** Contrato de referencia del vector fijo del SDK. */
export const HISSEKI_CONTRACT_ID =
  "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";

export type ChallengePreimage = {
  workId: string;
  ledgerSequence: number;
  ledgerTimestamp: number;
  nonce: number | bigint;
  /** 16 bytes publicados con el desafío. */
  salt: Uint8Array;
  contractAddress: string;
};

function u32be(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value >>> 0, 0);
  return buffer;
}

function u64be(value: bigint): Buffer {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(value, 0);
  return buffer;
}

function lengthPrefixed(data: Buffer): Buffer {
  return Buffer.concat([u32be(data.length), data]);
}

/**
 * Código `HK-XXXX` determinista. Misma preimagen que `deriveChallengeCode`
 * en `@hisseki/sdk` y que `derive_challenge_code` del contrato.
 * El salt tiene que medir 16 bytes: sin él el código se podría precalcular.
 */
export function deriveChallengeCode(parts: ChallengePreimage): string {
  if (!(parts.salt instanceof Uint8Array) || parts.salt.length !== 16) {
    throw new ProtocolError("BAD_SALT", "El salt del desafío tiene que ser 16 bytes.");
  }
  const preimage = Buffer.concat([
    lengthPrefixed(Buffer.from(CHALLENGE_DOMAIN, "utf8")),
    lengthPrefixed(Buffer.from(parts.workId, "utf8")),
    u32be(parts.ledgerSequence),
    u64be(BigInt(parts.ledgerTimestamp)),
    u64be(typeof parts.nonce === "bigint" ? parts.nonce : BigInt(parts.nonce)),
    lengthPrefixed(Buffer.from(parts.salt)),
    lengthPrefixed(Buffer.from(parts.contractAddress, "utf8")),
  ]);
  const digest = createHash("sha256").update(preimage).digest();
  let code = "HK-";
  for (let i = 0; i < 4; i++) code += CHALLENGE_ALPHABET[digest[i]! & 31];
  return code;
}

export function saltToHex(salt: Uint8Array): string {
  return Buffer.from(salt).toString("hex");
}
