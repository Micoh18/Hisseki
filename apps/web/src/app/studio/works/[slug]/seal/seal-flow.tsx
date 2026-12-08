"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { HissekiProtocolError, type VerificationTimeline } from "@hisseki/sdk";
import { ChallengeCard, Dropzone, MarkerEditor, type HashedFile, type MarkerTarget } from "@/components/studio";
import { Seal } from "@/components/ui/brand";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useNowSeconds } from "@/lib/client/clock";
import { formatSpan, milestoneTitle, shortHash } from "@/lib/format";
import { ledgerUrl } from "@/lib/hisseki";
import { artistClient, type WalletSession } from "@/lib/wallet";
import { walletConfig } from "@/lib/wallet/config";
import { Notice, StudioLoading, StudioPage, useStudioSession } from "../../../_components/shell";
import { useWork } from "../../../_components/use-work";
import {
  PendingUploads,
  WorkHeader,
  WorkMessage,
  pendingUploads,
  publishPending,
  restoreChallenge,
  workTitle,
} from "../../../_components/work-parts";
import type { WorkFiles } from "../../../_lib/actions";
import { saveMarkers } from "../../../_lib/api";
import { MIN_MILESTONES_TO_SEAL, issueChallengeWatched, readTimeline, settleWrite } from "../../../_lib/chain";
import { UNCONFIRMED_WRITE, artistMessage, isCancelled, isRefusal, logFailure } from "../../../_lib/errors";
import { UNPUBLISHABLE_IMAGE, UNPUBLISHABLE_VIDEO, isPublishable } from "../../../_lib/sniff";
import {
  FILE_NOT_KEPT,
  clearChallenge,
  clearSealDraft,
  keepFile,
  keptKeys,
  localFileKey,
  loadSealDraft,
  localFiles,
  saveChallenge,
  saveSealDraft,
  type LocalFile,
  type SealDraft,
  type StoredChallenge,
} from "../../../_lib/local-store";

export function SealFlow({ slug }: { slug: string }) {
  const session = useStudioSession();
  const { state, reload, workId } = useWork(session, slug);
  const hub = `/studio/works/${encodeURIComponent(slug)}`;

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
      <WorkMessage title="This work is not in your studio" action={<ButtonLink href="/studio" kind="outline">Back to my works</ButtonLink>}>
        The link may be wrong, or the work belongs to another artist. You can only seal works you started.
      </WorkMessage>
    );
  }

  const { timeline, files, local } = state;
  if (timeline.status === "sealed") {
    return <SealDone session={session} slug={slug} workId={workId} timeline={timeline} files={files} local={local} reload={reload} />;
  }
  if (timeline.milestoneCount < MIN_MILESTONES_TO_SEAL) {
    return (
      <WorkMessage title="Not ready to seal yet" action={<ButtonLink href={hub} kind="ink">Back to the work</ButtonLink>}>
        Sealing unlocks after {MIN_MILESTONES_TO_SEAL} saved milestones. This work has {timeline.milestoneCount}.
      </WorkMessage>
    );
  }
  if (!files) {
    return (
      <WorkMessage title="Finish setting up first" action={<ButtonLink href={hub} kind="ink">Back to the work</ButtonLink>}>
        This work is not fully set up yet. Finish it from the work page, then come back to seal.
      </WorkMessage>
    );
  }
  return <SealReady session={session} slug={slug} workId={workId} timeline={timeline} files={files} local={local} reload={reload} />;
}

interface ReadyProps {
  session: WalletSession;
  slug: string;
  workId: string;
  timeline: VerificationTimeline;
  files: WorkFiles | null;
  local: LocalFile[];
  reload: () => Promise<void>;
}

function markerTargets(timeline: VerificationTimeline): MarkerTarget[] {
  return [
    ...timeline.milestones.map((m) => ({ milestoneIndex: m.index, label: `M${m.index + 1} · ${milestoneTitle(m.label)}` })),
    { milestoneIndex: null, label: "Closing code" },
  ];
}

