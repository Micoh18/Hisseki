/**
 * D5. Alfabeto de un solo trazo, sin caracteres ambiguos.
 * Excluye 0, O, 1 e I. 32 símbolos.
 */
export const CHALLENGE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

const CODE_RE = new RegExp(`^HK-[${CHALLENGE_ALPHABET}]{4}$`);

export function isLiveChallengeCode(code: string): boolean {
  return CODE_RE.test(code);
}

export function assertLiveChallengeCode(code: string): void {
  if (!isLiveChallengeCode(code)) {
    throw new Error(`Código fuera del alfabeto Hisseki: ${code}`);
  }
}
