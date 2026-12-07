"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import type { VerificationTimeline } from "@hisseki/sdk";
import { Stepper, type StepperStep } from "@/components/studio";
import { Button } from "@/components/ui/button";
import { InProcessPill, SealedPill } from "@/components/ui/pills";
import { sha256File } from "@/lib/client/hash";
import { readImageInfo } from "@/lib/client/media";
import type { WalletSession } from "@/lib/wallet";
import type { WorkFiles } from "../_lib/actions";
import { publishEvidence, type EvidenceKind } from "../_lib/api";
import { MIN_MILESTONES_TO_SEAL } from "../_lib/chain";
import { ApiFailure, artistMessage, isCancelled, logFailure } from "../_lib/errors";
import { clearChallenge, forgetFile, loadChallenge, type LocalFile } from "../_lib/local-store";
import { Notice, StudioPage } from "./shell";
import { hasEvidence } from "./use-work";

export function workTitle(files: WorkFiles | null, slug: string) {
  return files?.title || slug;
}

export function stepsFor(timeline: VerificationTimeline): StepperStep[] {
  const count = timeline.milestoneCount;
  if (timeline.status === "sealed") {
    return [
      { label: "Start", status: "complete" },
      { label: "Progress", status: "complete" },
      { label: "Seal", status: "complete" },
    ];
  }
  return [
    { label: "Start", status: count >= 1 ? "complete" : "active" },
    { label: "Progress", status: count >= MIN_MILESTONES_TO_SEAL ? "complete" : count >= 1 ? "active" : "pending" },
    { label: "Seal", status: count >= MIN_MILESTONES_TO_SEAL ? "active" : "pending" },
  ];
}

export function WorkHeader({
  slug,
  title,
  timeline,
  crumb,
}: {
  slug: string;
  title: string;
  timeline: VerificationTimeline;
  crumb?: string;
}) {
  const sealed = timeline.status === "sealed";
  const hub = `/studio/works/${encodeURIComponent(slug)}`;
  return (
    <>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <nav className="text-mono-s text-secondary" aria-label="Breadcrumb">
            <Link href="/studio" className="hover:underline">
              My works
            </Link>{" "}
            /{" "}
            {crumb ? (
              <>
                <Link href={hub} className="hover:underline">
                  {title}
                </Link>{" "}
                / {crumb}
              </>
            ) : (
              title
            )}
          </nav>
          <h1 className="truncate text-display-l text-ink">{crumb ?? title}</h1>
        </div>
        <div className="flex items-center gap-2">
          {sealed ? (
            <SealedPill />
          ) : (
            <InProcessPill>
              {timeline.milestoneCount === 0 ? "Draft" : `In process · ${timeline.milestoneCount} saved`}
            </InProcessPill>
          )}
        </div>
      </div>
      <Stepper steps={stepsFor(timeline)} className="rounded-lg border border-hairline bg-canvas px-4 py-4 md:px-6" />
    </>
  );
}

export function WorkMessage({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <StudioPage narrow>
      <div className="flex flex-col gap-3 rounded-lg border border-hairline bg-canvas p-8">
        <h1 className="text-display-m text-ink">{title}</h1>
        <div className="text-body-m text-secondary">{children}</div>
        {action}
      </div>
    </StudioPage>
  );
}

/** A file anchored on Stellar whose upload has not been registered yet. */
export interface PendingUpload {
  key: string;
  kind: EvidenceKind;
  milestoneIndex?: number;
  label: string;
  anchored: string[];
  local: LocalFile | null;
}

/** Anchored slots without a published file, matched with files kept on this device. */
export function pendingUploads(
  timeline: VerificationTimeline,
  files: WorkFiles | null,
  local: LocalFile[],
): PendingUpload[] {
  if (!files) return [];
  const find = (kind: EvidenceKind, anchored: string[]) =>
    local.find((file) => file.kind === kind && anchored.includes(file.sha256)) ?? null;
  const pending: PendingUpload[] = [];
  for (const milestone of timeline.milestones) {
    if (hasEvidence(files, "milestone_capture", milestone.index)) continue;
    pending.push({
      key: `capture-${milestone.index}`,
      kind: "milestone_capture",
      milestoneIndex: milestone.index,
      label: `the capture for M${milestone.index + 1}`,
      anchored: milestone.evidenceHashes,
      local: find("milestone_capture", milestone.evidenceHashes),
    });
  }
  const seal = timeline.seal;
  if (seal) {
    if (!hasEvidence(files, "final_export")) {
      const anchored = [seal.finalExportHash];
      pending.push({ key: "final", kind: "final_export", label: "the final export", anchored, local: find("final_export", anchored) });
    }
    if (seal.timelapseHash && !hasEvidence(files, "timelapse")) {
      const anchored = [seal.timelapseHash];
      pending.push({ key: "timelapse", kind: "timelapse", label: "the timelapse", anchored, local: find("timelapse", anchored) });
    }
  }
  return pending;
}

