import type { HissekiNetwork, VerificationTimeline } from "@hisseki/sdk";
import { ledgerUrl } from "./hisseki";
import type { EvidenceFile, HashCheck, ModerationState, OffchainLookup, TimelapseMarker } from "./offchain";

/**
 * Result of re-hashing a published file against the digest anchored on-chain.
 * `unchecked` means the view was built without the check (see `checkViewFiles`);
 * only `match` may ever be presented as "verified".
 */
export type FileCheck = HashCheck | "unchecked";

/** One row of the public timeline: an on-chain milestone or the closing seal. */
export interface TimelineEntry {
  kind: "milestone" | "seal";
  /** M1, M2… The seal is numbered after the last milestone. */
  ordinal: number;
  label: string;
  challengeCode: string;
  /** On-chain challenge nonce (u64 as a string). Part of the code's preimage. */
  challengeId: string;
  /** 16-byte challenge salt, lowercase hex. Part of the code's preimage. */
  salt: string;
  /** Ledger, and its close time, where the challenge was issued. */
  issuedLedger: number;
  issuedAt: number;
  /** Ledger where the milestone or seal was recorded. */
  ledger: number;
  ledgerUrl: string | null;
  timestamp: number;
  /** Seconds since the previous entry; null for the first one. */
  gapSeconds: number | null;
  /** Anchored SHA-256 digests for this entry. */
  hashes: { label: string; sha256: string }[];
  /** Off-chain file whose bytes should hash to the first anchored digest. */
  image: EvidenceFile | null;
  /** Re-hash result for `image`; null when no file was published for this entry. */
  imageCheck: FileCheck | null;
  marker: TimelapseMarker | null;
}

export interface VerificationView {
  workId: string;
  artist: string;
  slug: string;
  network: HissekiNetwork;
  contractId: string;
  contractUrl: string;
  status: "in_process" | "sealed";
  moderation: ModerationState;
  title: string | null;
  artistAlias: string | null;
  artistHandle: string | null;
  medium: string;
  entries: TimelineEntry[];
  spanSeconds: number;
  distinctLedgers: number;
  /** Milestones recorded on-chain (the seal is not counted). */
  milestoneCount: number;
  /**
   * Final export when sealed, otherwise the latest milestone capture. Null when
   * that file is missing or its bytes do not match the anchored digest: a
   * mismatching file is never shown as the artwork.
   */
  heroImage: EvidenceFile | null;
  /** Re-hash result for `heroImage` (or for the withheld file when it mismatched). */
  heroCheck: FileCheck | null;
  /** Published files whose bytes do not match the digest on Stellar, e.g. "M2 capture". */
  mismatchedFiles: string[];
  heroChallengeCode: string | null;
  heroLedger: number | null;
  timelapse: EvidenceFile | null;
  timelapseHash: string | null;
  /** False when Supabase is not provisioned: only on-chain data is shown. */
  offchainAvailable: boolean;
  /** Work exists on-chain but was never registered in the Hisseki studio. */
  registeredInStudio: boolean;
}

