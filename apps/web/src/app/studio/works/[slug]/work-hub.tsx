"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HissekiProtocolError, type VerificationTimeline } from "@hisseki/sdk";
import {
  ChallengeCard,
  Dropzone,
  MilestoneList,
  type HashedFile,
  type MilestoneListItem,
} from "@/components/studio";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useNowSeconds } from "@/lib/client/clock";
import { formatSpan, milestoneTitle } from "@/lib/format";
import { ledgerUrl } from "@/lib/hisseki";
import { artistClient, type WalletSession } from "@/lib/wallet";
import { walletConfig } from "@/lib/wallet/config";
import { Notice, StudioLoading, StudioPage, useStudioSession } from "../../_components/shell";
import { useWork } from "../../_components/use-work";
import {
  PendingUploads,
  WorkHeader,
  WorkMessage,
  pendingUploads,
  restoreChallenge,
  workTitle,
} from "../../_components/work-parts";
import type { WorkFiles } from "../../_lib/actions";
import { publishEvidence } from "../../_lib/api";
import { MIN_MILESTONES_TO_SEAL, milestoneLabel, milestoneName, readTimeline, settleWrite, issueChallengeWatched } from "../../_lib/chain";
import {
  CHAIN_UNREACHABLE,
  UNCONFIRMED_WRITE,
  artistMessage,
  isCancelled,
  isRefusal,
  logFailure,
} from "../../_lib/errors";
import {
  clearChallenge,
  forgetFile,
  keepFile,
  loadUnregistered,
  localFileKey,
  saveChallenge,
  type LocalFile,
  type StoredChallenge,
} from "../../_lib/local-store";
import { finishRegistration } from "../../_lib/register";
import { UNPUBLISHABLE_IMAGE, isPublishable } from "../../_lib/sniff";

export function WorkHub({ slug }: { slug: string }) {
  const session = useStudioSession();
  const { state, reload, workId } = useWork(session, slug);

  if (state.kind === "loading") return <StudioLoading label="Opening your work…" />;
  if (state.kind === "error") {
    return (
      <WorkMessage title="We could not open this work" action={<Button kind="outline" onClick={() => void reload()}>Try again</Button>}>
        {state.message}
      </WorkMessage>
    );
  }
  if (state.kind === "missing") {
    return (
      <WorkMessage
        title="This work is not in your studio"
        action={<ButtonLink href="/studio" kind="outline">Back to my works</ButtonLink>}
      >
        The link may be wrong, or the work belongs to another artist. You can only open works you started.
      </WorkMessage>
    );
  }
  return (
    <HubReady
      key={state.timeline.milestoneCount}
      session={session}
      slug={slug}
      workId={workId}
      timeline={state.timeline}
      files={state.files}
      local={state.local}
      reload={reload}
    />
  );
}

interface Optimistic {
  index: number;
  code: string;
  phase: "anchoring" | "publishing";
}

