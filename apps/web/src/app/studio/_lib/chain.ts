"use client";

import { HissekiProtocolError, canonicalWorkId, type VerificationTimeline } from "@hisseki/sdk";
import { artistClient, type WalletSession } from "@/lib/wallet";

export const MEDIUMS = [
  { value: "digital", label: "Digital illustration" },
  { value: "painting", label: "Painting" },
  { value: "design", label: "Design" },
] as const;

/** Sealing unlocks after this many recorded milestones (app rule). */
export const MIN_MILESTONES_TO_SEAL = 2;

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

