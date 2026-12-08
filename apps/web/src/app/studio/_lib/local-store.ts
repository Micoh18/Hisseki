"use client";

import type { ChallengeRecord } from "@hisseki/sdk";

/*
 * What the studio keeps on this device between reloads:
 * - the live challenge (code, salt, expiry): the chain only exposes its id;
 * - the seal draft (hashes and markers);
 * - the files themselves (IndexedDB), so an upload that failed after the
 *   chain write can be retried without asking for the file again.
 */

export type ChallengePurpose = "milestone" | "seal";

export interface StoredChallenge {
  challenge: ChallengeRecord;
  purpose: ChallengePurpose;
}

const CHALLENGES_KEY = "hisseki.studio.challenges.v1";
const SEAL_DRAFTS_KEY = "hisseki.studio.seal-drafts.v1";

function readMap<T>(key: string): Record<string, T> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeMap<T>(key: string, map: Record<string, T>) {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Storage full or unavailable: the flow still works, it just will not survive a reload.
  }
}

export function loadChallenge(workId: string): StoredChallenge | null {
  const stored = readMap<StoredChallenge>(CHALLENGES_KEY)[workId];
  return stored?.challenge?.challengeId ? stored : null;
}

export function saveChallenge(workId: string, stored: StoredChallenge) {
  const map = readMap<StoredChallenge>(CHALLENGES_KEY);
  map[workId] = stored;
  writeMap(CHALLENGES_KEY, map);
}

export function clearChallenge(workId: string) {
  const map = readMap<StoredChallenge>(CHALLENGES_KEY);
  delete map[workId];
  writeMap(CHALLENGES_KEY, map);
}

export interface SealDraft {
  exportSha?: string;
  /** Closing code the export was made for; a new code invalidates it. */
  exportCode?: string;
  exportWidth?: number | null;
  exportHeight?: number | null;
  exportName?: string;
  timelapseSha?: string;
  timelapseName?: string;
  durationSeconds?: number | null;
  markers?: { milestoneIndex: number | null; atSeconds: number }[];
  /** Markers already saved off-chain after the seal. */
  markersSaved?: boolean;
}

export function loadSealDraft(workId: string): SealDraft {
  return readMap<SealDraft>(SEAL_DRAFTS_KEY)[workId] ?? {};
}

export function saveSealDraft(workId: string, draft: SealDraft) {
  const map = readMap<SealDraft>(SEAL_DRAFTS_KEY);
  map[workId] = draft;
  writeMap(SEAL_DRAFTS_KEY, map);
}

export function clearSealDraft(workId: string) {
  const map = readMap<SealDraft>(SEAL_DRAFTS_KEY);
  delete map[workId];
  writeMap(SEAL_DRAFTS_KEY, map);
}

// ---------------------------------------------------------------- files (IndexedDB)

export type LocalFileKind = "milestone_capture" | "final_export" | "timelapse";

export interface LocalFile {
  key: string;
  workId: string;
  kind: LocalFileKind;
  sha256: string;
  blob: Blob;
  name: string;
  type: string;
  width: number | null;
  height: number | null;
  savedAt: number;
}

const DB_NAME = "hisseki-studio";
const STORE = "files";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: "key" });
      store.createIndex("workId", "workId");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function localFileKey(workId: string, kind: LocalFileKind, sha256: string) {
  return `${workId}#${kind}#${sha256}`;
}

/**
 * Keeps a copy of the file on this device. Returns false when it could not be
 * stored (no IndexedDB, quota exceeded, private mode): callers that need the
 * file later, like sealing, must not go on without it.
 */
export async function keepFile(entry: Omit<LocalFile, "key" | "savedAt">): Promise<boolean> {
  const record: LocalFile = { ...entry, key: localFileKey(entry.workId, entry.kind, entry.sha256), savedAt: Date.now() };
  try {
    await withStore("readwrite", (store) => store.put(record));
    return true;
  } catch {
    return false;
  }
}

/** Keys of the files this device still holds for a work. */
export async function keptKeys(workId: string): Promise<Set<string>> {
  return new Set((await localFiles(workId)).map((file) => file.key));
}

/** Shown when the device could not keep a file that sealing needs. */
export const FILE_NOT_KEPT =
  "This device could not keep a copy of the file (storage full or private browsing). Hisseki needs it to publish your work after sealing. Free some space or use a normal window, then choose the file again.";

export async function localFiles(workId: string): Promise<LocalFile[]> {
  try {
    return await withStore("readonly", (store) => store.index("workId").getAll(workId) as IDBRequest<LocalFile[]>);
  } catch {
    return [];
  }
}

export async function forgetFile(key: string): Promise<void> {
  try {
    await withStore("readwrite", (store) => store.delete(key));
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------- unfinished registrations

/** A work opened on-chain whose off-chain registration has not succeeded yet. */
export interface UnregisteredWork {
  slug: string;
  title: string | null;
  medium: string;
  openedAt: number;
}

const UNREGISTERED_KEY = "hisseki.studio.unregistered.v1";

export function loadUnregistered(address: string): UnregisteredWork[] {
  return readMap<UnregisteredWork[]>(UNREGISTERED_KEY)[address] ?? [];
}

export function rememberUnregistered(address: string, work: UnregisteredWork) {
  const map = readMap<UnregisteredWork[]>(UNREGISTERED_KEY);
  map[address] = [work, ...(map[address] ?? []).filter((item) => item.slug !== work.slug)];
  writeMap(UNREGISTERED_KEY, map);
}

export function forgetUnregistered(address: string, slug: string) {
  const map = readMap<UnregisteredWork[]>(UNREGISTERED_KEY);
  map[address] = (map[address] ?? []).filter((item) => item.slug !== slug);
  writeMap(UNREGISTERED_KEY, map);
}

// ---------------------------------------------------------------- sign-out

function dropPrefixed<T>(key: string, prefix: string) {
  const map = readMap<T>(key);
  for (const id of Object.keys(map)) if (id.startsWith(prefix)) delete map[id];
  writeMap(key, map);
}

/**
 * Forgets everything this device kept for one artist: live challenges, seal
 * drafts, unfinished registrations and the kept files (IndexedDB). Work ids
 * are `artist/slug`, so the artist's entries share the `artist/` prefix.
 */
export async function forgetArtistData(address: string): Promise<void> {
  const prefix = `${address}/`;
  dropPrefixed<StoredChallenge>(CHALLENGES_KEY, prefix);
  dropPrefixed<SealDraft>(SEAL_DRAFTS_KEY, prefix);
  const unregistered = readMap<UnregisteredWork[]>(UNREGISTERED_KEY);
  delete unregistered[address];
  writeMap(UNREGISTERED_KEY, unregistered);
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const range = IDBKeyRange.bound(prefix, prefix + String.fromCharCode(0xffff));
        store.delete(range);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // No IndexedDB: nothing was kept.
  }
}
