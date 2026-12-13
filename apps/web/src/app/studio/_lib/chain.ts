"use client";

import {
  HissekiProtocolError,
  canonicalWorkId,
  decodeChallenge,
  type ChallengeRecord,
  type VerificationTimeline,
} from "@hisseki/sdk";
import { nativeToScVal, rpc, scValToNative, xdr } from "@hisseki/sdk/stellar";
import { artistClient, type WalletSession } from "@/lib/wallet";
import { walletConfig } from "@/lib/wallet/config";
import { isCancelled, isRefusal } from "./errors";

export const MEDIUMS = [
  { value: "digital", label: "Digital illustration" },
  { value: "painting", label: "Painting" },
  { value: "design", label: "Design" },
] as const;

/**
 * Sealing unlocks after this many recorded milestones. Same as the contract:
 * the seal takes a fresh code in a later ledger, so one milestone plus the seal
 * are already two moments in time. Artists choose how many milestones to add.
 */
export const MIN_MILESTONES_TO_SEAL = 1;

export function workIdFor(session: WalletSession, slug: string): string {
  return canonicalWorkId(session.address, slug);
}

/** Fresh on-chain read (no cache), or null when the work does not exist for this artist. */
export async function readTimeline(session: WalletSession, slug: string): Promise<VerificationTimeline | null> {
  try {
    return await artistClient(session).verify(workIdFor(session, slug));
  } catch (error) {
    if (error instanceof HissekiProtocolError && error.code === "WorkNotFound") return null;
    throw error;
  }
}

const SETTLE_ATTEMPTS = 6;
const SETTLE_DELAY_MS = 2500;

export type Settled<T> = { kind: "landed"; value: T } | { kind: "absent" } | { kind: "unknown" };

/**
 * Finds out whether a chain write landed after its call failed or its answer
 * was lost. `read` returns the written record, null when the chain was read
 * and the record is not there, and throws when the chain could not be read.
 *
 * With `definite` (the contract itself refused the call) one clean read is
 * enough to say "absent". Otherwise the write may still be on its way, so the
 * chain is polled for a while and a miss stays "unknown": the caller must keep
 * the file and the code, and must not treat it as a failure.
 */
export async function settleWrite<T>(read: () => Promise<T | null>, definite: boolean): Promise<Settled<T>> {
  for (let attempt = 0; attempt < SETTLE_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, SETTLE_DELAY_MS));
    try {
      const value = await read();
      if (value) return { kind: "landed", value };
      if (definite) return { kind: "absent" };
    } catch {
      // Could not read: try again.
    }
  }
  return { kind: "unknown" };
}

/** On-chain label for milestone `index` (0-based). The public page title-cases it. */
export function milestoneLabel(index: number): string {
  return index === 0 ? "start" : "progress";
}

export function milestoneName(index: number): string {
  return `M${index + 1} · ${index === 0 ? "Start" : "Progress"}`;
}

/** Derives a slug the contract accepts (1–64 bytes, no `/`) from a title. */
export function slugFromTitle(title: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return base;
}

/**
 * First free slug for this artist: `base`, then `base-2`, `base-3`…
 * Checked against the chain, which is where works live.
 */
export async function freeSlug(session: WalletSession, base: string): Promise<string> {
  for (let n = 1; n < 50; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const timeline = await readTimeline(session, candidate);
    if (!timeline) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}


const WATCH_DELAY_MS = 2500;
/** How long to keep watching the chain after the call itself failed without a clear answer. */
const WATCH_GRACE_MS = 15_000;

/**
 * The live challenge of a work, read from the contract's own storage
 * (`ActiveChallenge(work_id, id)`), or null when none is live. This is the same
 * record `issue_challenge` returns, so the code never has to be guessed.
 */
export async function readActiveChallenge(session: WalletSession, slug: string): Promise<ChallengeRecord | null> {
  const timeline = await readTimeline(session, slug);
  const id = timeline?.work.activeChallengeId;
  if (!timeline || !id || timeline.status === "sealed") return null;
  const config = walletConfig();
  const key = xdr.ScVal.scvVec([
    nativeToScVal("ActiveChallenge", { type: "symbol" }),
    nativeToScVal(timeline.workId, { type: "string" }),
    nativeToScVal(BigInt(id), { type: "u64" }),
  ]);
  let entry: rpc.Api.LedgerEntryResult;
  try {
    entry = await new rpc.Server(config.rpcUrl).getContractData(config.contractId, key, rpc.Durability.Temporary);
  } catch (error) {
    // The entry is gone (used or expired) between the two reads.
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
  if (entry.val.type !== "contractData") return null;
  return decodeChallenge(scValToNative(entry.val.contractData.val));
}

type Issued = { challenge: ChallengeRecord } | { error: unknown };

/**
 * Asks for a new code (one confirmation) and returns it as soon as it exists.
 *
 * The relayer's answer is sometimes very late or never arrives although the
 * call was included within seconds. So while the call is pending this also
 * watches the chain, and takes the new challenge from there when it shows up
 * first. Asking again instead would cost the artist a second confirmation.
 */
export async function issueChallengeWatched(session: WalletSession, slug: string): Promise<ChallengeRecord> {
  const workId = workIdFor(session, slug);
  const before = (await readTimeline(session, slug))?.work.activeChallengeId ?? null;
  let finished = false;
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  const fromChain = (async (): Promise<Issued | null> => {
    while (!finished) {
      await pause(WATCH_DELAY_MS);
      try {
        const challenge = await readActiveChallenge(session, slug);
        if (challenge && challenge.challengeId !== before) return { challenge };
      } catch {
        // Could not read: keep watching.
      }
    }
    return null;
  })();
  const fromCall: Promise<Issued> = artistClient(session)
    .issueChallenge(workId, { caller: session.address })
    .then(
      (result) => ({ challenge: result.challenge }),
      (error: unknown) => ({ error }),
    );

  try {
    const first = await Promise.race([fromCall, fromChain]);
    if (first && "challenge" in first) return first.challenge;
    const failure = first && "error" in first ? first.error : new Error("issue challenge: no outcome");
    // A dismissed prompt or a refusal by the contract is final. Anything else may still land.
    if (isCancelled(failure) || isRefusal(failure)) throw failure;
    const late = await Promise.race([fromChain, pause(WATCH_GRACE_MS).then(() => null)]);
    if (late && "challenge" in late) return late.challenge;
    throw failure;
  } finally {
    finished = true;
  }
}
