/** Mirrors the Soroban `HissekiError` codes, in the same numeric order. */
export const HISSEKI_ERROR_CODES = [
  'WorkAlreadyExists',
  'WorkNotFound',
  'WorkAlreadySealed',
  'Unauthorized',
  'ChallengeNotFound',
  'ChallengeExpired',
  'InvalidInput',
  'NoMilestones',
  'MilestoneTooSoon',
] as const;

export type HissekiErrorCode = (typeof HISSEKI_ERROR_CODES)[number];

const CODE_BY_NUMBER = new Map<number, HissekiErrorCode>(
  HISSEKI_ERROR_CODES.map((code, index) => [index + 1, code]),
);

export class HissekiProtocolError extends Error {
  readonly code: HissekiErrorCode;

  constructor(code: HissekiErrorCode, message: string) {
    super(message);
    this.name = 'HissekiProtocolError';
    this.code = code;
  }
}

/** Parse `Error(Contract, #N)` from a simulation or host error string. */
export function hissekiErrorFromMessage(message: string): HissekiProtocolError | undefined {
  const match = /Error\(Contract, #(\d+)\)/.exec(message);
  if (!match) return undefined;
  const code = CODE_BY_NUMBER.get(Number(match[1]));
  if (!code) return undefined;
  return new HissekiProtocolError(code, message);
}