function HubReady({
  session,
  slug,
  workId,
  timeline,
  files,
  local,
  reload,
}: {
  session: WalletSession;
  slug: string;
  workId: string;
  timeline: VerificationTimeline;
  files: WorkFiles | null;
  local: LocalFile[];
  reload: () => Promise<void>;
}) {
  const [restored] = useState(() => restoreChallenge(workId, timeline));
  // HubReady mounts only after the chain read, in the browser, like restoreChallenge above.
  const [saved] = useState(() => readSaved(workId));
  useEffect(() => clearSaved(workId), [workId]);
  const [live, setLive] = useState<StoredChallenge | null>(restored.live);
  const [foreign, setForeign] = useState(restored.foreign);
  const [hashed, setHashed] = useState<HashedFile | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [optimistic, setOptimistic] = useState<Optimistic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const now = useNowSeconds();

  const title = workTitle(files, slug);
  const sealed = timeline.status === "sealed";
  const count = timeline.milestoneCount;
  const registered = files !== null;
  const network = walletConfig().network;
  const pending = pendingUploads(timeline, files, local);
  const milestoneChallenge = live?.purpose === "milestone" ? live : null;
  const expired = !!milestoneChallenge && now !== null && now >= milestoneChallenge.challenge.expiresAt;
  const canSeal = !sealed && count >= MIN_MILESTONES_TO_SEAL;
  const hub = `/studio/works/${encodeURIComponent(slug)}`;

  const requestChallenge = async () => {
    setRequesting(true);
    setError(null);
    try {
      const challenge = await issueChallengeWatched(session, slug);
      const stored: StoredChallenge = { challenge, purpose: "milestone" };
      saveChallenge(workId, stored);
      setLive(stored);
      setForeign(false);
      setHashed(null);
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("issue challenge", failure);
      setError(artistMessage(failure));
    } finally {
      setRequesting(false);
    }
  };

  const record = async () => {
    if (!milestoneChallenge || !hashed || recording) return;
    setRecording(true);
    setError(null);
    try {
      await recordFlow(milestoneChallenge.challenge, hashed);
    } finally {
      // The view normally remounts with the new milestone count; if the re-read
      // failed it does not, and the form must not stay locked.
      setOptimistic(null);
      setRecording(false);
    }
  };

  const recordFlow = async (challenge: StoredChallenge["challenge"], capture: HashedFile) => {
    // A hash anchored on Stellar is permanent: refuse a file the server would not publish.
    if (!(await isPublishable(capture.file, "image"))) {
      setError(UNPUBLISHABLE_IMAGE);
      return;
    }
    const lookup = async () => {
      const current = await readTimeline(session, slug);
      if (!current) throw new Error("work not found while recording");
      return current;
    };
    const findRecorded = async () =>
      (await lookup()).milestones.find((m) => m.challengeId === challenge.challengeId) ?? null;

    // Fresh read first: an earlier attempt with this code may have landed, and
    // the milestone number must come from the chain, not from this view.
    let current: VerificationTimeline;
    try {
      current = await lookup();
    } catch (failure) {
      logFailure("read before record", failure);
      setError(CHAIN_UNREACHABLE);
      return;
    }
    let milestone = current.milestones.find((m) => m.challengeId === challenge.challengeId) ?? null;

    const kept = {
      workId,
      kind: "milestone_capture" as const,
      sha256: capture.sha256,
      blob: capture.file,
      name: capture.file.name,
      type: capture.file.type,
      width: capture.width,
      height: capture.height,
    };
    const key = localFileKey(workId, kept.kind, kept.sha256);

    if (!milestone) {
      const index = current.milestoneCount;
      // Kept before the chain call, so a reload at any point can still publish it.
      await keepFile(kept);
      setOptimistic({ index, code: challenge.code, phase: "anchoring" });
      try {
        const result = await artistClient(session).recordMilestone(
          workId,
          challenge.challengeId,
          [capture.sha256],
          milestoneLabel(index),
          { artist: session.address },
        );
        // An unconfirmed result is only the simulated value: settle it on the chain.
        milestone = result.confirmed ? result.milestone : null;
        if (!milestone) throw new Error("recordMilestone returned an unconfirmed result");
      } catch (failure) {
        if (isCancelled(failure)) {
          // Nothing was sent. Keep the copy if an earlier milestone still needs this same file.
          if (!pending.some((item) => item.anchored.includes(capture.sha256))) await forgetFile(key);
          setError(artistMessage(failure));
          return;
        }
        logFailure("record milestone", failure);
        const settled = await settleWrite(findRecorded, isRefusal(failure));
        if (settled.kind === "landed") {
          milestone = settled.value;
        } else if (settled.kind === "absent") {
          // The contract refused it and the chain confirms nothing was recorded.
          if (!pending.some((item) => item.anchored.includes(capture.sha256))) await forgetFile(key);
          if (failure instanceof HissekiProtocolError && failure.code === "ChallengeNotFound") {
            clearChallenge(workId);
            setLive(null);
          }
          setError(artistMessage(failure));
          return;
        } else {
          // It may still land. The file and the code stay, so pressing Save again is safe.
          setError(UNCONFIRMED_WRITE);
          return;
        }
      }
    }

    // Recorded on Stellar. From here on, never record it again: only publish.
    clearChallenge(workId);
    setLive(null);
    if (milestone.evidenceHashes[0] !== capture.sha256) {
      setError(
        "This milestone was already saved with a different capture. Choose that same file under the pending uploads to publish it.",
      );
      await reload();
      return;
    }
    setOptimistic({ index: milestone.index, code: challenge.code, phase: "publishing" });
    try {
      await publishEvidence(session, {
        slug,
        kind: "milestone_capture",
        milestoneIndex: milestone.index,
        blob: capture.file,
        name: capture.file.name,
        width: capture.width,
        height: capture.height,
      });
      await forgetFile(key);
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("publish capture", failure);
    }
    // Reload remounts this view with the new milestone count; the next view says it was saved.
    markSaved(workId, milestone.index);
    await reload();
  };

  const finishSetup = async () => {
    setRegistering(true);
    setError(null);
    try {
      const pendingTitle = loadUnregistered(session.address).find((work) => work.slug === slug)?.title ?? null;
      await finishRegistration(session, slug, pendingTitle);
      await reload();
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("finish registration", failure);
      setError(artistMessage(failure));
    } finally {
      setRegistering(false);
    }
  };

  const items = milestoneItems(timeline, files, network, optimistic);

  return (
    <StudioPage>
      <WorkHeader slug={slug} title={title} timeline={timeline} />

      {!registered && (
        <Notice
          tone="error"
          action={
            <Button kind="ink" onClick={() => void finishSetup()} disabled={registering}>
              {registering ? "Finishing…" : "Finish setting up"}
            </Button>
          }
        >
          This work was opened but is not fully set up yet. Finish it before saving milestones.
        </Notice>
      )}

      <PendingUploads session={session} slug={slug} items={pending} onDone={() => void reload()} />

      {error && <Notice tone="error">{error}</Notice>}
      {saved !== null && !sealed && (
        <Notice
          tone="success"
          action={
            <ButtonLink href="/studio" kind="outline">
              Back to my works
            </ButtonLink>
          }
        >
          <span className="font-medium">M{saved + 1} is saved on Stellar.</span> Your work stays as a draft: come back
          when you have made progress and add the next milestone, or seal it once it is finished. Saved milestones are
          public; a draft only means the work is not sealed yet.
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          {sealed ? (
            <SealedPanel slug={slug} timeline={timeline} />
          ) : (
            <section className="flex flex-col gap-6 rounded-lg border border-hairline bg-canvas p-5 md:p-8">
              <div className="flex flex-col gap-1">
                <p className="text-overline text-vermilion">Active milestone · M{count + 1}</p>
                <h2 className="text-display-s text-ink">{count === 0 ? "Start" : "Progress"}</h2>
                <p className="text-body-s text-secondary">
                  Ask for a code, put it on your canvas, and save a capture where the code is visible.
                </p>
              </div>

              <Step n={1} title="Get your code" done={!!milestoneChallenge && !expired}>
                {live?.purpose === "seal" && (
                  <Notice
                    action={
                      <ButtonLink href={`${hub}/seal`} kind="outline">
                        Continue sealing
                      </ButtonLink>
                    }
                  >
                    You already asked for a closing code. Asking for a milestone code here replaces it.
                  </Notice>
                )}
                {foreign && !milestoneChallenge && (
                  <p className="text-body-s text-secondary">
                    A code was requested earlier on another device or tab. Ask for a new one here; it replaces the old
                    one.
                  </p>
                )}
                {milestoneChallenge ? (
                  <ChallengeCard
                      code={milestoneChallenge.challenge.code}
                      ledger={milestoneChallenge.challenge.issuedLedger}
                      issuedAt={milestoneChallenge.challenge.issuedAt}
                      expiresAt={milestoneChallenge.challenge.expiresAt}
                      ledgerUrl={ledgerUrl(network, milestoneChallenge.challenge.issuedLedger)}
                      onRequestNew={() => void requestChallenge()}
                      requestingNew={requesting}
                    />
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Button
                      kind="ink"
                      icon="key"
                      onClick={() => void requestChallenge()}
                      disabled={requesting || !registered || recording}
                    >
                      {requesting ? "Getting your code…" : "Get my code"}
                    </Button>
                    <span className="text-body-s text-secondary">Free. Valid for 30 minutes.</span>
                  </div>
                )}
              </Step>

              <Step n={2} title="Capture your canvas with the code visible" done={!!hashed}>
                <Dropzone
                  key={milestoneChallenge?.challenge.challengeId ?? "none"}
                  kind="image"
                  title="Drop the capture of your canvas"
                  hint="PNG, JPEG, WebP or TIFF up to 25 MB. The code must be readable in the image."
                  label={`Capture for M${count + 1}`}
                  expectedCode={milestoneChallenge?.challenge.code}
                  disabled={!milestoneChallenge || expired || recording}
                  onHashed={setHashed}
                  onCleared={() => setHashed(null)}
                />
              </Step>

              <Step n={3} title="Save the milestone" done={false}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Button
                    kind="ink"
                    size="l"
                    icon="check"
                    onClick={() => void record()}
                    disabled={!milestoneChallenge || !hashed || expired || recording || !registered}
                  >
                    {recording
                      ? optimistic?.phase === "publishing"
                        ? "Publishing your capture…"
                        : "Anchoring…"
                      : `Save M${count + 1} (free)`}
                  </Button>
                  <span className="text-body-s text-secondary">You confirm on your device. Nothing to pay.</span>
                </div>
              </Step>
            </section>
          )}

          <section className="flex flex-col gap-3">
            <h2 className="text-heading-s text-ink">Process</h2>
            <MilestoneList items={items} emptyText="No milestones yet. Your first one starts the record." />
          </section>
        </div>

        <aside className="flex flex-col gap-4 self-start rounded-lg border border-hairline bg-canvas p-5 md:p-6">
          <p className="text-overline text-secondary">Step 3</p>
          <h2 className="text-display-s text-ink">{sealed ? "Sealed" : "Close and seal"}</h2>
          <p className="text-body-s text-secondary">
            {sealed
              ? "The record is closed. Share the link so anyone can check the process."
              : canSeal
                ? "Add as many milestones as your process has, now or another day. Seal when the work is finished."
                : "Unlocks after your first milestone."}
          </p>
          <dl className="flex flex-col gap-2 rounded-md bg-subtle px-4 py-3 text-body-s">
            <div className="flex justify-between gap-2">
              <dt className="text-secondary">Milestones saved</dt>
              <dd className="font-mono text-ink">{count}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-secondary">Time span</dt>
              <dd className="font-mono text-ink">{spanText(timeline)}</dd>
            </div>
          </dl>
          {sealed ? (
            <ButtonLink href={`${hub}/share`} kind="ink" icon="link">
              Share
            </ButtonLink>
          ) : canSeal ? (
            <ButtonLink href={`${hub}/seal`} kind="ink">
              Close and seal
            </ButtonLink>
          ) : (
            <Button kind="ink" disabled>
              Close and seal
            </Button>
          )}
        </aside>
      </div>
    </StudioPage>
  );
}

function spanText(timeline: VerificationTimeline): string {
  const milestones = timeline.milestones;
  const end = timeline.seal?.sealedAt ?? milestones.at(-1)?.timestamp;
  const start = milestones[0]?.timestamp;
  if (!start || !end || end <= start) return "—";
  const span = formatSpan(end - start);
  return `${span.value} ${span.unit}`;
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-label-m text-ink">
          <span className="flex size-5 items-center justify-center rounded-full bg-subtle font-mono text-[11px]" aria-hidden>
            {n}
          </span>
          {title}
        </h3>
        {done && (
          <span className="inline-flex items-center gap-1 text-label-s text-verified">
            <Icon name="check" size={14} /> Done
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function SealedPanel({ slug, timeline }: { slug: string; timeline: VerificationTimeline }) {
  const seal = timeline.seal;
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-hairline bg-canvas p-5 md:p-8">
      <p className="text-overline text-vermilion">Sealed</p>
      <h2 className="text-display-s text-ink">This work is sealed</h2>
      <p className="text-body-s text-secondary">
        {timeline.milestoneCount} milestones and the closing code {seal?.challengeCode ?? ""} are recorded.{" "}
        {seal?.timelapseHash ? "Timelapse included." : "Process recorded · no timelapse."}
      </p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href={`/studio/works/${encodeURIComponent(slug)}/share`} kind="ink" icon="link">
          Share
        </ButtonLink>
        <Link
          href={`/studio/works/${encodeURIComponent(slug)}/seal`}
          className="inline-flex items-center gap-1 self-center text-label-m text-ink hover:underline"
        >
          Seal details
        </Link>
      </div>
    </section>
  );
}

function milestoneItems(
  timeline: VerificationTimeline,
  files: WorkFiles | null,
  network: ReturnType<typeof walletConfig>["network"],
  optimistic: Optimistic | null,
): MilestoneListItem[] {
  const items: MilestoneListItem[] = timeline.milestones.map((m, i) => {
    const published = !!files?.evidence.some((f) => f.kind === "milestone_capture" && f.milestoneIndex === m.index);
    const previous = timeline.milestones[i - 1];
    return {
      key: `m-${m.index}`,
      title: `M${m.index + 1} · ${milestoneTitle(m.label)}`,
      status: published ? "verified" : "attention",
      timestamp: m.timestamp,
      gapSeconds: previous ? m.timestamp - previous.timestamp : null,
      challengeCode: m.challengeCode,
      ledger: m.ledger,
      ledgerUrl: ledgerUrl(network, m.ledger),
      note: published ? undefined : "Recorded. The capture is not published yet.",
    };
  });
  if (timeline.seal) {
    const last = timeline.milestones.at(-1);
    items.push({
      key: "seal",
      title: "Seal",
      status: "sealed",
      timestamp: timeline.seal.sealedAt,
      gapSeconds: last ? timeline.seal.sealedAt - last.timestamp : null,
      challengeCode: timeline.seal.challengeCode,
      ledger: timeline.seal.sealedLedger,
      ledgerUrl: ledgerUrl(network, timeline.seal.sealedLedger),
    });
    return items;
  }
  if (optimistic && optimistic.index >= timeline.milestones.length) {
    items.push({
      key: `m-${optimistic.index}`,
      title: milestoneName(optimistic.index),
      status: "anchoring",
      challengeCode: optimistic.code,
      note: optimistic.phase === "publishing" ? "Recorded ✓ Publishing the capture…" : undefined,
    });
  } else {
    items.push({ key: "next", title: milestoneName(timeline.milestoneCount), status: "next", note: "Next step" });
  }
  return items;
}

/** The milestone just saved, kept for the view that mounts after the reload. */
const savedKey = (workId: string) => `hisseki:saved:${workId}`;

function markSaved(workId: string, index: number) {
  try {
    sessionStorage.setItem(savedKey(workId), String(index));
  } catch {
    // Storage blocked: the notice is a courtesy.
  }
}

function readSaved(workId: string): number | null {
  try {
    const raw = sessionStorage.getItem(savedKey(workId));
    const index = raw === null ? NaN : Number(raw);
    return Number.isInteger(index) && index >= 0 ? index : null;
  } catch {
    return null;
  }
}

function clearSaved(workId: string) {
  try {
    sessionStorage.removeItem(savedKey(workId));
  } catch {
    // Nothing to clear.
  }
}
