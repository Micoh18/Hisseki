import "server-only";
import { createHash } from "node:crypto";
import { MAX_SLUG_BYTES } from "@hisseki/sdk";
import type { Database } from "./database.types";
import { ApiError } from "./http";

export type EvidenceKind = Database["public"]["Enums"]["evidence_kind"];

/** Stellar account (G…) or contract (C…) strkey, same rule as the `artists.address` check. */
export const ADDRESS_RE = /^[GC][A-Z2-7]{55}$/;

const MB = 1024 * 1024;

export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "image/tiff"] as const;
export const VIDEO_MIME_TYPES = ["video/mp4", "video/quicktime"] as const;
export type EvidenceMimeType = (typeof IMAGE_MIME_TYPES)[number] | (typeof VIDEO_MIME_TYPES)[number];

export const EXTENSION: Record<EvidenceMimeType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/tiff": "tiff",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

interface KindRule {
  mimeTypes: readonly EvidenceMimeType[];
  maxBytes: number;
}

/**
 * Contract B limits. `clean_export` exists in the schema but nothing anchors
 * its digest on-chain, so the evidence routes do not accept it.
 */
export const KIND_RULES: Record<Exclude<EvidenceKind, "clean_export">, KindRule> = {
  milestone_capture: { mimeTypes: IMAGE_MIME_TYPES, maxBytes: 25 * MB },
  final_export: { mimeTypes: IMAGE_MIME_TYPES, maxBytes: 25 * MB },
  timelapse: { mimeTypes: VIDEO_MIME_TYPES, maxBytes: 200 * MB },
};
export type RegistrableKind = keyof typeof KIND_RULES;

/** Same bound as the `milestone_index` checks in the schema (contract cap is 64 milestones). */
export const MAX_MILESTONE_INDEX = 63;

function fail(field: string, message: string): never {
  throw new ApiError(400, "invalid_input", `${field}: ${message}`);
}

export function address(value: unknown, field = "address"): string {
  if (typeof value !== "string" || !ADDRESS_RE.test(value)) {
    fail(field, "must be a Stellar G… or C… address (56 characters).");
  }
  return value;
}

/** On-chain slug rule (`validate_slug`): 1..=64 UTF-8 bytes, no "/". Control characters are refused too. */
export function slug(value: unknown, field = "slug"): string {
  if (typeof value !== "string") fail(field, "must be a string.");
  const bytes = Buffer.byteLength(value, "utf8");
  if (bytes < 1 || bytes > MAX_SLUG_BYTES) fail(field, `must be 1 to ${MAX_SLUG_BYTES} bytes.`);
  if (value.includes("/")) fail(field, 'must not contain "/".');
  if (/[\u0000-\u001f\u007f]/.test(value)) fail(field, "must not contain control characters.");
  return value;
}

function boundedText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") fail(field, "must be a string.");
  const trimmed = value.trim().normalize("NFC");
  const length = [...trimmed].length;
  if (length < 1 || length > max) fail(field, `must be 1 to ${max} characters.`);
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) fail(field, "must not contain control characters.");
  return trimmed;
}

export function alias(value: unknown): string {
  return boundedText(value, "alias", 40);
}

export function optionalTitle(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return boundedText(value, "title", 120);
}

export function kind(value: unknown): RegistrableKind {
  if (value === "clean_export") {
    throw new ApiError(
      422,
      "not_anchored",
      "kind: clean_export has no digest on Stellar, so it cannot be registered as evidence.",
    );
  }
  if (typeof value !== "string" || !(value in KIND_RULES)) {
    fail("kind", "must be milestone_capture, final_export or timelapse.");
  }
  return value as RegistrableKind;
}

/** `milestoneIndex` is required for captures and forbidden otherwise (mirrors the table check). */
export function milestoneIndexFor(kindValue: RegistrableKind, value: unknown): number | null {
  if (kindValue !== "milestone_capture") {
    if (value !== undefined && value !== null) fail("milestoneIndex", "is only allowed for milestone_capture.");
    return null;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_MILESTONE_INDEX) {
    fail("milestoneIndex", `must be an integer from 0 to ${MAX_MILESTONE_INDEX} (0 is M1).`);
  }
  return value;
}

export function mimeTypeFor(kindValue: RegistrableKind, value: unknown): EvidenceMimeType {
  const allowed = KIND_RULES[kindValue].mimeTypes;
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    fail("mimeType", `must be one of ${allowed.join(", ")} for ${kindValue}.`);
  }
  return value as EvidenceMimeType;
}

export function byteSizeFor(kindValue: RegistrableKind, value: unknown): number {
  const max = KIND_RULES[kindValue].maxBytes;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    fail("byteSize", "must be a positive integer.");
  }
  if (value > max) {
    throw new ApiError(413, "file_too_large", `byteSize: ${kindValue} files must be at most ${max / MB} MB.`);
  }
  return value;
}

export function optionalDimension(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 100_000) {
    fail(field, "must be an integer from 1 to 100000.");
  }
  return value;
}

export function proofString(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(401, "proof_required", "proof: sign a proof of control with GET /api/proof first.");
  }
  if (value.length > 8192) fail("proof", "is too long.");
  return value;
}

/**
 * Folder name for a slug inside Storage. Storage keys accept a narrow ASCII
 * set, while on-chain slugs may be any UTF-8. Safe slugs are kept verbatim;
 * others use a stable digest so the path stays unique per work.
 */
export function storageSlug(slugValue: string): string {
  const safe = /^[A-Za-z0-9._-]{1,64}$/.test(slugValue) && !/^\.+$/.test(slugValue) && !slugValue.startsWith("_h_");
  if (safe) return slugValue;
  return `_h_${createHash("sha256").update(slugValue, "utf8").digest("hex").slice(0, 32)}`;
}