/**
 * Publishes an anchored file. The chain write already happened, so this never
 * records anything on-chain again; it only uploads and registers the bytes.
 */
export async function publishPending(session: WalletSession, slug: string, item: PendingUpload, file: LocalFile) {
  await publishEvidence(session, {
    slug,
    kind: item.kind,
    milestoneIndex: item.milestoneIndex,
    blob: file.blob,
    name: file.name,
    width: file.width,
    height: file.height,
  });
  await forgetFile(file.key);
}

/** Retry control for one pending upload: uses the kept file, or asks for the same file again. */
export function RetryUpload({
  session,
  slug,
  item,
  onDone,
}: {
  session: WalletSession;
  slug: string;
  item: PendingUpload;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const run = async (file: LocalFile) => {
    setBusy(true);
    setError(null);
    try {
      await publishPending(session, slug, item, file);
      onDone();
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("retry upload", failure);
      setError(artistMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const chosen = async (picked: File | undefined) => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const sha256 = await sha256File(picked);
      if (!item.anchored.includes(sha256)) {
        setError(artistMessage(new ApiFailure(422, "hash_mismatch", "")));
        setBusy(false);
        return;
      }
      const info = picked.type.startsWith("image/") ? await readImageInfo(picked).catch(() => null) : null;
      await run({
        key: "",
        workId: "",
        kind: item.kind,
        sha256,
        blob: picked,
        name: picked.name,
        type: picked.type,
        width: info?.width ?? null,
        height: info?.height ?? null,
        savedAt: Date.now(),
      });
    } catch (failure) {
      logFailure("hash retry file", failure);
      setError(artistMessage(failure));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1.5">
      {item.local ? (
        <Button kind="outline" onClick={() => void run(item.local!)} disabled={busy}>
          {busy ? "Uploading…" : "Retry upload"}
        </Button>
      ) : (
        <>
          <Button kind="outline" icon="upload" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? "Uploading…" : "Choose the same file"}
          </Button>
          <input
            ref={input}
            type="file"
            className="sr-only"
            tabIndex={-1}
            accept={item.kind === "timelapse" ? "video/mp4,video/quicktime,.mp4,.mov" : "image/png,image/jpeg,image/webp,image/tiff"}
            onChange={(event) => {
              void chosen(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </>
      )}
      {error && <span className="text-body-s text-review">{error}</span>}
    </div>
  );
}

/** Banner listing every pending upload with its retry control. */
export function PendingUploads({
  session,
  slug,
  items,
  onDone,
}: {
  session: WalletSession;
  slug: string;
  items: PendingUpload[];
  onDone: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => (
        <Notice key={item.key} tone="error" action={<RetryUpload session={session} slug={slug} item={item} onDone={onDone} />}>
          <span className="font-medium">Recorded, but {item.label} is not published yet.</span>{" "}
          {item.local
            ? "Your file is kept on this device. Retry when your connection is back."
            : "Choose exactly the same file to publish it. Its record is already safe."}
        </Notice>
      ))}
    </div>
  );
}

/**
 * The live challenge for this work, restored from this device when the chain
 * still lists it as active. A consumed or replaced challenge is forgotten.
 */
export function restoreChallenge(workId: string, timeline: VerificationTimeline) {
  const stored = loadChallenge(workId);
  const active = timeline.work.activeChallengeId;
  if (stored && active && stored.challenge.challengeId === active) return { live: stored, foreign: false };
  if (stored) {
    // An RPC node may lag a few seconds behind the call that issued it.
    const fresh = Date.now() / 1000 - stored.challenge.issuedAt < 30;
    if (fresh && !timeline.milestones.some((m) => m.challengeId === stored.challenge.challengeId)) {
      return { live: stored, foreign: false };
    }
    clearChallenge(workId);
  }
  return { live: null, foreign: !!active && timeline.status !== "sealed" };
}
