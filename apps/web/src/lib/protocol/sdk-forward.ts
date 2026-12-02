import "server-only";
import type { HissekiClient, SealWorkOptions, SealWorkResult } from "@hisseki/sdk";

/**
 * Firma de `sealWork` en el PR #3. El paquete que está en `main` todavía
 * es `sealWork(workId, finalExportHash, timelapseHash?, options?)`.
 * Este adaptador llama la firma nueva cuando el SDK ya la trae, y la
 * actual cuando no, sin tocar `packages/hisseki-sdk`.
 */
export type ForwardSealWork = (
  workId: string,
  challengeId: number | string,
  finalExportHash: string,
  timelapseHash?: string,
  options?: SealWorkOptions,
) => Promise<SealWorkResult>;

export type ForwardSealFields = {
  challengeId?: string;
  challengeCode?: string;
  challengeSalt?: string;
  challengeIssuedLedger?: number;
  challengeIssuedAt?: number;
};

export function sdkSealAcceptsChallengeId(client: HissekiClient): boolean {
  return Function.prototype.toString.call(client.sealWork).includes("challengeId");
}

export async function sealWorkForward(
  client: HissekiClient,
  input: {
    workId: string;
    challengeId: string;
    finalExportHash: string;
    timelapseHash?: string;
    options?: SealWorkOptions;
  },
): Promise<SealWorkResult> {
  if (sdkSealAcceptsChallengeId(client)) {
    const next = client.sealWork.bind(client) as unknown as ForwardSealWork;
    return next(input.workId, input.challengeId, input.finalExportHash, input.timelapseHash, input.options);
  }
  return client.sealWork(input.workId, input.finalExportHash, input.timelapseHash, input.options);
}

export function readForwardSeal(seal: SealWorkResult["seal"]): ForwardSealFields {
  return seal as SealWorkResult["seal"] & ForwardSealFields;
}
