"use client";

import { useCallback, useEffect, useState } from "react";
import type { VerificationTimeline } from "@hisseki/sdk";
import type { WalletSession } from "@/lib/wallet";
import { loadWorkFiles, type WorkFiles } from "../_lib/actions";
import { readTimeline, workIdFor } from "../_lib/chain";
import { artistMessage, logFailure } from "../_lib/errors";
import { localFiles, type LocalFile } from "../_lib/local-store";

export type WorkState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "missing" }
  | {
      kind: "ready";
      timeline: VerificationTimeline;
      /** Null when the work is on-chain but not registered off-chain yet. */
      files: WorkFiles | null;
      local: LocalFile[];
    };

/**
 * Loads one of the signed-in artist's works: always `session.address/slug`,
 * so a work that belongs to another artist is simply not found.
 */
export function useWork(session: WalletSession, slug: string) {
  const [state, setState] = useState<WorkState>({ kind: "loading" });
  const workId = workIdFor(session, slug);

  const reload = useCallback(async () => {
    try {
      const timeline = await readTimeline(session, slug);
      if (!timeline) {
        setState({ kind: "missing" });
        return;
      }
      const [files, local] = await Promise.all([
        loadWorkFiles(session.address, slug).catch(() => null),
        localFiles(timeline.workId),
      ]);
      setState({ kind: "ready", timeline, files, local });
    } catch (error) {
      logFailure("load work", error);
      setState((previous) =>
        previous.kind === "ready" ? previous : { kind: "error", message: artistMessage(error) },
      );
    }
  }, [session, slug]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { state, reload, workId };
}

export function hasEvidence(
  files: WorkFiles | null,
  kind: "milestone_capture" | "final_export" | "timelapse",
  milestoneIndex: number | null = null,
): boolean {
  return !!files?.evidence.some(
    (file) => file.kind === kind && (kind !== "milestone_capture" || file.milestoneIndex === milestoneIndex),
  );
}
