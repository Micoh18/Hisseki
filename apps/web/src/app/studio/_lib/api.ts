"use client";

import { signProof, type ProofChallenge, type WalletSession } from "@/lib/wallet";
import { ApiFailure } from "./errors";
import { sniffEvidenceType } from "./sniff";

/* Client for the off-chain API (Contract B). */

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      cache: "no-store",
      headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
    });
  } catch (error) {
    throw new ApiFailure(0, "network", error instanceof Error ? error.message : "fetch failed");
  }
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: { code?: string; message?: string } })
    | null;
  if (!response.ok) {
    const retryAfter = Number(response.headers.get("retry-after"));
    throw new ApiFailure(
      response.status,
      body?.error?.code ?? "http_error",
      body?.error?.message ?? `HTTP ${response.status}`,
      retryAfter > 0 ? retryAfter : undefined,
    );
  }
  return body as T;
}

// ---------------------------------------------------------------- proof of control

const PROOF_KEY = "hisseki.studio.proof.v1";
/** Do not start a write with a proof that expires sooner than this. */
const PROOF_MARGIN_MS = 90_000;

interface CachedProof {
  address: string;
  proof: string;
  expiresAtMs: number;
}

function cachedProof(address: string): string | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(PROOF_KEY) ?? "null") as CachedProof | null;
    if (cached?.address === address && cached.expiresAtMs - PROOF_MARGIN_MS > Date.now()) return cached.proof;
  } catch {
    // ignore
  }
  return null;
}

/** Drops the cached proof of control (sign-out). */
export function forgetProof() {
  try {
    sessionStorage.removeItem(PROOF_KEY);
  } catch {
    // ignore
  }
}

/**
 * A signed proof of control. One confirmation covers every off-chain write
 * for the next few minutes.
 */
async function proofFor(session: WalletSession): Promise<string> {
  const cached = cachedProof(session.address);
  if (cached) return cached;
  const challenge = await call<ProofChallenge & { expiresAt: string }>(
    `/api/proof?address=${encodeURIComponent(session.address)}`,
  );
  const proof = await signProof(session, challenge);
  try {
    const entry: CachedProof = { address: session.address, proof, expiresAtMs: Date.parse(challenge.expiresAt) };
    sessionStorage.setItem(PROOF_KEY, JSON.stringify(entry));
  } catch {
    // ignore
  }
  return proof;
}

async function withProof<T>(session: WalletSession, run: (proof: string) => Promise<T>): Promise<T> {
  try {
    return await run(await proofFor(session));
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 401) {
      forgetProof();
      return run(await proofFor(session));
    }
    throw error;
  }
}

// ---------------------------------------------------------------- routes

export function registerArtist(session: WalletSession, alias: string) {
  return withProof(session, (proof) =>
    call<{ artist: { alias: string } }>("/api/artists", {
      method: "POST",
      body: JSON.stringify({ address: session.address, alias, proof }),
    }),
  );
}

export function registerWork(session: WalletSession, slug: string, title: string | null) {
  return withProof(session, (proof) =>
    call<{ work: { slug: string; title: string | null } }>("/api/works", {
      method: "POST",
      body: JSON.stringify({ artist: session.address, slug, title: title || undefined, proof }),
    }),
  );
}

export type ChainSummary =
  | {
      state: "found";
      status: "in_process" | "sealed";
      milestoneCount: number;
      openedAt: number;
      lastMilestoneAt: number | null;
      sealedAt: number | null;
      spanSeconds: number;
    }
  | { state: "not_found" }
  | { state: "unavailable" };

export interface StudioWork {
  artist: string;
  slug: string;
  title: string | null;
  medium: string;
  moderation: "none" | "under_review" | "revoked" | "hidden";
  createdAt: string;
  evidence: { captures: (number | null)[]; finalExport: boolean; timelapse: boolean };
  markerCount: number;
  chain: ChainSummary;
}

export async function listWorks(address: string): Promise<StudioWork[]> {
  const { works } = await call<{ works: StudioWork[] }>(`/api/studio/works?artist=${encodeURIComponent(address)}`);
  return works;
}