export function buildVerificationView(
  timeline: VerificationTimeline,
  artist: string,
  slug: string,
  offchain: OffchainLookup,
): VerificationView {
  const work = offchain.kind === "found" ? offchain.work : null;
  const evidence = work?.evidence ?? [];
  const markers = work?.markers ?? [];

  const captureFor = (index: number) =>
    evidence.find((file) => file.kind === "milestone_capture" && file.milestoneIndex === index) ?? null;
  const fileOf = (kind: EvidenceFile["kind"]) => evidence.find((file) => file.kind === kind) ?? null;
  const markerFor = (index: number | null) => markers.find((marker) => marker.milestoneIndex === index) ?? null;

  const entries: TimelineEntry[] = timeline.milestones.map((milestone, position) => {
    const previous = timeline.milestones[position - 1];
    return {
      kind: "milestone",
      ordinal: position + 1,
      label: milestone.label,
      challengeCode: milestone.challengeCode,
      challengeId: milestone.challengeId,
      salt: milestone.salt,
      issuedLedger: milestone.challengeIssuedLedger,
      issuedAt: milestone.challengeIssuedAt,
      ledger: milestone.ledger,
      ledgerUrl: ledgerUrl(timeline.network, milestone.ledger),
      timestamp: milestone.timestamp,
      gapSeconds: previous ? milestone.timestamp - previous.timestamp : null,
      hashes: milestone.evidenceHashes.map((sha256, i) => ({
        label: milestone.evidenceHashes.length > 1 ? `Capture ${i + 1}` : "Capture",
        sha256,
      })),
      image: captureFor(milestone.index),
      imageCheck: captureFor(milestone.index) ? "unchecked" : null,
      marker: markerFor(milestone.index),
    };
  });

  const seal = timeline.seal;
  const finalExport = fileOf("final_export");
  if (seal) {
    const last = timeline.milestones[timeline.milestones.length - 1];
    const hashes = [{ label: "Final export", sha256: seal.finalExportHash }];
    if (seal.timelapseHash) hashes.push({ label: "Timelapse", sha256: seal.timelapseHash });
    entries.push({
      kind: "seal",
      ordinal: timeline.milestones.length + 1,
      label: "Final export",
      challengeCode: seal.challengeCode,
      challengeId: seal.challengeId,
      salt: seal.challengeSalt,
      issuedLedger: seal.challengeIssuedLedger,
      issuedAt: seal.challengeIssuedAt,
      ledger: seal.sealedLedger,
      ledgerUrl: ledgerUrl(timeline.network, seal.sealedLedger),
      timestamp: seal.sealedAt,
      gapSeconds: last ? seal.sealedAt - last.timestamp : null,
      hashes,
      image: finalExport,
      imageCheck: finalExport ? "unchecked" : null,
      marker: markerFor(null),
    });
  }

  const lastMilestone = entries.filter((entry) => entry.kind === "milestone").at(-1) ?? null;
  const heroEntry = seal ? entries.at(-1)! : lastMilestone;

  return {
    workId: timeline.workId,
    artist,
    slug,
    network: timeline.network,
    contractId: timeline.contractId,
    contractUrl: timeline.explorer.contractUrl,
    status: timeline.status,
    moderation: work?.moderation ?? "none",
    title: work?.title ?? null,
    artistAlias: work?.artistAlias ?? null,
    artistHandle: work?.artistHandle ?? null,
    medium: timeline.work.medium,
    entries,
    spanSeconds: timeline.spanSeconds,
    distinctLedgers: new Set(entries.map((entry) => entry.ledger)).size,
    milestoneCount: timeline.milestones.length,
    heroImage: heroEntry?.image ?? null,
    heroCheck: heroEntry?.imageCheck ?? null,
    mismatchedFiles: [],
    heroChallengeCode: heroEntry?.challengeCode ?? null,
    heroLedger: heroEntry?.ledger ?? null,
    timelapse: fileOf("timelapse"),
    timelapseHash: seal?.timelapseHash ?? null,
    offchainAvailable: offchain.kind !== "unconfigured",
    registeredInStudio: offchain.kind === "found",
  };
}

/** Human label for the file attached to an entry, e.g. "M2 capture" or "final export". */
export function entryFileLabel(entry: Pick<TimelineEntry, "kind" | "ordinal">): string {
  return entry.kind === "seal" ? "final export" : `M${entry.ordinal} capture`;
}

/**
 * Applies re-hash results (one per entry, in order; null for entries without a
 * file) to a view. Pure, so the rules are testable without the network:
 * - every entry carries its own result;
 * - a hero file that mismatches is withdrawn from `heroImage`;
 * - every mismatching file is listed in `mismatchedFiles` for the page banner.
 */
export function applyFileChecks(view: VerificationView, checks: (HashCheck | null)[]): VerificationView {
  const entries = view.entries.map((entry, i) => ({ ...entry, imageCheck: entry.image ? (checks[i] ?? "unavailable") : null }));
  const heroEntry = entries.find((entry) => entry.kind === "seal") ?? entries.filter((entry) => entry.kind === "milestone").at(-1) ?? null;
  const heroCheck = heroEntry?.imageCheck ?? null;
  return {
    ...view,
    entries,
    heroImage: heroCheck === "mismatch" ? null : (heroEntry?.image ?? null),
    heroCheck,
    mismatchedFiles: entries.filter((entry) => entry.imageCheck === "mismatch").map(entryFileLabel),
  };
}