function SealReady({ session, slug, workId, timeline, files, local, reload }: ReadyProps) {
  const router = useRouter();
  const network = walletConfig().network;
  const now = useNowSeconds();
  const [live, setLive] = useState<StoredChallenge | null>(() => {
    const { live: restored } = restoreChallenge(workId, timeline);
    return restored?.purpose === "seal" ? restored : null;
  });
  const [draft, setDraft] = useState<SealDraft>(() => loadSealDraft(workId));
  const [requesting, setRequesting] = useState(false);
  const [sealing, setSealing] = useState<"idle" | "sealing" | "publishing">("idle");
  const [error, setError] = useState<string | null>(null);
  const [replaceExport, setReplaceExport] = useState(false);
  const [replaceTimelapse, setReplaceTimelapse] = useState(false);
  // Keys of the files this device really holds. Sealing anchors hashes for
  // good, so it waits until the files to publish afterwards are on the device.
  const [kept, setKept] = useState<Set<string>>(() => new Set(local.map((file) => file.key)));
  const refreshKept = async () => {
    const keys = await keptKeys(workId);
    setKept(keys);
    return keys;
  };
  useEffect(() => {
    let cancelled = false;
    void keptKeys(workId).then((keys) => {
      if (!cancelled) setKept(keys);
    });
    return () => {
      cancelled = true;
    };
  }, [workId]);

  const code = live?.challenge.code ?? null;
  const expired = !!live && now !== null && now >= live.challenge.expiresAt;
  const timelapseFile = local.find((f) => f.kind === "timelapse" && f.sha256 === draft.timelapseSha) ?? null;
  const [timelapseBlob, setTimelapseBlob] = useState<Blob | null>(timelapseFile?.blob ?? null);
  const exportReady = !!draft.exportSha && !!code && draft.exportCode === code && !replaceExport;
  const exportStale = !!draft.exportSha && !!code && draft.exportCode !== code;
  const hasTimelapse = !!draft.timelapseSha && !replaceTimelapse;
  const markers = draft.markers ?? [];

  const update = (patch: Partial<SealDraft>) => {
    setDraft((previous) => {
      const next = { ...previous, ...patch };
      saveSealDraft(workId, next);
      return next;
    });
  };

  const requestChallenge = async () => {
    setRequesting(true);
    setError(null);
    try {
      const challenge = await issueChallengeWatched(session, slug);
      const stored: StoredChallenge = { challenge, purpose: "seal" };
      saveChallenge(workId, stored);
      setLive(stored);
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("issue closing challenge", failure);
      setError(artistMessage(failure));
    } finally {
      setRequesting(false);
    }
  };

  const onExport = async (file: HashedFile) => {
    if (!code) return;
    // The seal's hashes are permanent: refuse a file the server would not publish.
    if (!(await isPublishable(file.file, "image"))) {
      setError(UNPUBLISHABLE_IMAGE);
      return;
    }
    setError(null);
    const stored = await keepFile({
      workId,
      kind: "final_export",
      sha256: file.sha256,
      blob: file.file,
      name: file.file.name,
      type: file.file.type,
      width: file.width,
      height: file.height,
    });
    const keys = await refreshKept();
    if (!stored || !keys.has(localFileKey(workId, "final_export", file.sha256))) {
      setError(FILE_NOT_KEPT);
      return;
    }
    update({ exportSha: file.sha256, exportCode: code, exportName: file.file.name, exportWidth: file.width, exportHeight: file.height });
    setReplaceExport(false);
  };

  const onTimelapse = async (file: HashedFile) => {
    if (!(await isPublishable(file.file, "video"))) {
      setError(UNPUBLISHABLE_VIDEO);
      return;
    }
    setError(null);
    const stored = await keepFile({
      workId,
      kind: "timelapse",
      sha256: file.sha256,
      blob: file.file,
      name: file.file.name,
      type: file.file.type,
      width: file.width,
      height: file.height,
    });
    const keys = await refreshKept();
    if (!stored || !keys.has(localFileKey(workId, "timelapse", file.sha256))) {
      setError(FILE_NOT_KEPT);
      return;
    }
    setTimelapseBlob(file.file);
    update({ timelapseSha: file.sha256, timelapseName: file.file.name, durationSeconds: file.durationSeconds, markers: [] });
    setReplaceTimelapse(false);
  };

  const removeTimelapse = () => {
    setTimelapseBlob(null);
    update({ timelapseSha: undefined, timelapseName: undefined, durationSeconds: undefined, markers: [] });
  };

  const seal = async () => {
    if (!live || !exportReady || !draft.exportSha) return;
    // Re-check right before the irreversible write: storage can be cleared meanwhile.
    const keys = await refreshKept();
    if (
      !keys.has(localFileKey(workId, "final_export", draft.exportSha)) ||
      (hasTimelapse && draft.timelapseSha && !keys.has(localFileKey(workId, "timelapse", draft.timelapseSha)))
    ) {
      setError(FILE_NOT_KEPT);
      return;
    }
    const exportSha = draft.exportSha;
    const timelapseSha = hasTimelapse ? draft.timelapseSha : undefined;
    setSealing("sealing");
    setError(null);
    try {
      await artistClient(session).sealWork(workId, live.challenge.challengeId, exportSha, timelapseSha, {
        artist: session.address,
      });
    } catch (failure) {
      if (isCancelled(failure)) {
        setError(artistMessage(failure));
        setSealing("idle");
        return;
      }
      logFailure("seal work", failure);
      // The seal may have landed even though the call failed or its answer was
      // lost (a second attempt then answers "already sealed"): ask the chain.
      const settled = await settleWrite(async () => {
        const current = await readTimeline(session, slug);
        if (!current) throw new Error("work not found while sealing");
        return current.status === "sealed" && current.seal?.finalExportHash === exportSha ? current : null;
      }, isRefusal(failure));
      if (settled.kind !== "landed") {
        if (settled.kind === "absent") {
          if (failure instanceof HissekiProtocolError && failure.code === "ChallengeNotFound") {
            clearChallenge(workId);
            setLive(null);
          }
          setError(artistMessage(failure));
        } else {
          setError(UNCONFIRMED_WRITE);
        }
        setSealing("idle");
        return;
      }
    }

    // Sealed on Stellar. From here on, only publish files; never seal again.
    clearChallenge(workId);
    setSealing("publishing");
    let complete = true;
    const after = await readTimeline(session, slug).catch(() => null);
    // A node that has not seen the seal yet lists no seal files: that is not "complete".
    if (after?.status === "sealed") {
      const latest = await localFiles(workId);
      for (const item of pendingUploads(after, files, latest)) {
        if (!item.local) {
          complete = false;
          continue;
        }
        try {
          await publishPending(session, slug, item, item.local);
        } catch (failure) {
          if (!isCancelled(failure)) logFailure(`publish ${item.kind}`, failure);
          complete = false;
        }
      }
    } else {
      complete = false;
    }
    if (timelapseSha && markers.length > 0) {
      try {
        await saveMarkers(session, slug, markers);
        update({ markersSaved: true });
      } catch (failure) {
        if (!isCancelled(failure)) logFailure("save markers", failure);
        complete = false;
      }
    }
    if (complete) {
      clearSealDraft(workId);
      router.push(`/studio/works/${encodeURIComponent(slug)}/share`);
      return;
    }
    await reload();
    setSealing("idle");
  };

  const span = spanText(timeline, now);
  const busy = sealing !== "idle";
  const exportKept = !!draft.exportSha && kept.has(localFileKey(workId, "final_export", draft.exportSha));
  const timelapseKept = !hasTimelapse || kept.has(localFileKey(workId, "timelapse", draft.timelapseSha!));
  const filesMissing = exportReady && (!exportKept || !timelapseKept);
  const canSeal = !!live && !expired && exportReady && !filesMissing && !busy;

  return (
    <StudioPage>
      <WorkHeader slug={slug} title={workTitle(files, slug)} timeline={timeline} crumb="Close and seal" />
      {error && <Notice tone="error">{error}</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-4">
          <Section n={1} title="Closing code" done={!!live && !expired} hint="A fresh code that only exists from now on.">
            {live ? (
              <ChallengeCard
                code={live.challenge.code}
                ledger={live.challenge.issuedLedger}
                issuedAt={live.challenge.issuedAt}
                expiresAt={live.challenge.expiresAt}
                ledgerUrl={ledgerUrl(network, live.challenge.issuedLedger)}
                onRequestNew={() => void requestChallenge()}
                requestingNew={requesting}
              />
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Button kind="ink" icon="key" onClick={() => void requestChallenge()} disabled={requesting || busy}>
                  {requesting ? "Getting your closing code…" : "Get my closing code"}
                </Button>
                <span className="text-body-s text-secondary">Free. Valid for 30 minutes.</span>
              </div>
            )}
          </Section>

          <Section
            n={2}
            title="Final export with the code visible"
            done={exportReady}
            hint="Export your finished piece with the closing code in a corner or its own layer."
          >
            {!code ? (
              <p className="text-body-s text-secondary">Get your closing code first.</p>
            ) : exportReady ? (
              <SavedFile
                name={draft.exportName ?? "Final export"}
                detail={`Shows ${code} · ${shortHash(draft.exportSha!)}`}
                onReplace={() => setReplaceExport(true)}
                disabled={busy}
              />
            ) : (
              <>
                {exportStale && (
                  <p className="text-body-s text-ink">
                    Your saved export shows an older code. Export it again with {code} visible.
                  </p>
                )}
                <Dropzone
                  key={code}
                  kind="image"
                  title="Drop your final export"
                  hint="PNG, JPEG, WebP or TIFF up to 25 MB, with the closing code visible."
                  label="Final export"
                  expectedCode={code}
                  disabled={busy || expired}
                  onHashed={(file) => void onExport(file)}
                />
              </>
            )}
          </Section>

          <Section
            n={3}
            title="Timelapse"
            optional
            done={hasTimelapse}
            hint="The recording from Procreate, Clip Studio or Photoshop. Its fingerprint is computed here, in your browser."
          >
            {hasTimelapse ? (
              <SavedFile
                name={draft.timelapseName ?? "Timelapse"}
                detail={shortHash(draft.timelapseSha!)}
                onReplace={() => setReplaceTimelapse(true)}
                onRemove={removeTimelapse}
                disabled={busy}
              />
            ) : (
              <Dropzone
                kind="video"
                title="Drop your timelapse"
                hint="MP4 or MOV up to 200 MB. Optional: you can seal without it."
                label="Timelapse"
                allowCamera={false}
                disabled={busy}
                onHashed={(file) => void onTimelapse(file)}
              />
            )}
          </Section>

          <Section
            n={4}
            title="Markers"
            optional
            done={hasTimelapse && markers.length > 0}
            hint="Mark where each milestone appears in the timelapse, so viewers can jump to it."
          >
            {!hasTimelapse ? (
              <p className="text-body-s text-secondary">Add a timelapse to place markers.</p>
            ) : timelapseBlob ? (
              <MarkerEditor
                src={timelapseBlob}
                targets={markerTargets(timeline)}
                markers={markers}
                onChange={(next) => update({ markers: next, markersSaved: false })}
                disabled={busy}
              />
            ) : (
              <p className="text-body-s text-secondary">
                The timelapse is not kept on this device anymore. Choose it again to place markers.
              </p>
            )}
          </Section>
        </div>

        <aside className="flex flex-col gap-4 self-start rounded-lg border border-hairline bg-canvas p-5 md:p-6">
          <p className="text-overline text-secondary">Summary</p>
          <h2 className="text-display-s text-ink">Seal this work</h2>
          <dl className="flex flex-col gap-2 rounded-md bg-subtle px-4 py-3 text-body-s">
            <Row label="Milestones">
              {timeline.milestones.map((m) => `M${m.index + 1}`).join(" · ")}
            </Row>
            <Row label="Time span">{span}</Row>
            <Row label="Closing code">{code && !expired ? code : "—"}</Row>
            <Row label="Final export">{exportReady ? shortHash(draft.exportSha!, 8, 6) : "—"}</Row>
            <Row label="Timelapse">
              {hasTimelapse ? `${shortHash(draft.timelapseSha!, 8, 6)}${markers.length ? ` · ${markers.length} markers` : ""}` : "None"}
            </Row>
          </dl>
          {!hasTimelapse && <p className="text-body-s text-secondary">Process recorded · no timelapse.</p>}
          <p className="text-body-s text-secondary">
            Sealing closes the record for good: no more milestones can be added. You confirm once on your device.
          </p>
          {filesMissing && (
            <p role="alert" className="text-body-s text-error">
              {!exportKept ? "The final export" : "The timelapse"} is no longer on this device. Choose it again before
              sealing: Hisseki publishes it right after the seal.
            </p>
          )}
          <Button kind="vermilion" size="l" icon="check" onClick={() => void seal()} disabled={!canSeal} className="w-full">
            {sealing === "sealing" ? "Sealing…" : sealing === "publishing" ? "Publishing your files…" : "Seal my work"}
          </Button>
        </aside>
      </div>
    </StudioPage>
  );
}

/** After the seal: publish anything still pending, then share. */
function SealDone({ session, slug, workId, timeline, files, local, reload }: ReadyProps) {
  const [draft] = useState<SealDraft>(() => loadSealDraft(workId));
  const [savingMarkers, setSavingMarkers] = useState(false);
  const [markersError, setMarkersError] = useState<string | null>(null);
  const [markersSaved, setMarkersSaved] = useState(!!draft.markersSaved || !(draft.markers?.length));
  const pending = pendingUploads(timeline, files, local);
  const seal = timeline.seal!;
  const share = `/studio/works/${encodeURIComponent(slug)}/share`;

  useEffect(() => {
    if (pending.length === 0 && markersSaved) clearSealDraft(workId);
  }, [pending.length, markersSaved, workId]);

  const retryMarkers = async () => {
    setSavingMarkers(true);
    setMarkersError(null);
    try {
      await saveMarkers(session, slug, draft.markers ?? []);
      saveSealDraft(workId, { ...draft, markersSaved: true });
      setMarkersSaved(true);
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("save markers", failure);
      setMarkersError(artistMessage(failure));
    } finally {
      setSavingMarkers(false);
    }
  };

  return (
    <StudioPage>
      <WorkHeader slug={slug} title={workTitle(files, slug)} timeline={timeline} crumb="Sealed" />
      <PendingUploads session={session} slug={slug} items={pending} onDone={() => void reload()} />
      {!markersSaved && seal.timelapseHash && (
        <Notice
          tone="error"
          action={
            <Button kind="outline" onClick={() => void retryMarkers()} disabled={savingMarkers}>
              {savingMarkers ? "Saving…" : "Save markers"}
            </Button>
          }
        >
          Your timelapse markers are not saved yet.
          {markersError && <span className="mt-1 block text-secondary">{markersError}</span>}
        </Notice>
      )}
      <section className="flex flex-col items-start gap-4 rounded-lg border border-hairline bg-canvas p-6 md:p-8">
        <Seal size={48} />
        <h2 className="text-display-m text-ink">Sealed</h2>
        <dl className="grid w-full gap-2 text-body-s sm:max-w-lg">
          <Row label="Milestones">{timeline.milestoneCount}</Row>
          <Row label="Closing code">{seal.challengeCode}</Row>
          <Row label="Final export">{shortHash(seal.finalExportHash, 8, 6)}</Row>
          <Row label="Timelapse">{seal.timelapseHash ? shortHash(seal.timelapseHash, 8, 6) : "Process recorded · no timelapse"}</Row>
        </dl>
        <ButtonLink href={share} kind="ink" icon="link">
          Share your work
        </ButtonLink>
      </section>
    </StudioPage>
  );
}

function spanText(timeline: VerificationTimeline, now: number | null): string {
  const first = timeline.milestones[0]?.timestamp;
  if (!first || now === null || now <= first) return "—";
  const span = formatSpan(now - first);
  return `${span.value} ${span.unit}`;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-secondary">{label}</dt>
      <dd className="truncate text-right font-mono text-ink">{children}</dd>
    </div>
  );
}

function Section({
  n,
  title,
  hint,
  done,
  optional = false,
  children,
}: {
  n: number;
  title: string;
  hint: string;
  done: boolean;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-hairline bg-canvas p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-heading-s text-ink">
            <span className="flex size-6 items-center justify-center rounded-full bg-subtle font-mono text-[12px]" aria-hidden>
              {n}
            </span>
            {title}
            {optional && <span className="text-label-s font-normal text-secondary">Optional</span>}
          </h2>
          <p className="text-body-s text-secondary">{hint}</p>
        </div>
        {done && (
          <span className="inline-flex shrink-0 items-center gap-1 text-label-s text-verified">
            <Icon name="check" size={14} /> Saved
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function SavedFile({
  name,
  detail,
  onReplace,
  onRemove,
  disabled,
}: {
  name: string;
  detail: string;
  onReplace: () => void;
  onRemove?: () => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-hairline px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-label-m text-ink">{name}</span>
        <span className="truncate font-mono text-[12px] text-secondary">{detail}</span>
      </div>
      <div className="flex gap-2">
        <Button kind="outline" onClick={onReplace} disabled={disabled}>
          Replace
        </Button>
        {onRemove && (
          <Button kind="outline" onClick={onRemove} disabled={disabled}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}