export type EvidenceKind = "milestone_capture" | "final_export" | "timelapse";

interface UploadTicket {
  uploadUrl: string;
  storagePath: string;
  mimeType: string;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  tif: "image/tiff",
  tiff: "image/tiff",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

/** Some systems leave `File.type` empty (TIFF, MOV); fall back to the extension. */
export function mimeOf(blob: Blob, name: string): string {
  if (blob.type) return blob.type;
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
}

/**
 * Uploads a file whose SHA-256 is already anchored on Stellar and registers
 * it. The server re-hashes the stored bytes and keeps them only if they match.
 */
export async function publishEvidence(
  session: WalletSession,
  input: {
    slug: string;
    kind: EvidenceKind;
    milestoneIndex?: number;
    blob: Blob;
    name: string;
    width?: number | null;
    height?: number | null;
  },
): Promise<void> {
  // The server compares the declared type with the stored bytes, so declare what the bytes say.
  const mimeType = (await sniffEvidenceType(input.blob).catch(() => null)) ?? mimeOf(input.blob, input.name);
  const requestTicket = () =>
    withProof(session, (proof) =>
      call<UploadTicket>("/api/evidence/upload-url", {
        method: "POST",
        body: JSON.stringify({
          artist: session.address,
          slug: input.slug,
          kind: input.kind,
          milestoneIndex: input.milestoneIndex,
          mimeType,
          byteSize: input.blob.size,
          proof,
        }),
      }),
    );

  // A URL is issued only once the server sees the fingerprint on Stellar.
  let ticket: UploadTicket;
  for (let attempt = 0; ; attempt += 1) {
    try {
      ticket = await requestTicket();
      break;
    } catch (error) {
      // An earlier attempt already published this slot.
      if (error instanceof ApiFailure && error.code === "already_registered") return;
      // The server reads a node that has not seen the new ledger yet.
      if (error instanceof ApiFailure && error.code === "not_anchored_yet" && attempt < NOT_ANCHORED_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, NOT_ANCHORED_DELAY_MS));
        continue;
      }
      throw error;
    }
  }

  let upload: Response;
  try {
    upload = await fetch(ticket.uploadUrl, {
      method: "PUT",
      headers: { "content-type": ticket.mimeType, "x-upsert": "false", "cache-control": "max-age=3600" },
      body: input.blob,
    });
  } catch (error) {
    throw new ApiFailure(0, "network", error instanceof Error ? error.message : "upload failed");
  }
  if (!upload.ok) throw new ApiFailure(upload.status, "upload_failed", `Storage answered HTTP ${upload.status}`);

  const register = () =>
    call("/api/evidence", {
      method: "POST",
      body: JSON.stringify({
        artist: session.address,
        slug: input.slug,
        kind: input.kind,
        milestoneIndex: input.milestoneIndex,
        storagePath: ticket.storagePath,
        width: input.width ?? undefined,
        height: input.height ?? undefined,
      }),
    });

  for (let attempt = 0; ; attempt += 1) {
    try {
      await register();
      return;
    } catch (error) {
      // Another attempt already registered this slot: the file is published.
      if (error instanceof ApiFailure && error.code === "already_registered") return;
      // The server reads a node that has not seen the new ledger yet; the object is kept.
      if (error instanceof ApiFailure && error.code === "not_anchored_yet" && attempt < NOT_ANCHORED_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, NOT_ANCHORED_DELAY_MS));
        continue;
      }
      throw error;
    }
  }
}

const NOT_ANCHORED_RETRIES = 6;
const NOT_ANCHORED_DELAY_MS = 2500;

export function saveMarkers(
  session: WalletSession,
  slug: string,
  markers: { milestoneIndex: number | null; atSeconds: number }[],
) {
  return withProof(session, (proof) =>
    call<{ markers: unknown[] }>("/api/works/markers", {
      method: "PUT",
      body: JSON.stringify({ artist: session.address, slug, markers, proof }),
    }),
  );
}
