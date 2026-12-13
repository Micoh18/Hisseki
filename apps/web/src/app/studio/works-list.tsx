"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { WorkCard } from "@/components/studio";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { siteUrl } from "@/lib/env";
import { formatMedium } from "@/lib/format";
import { Notice, StudioLoading, StudioPage, useStudioSession } from "./_components/shell";
import { loadCovers } from "./_lib/actions";
import { listWorks, type StudioWork } from "./_lib/api";
import { artistMessage, isCancelled, logFailure } from "./_lib/errors";
import { loadUnregistered, type UnregisteredWork } from "./_lib/local-store";
import { finishRegistration } from "./_lib/register";

type Filter = "all" | "in_process" | "sealed";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; works: StudioWork[]; covers: Record<string, string>; unregistered: UnregisteredWork[] };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function WorksList() {
  const session = useStudioSession();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [filter, setFilter] = useState<Filter>("all");
  const [finishing, setFinishing] = useState<string | null>(null);
  const [finishError, setFinishError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [works, covers] = await Promise.all([listWorks(session.address), loadCovers(session.address)]);
      const registered = new Set(works.map((work) => work.slug));
      const unregistered = loadUnregistered(session.address).filter((work) => !registered.has(work.slug));
      setState({ kind: "ready", works, covers, unregistered });
    } catch (error) {
      logFailure("list works", error);
      setState({ kind: "error", message: artistMessage(error) });
    }
  }, [session.address]);

  useEffect(() => {
    // Load once on mount; `load` only changes with the account.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch on mount
    void load();
  }, [load]);

  const finish = async (work: UnregisteredWork) => {
    setFinishing(work.slug);
    setFinishError(null);
    try {
      await finishRegistration(session, work.slug, work.title);
      await load();
    } catch (error) {
      if (!isCancelled(error)) logFailure("finish registration", error);
      setFinishError(artistMessage(error));
    } finally {
      setFinishing(null);
    }
  };

  if (state.kind === "loading") return <StudioLoading label="Loading your works…" />;

  if (state.kind === "error") {
    return (
      <StudioPage>
        <h1 className="text-fude-l text-ink">My works</h1>
        <Notice tone="error" action={<Button kind="outline" onClick={() => void load()}>Try again</Button>}>
          {state.message}
        </Notice>
      </StudioPage>
    );
  }

  const { works, covers, unregistered } = state;
  const sealedCount = works.filter((w) => w.chain.state === "found" && w.chain.status === "sealed").length;
  const inProcessCount = works.length - sealedCount;
  const shown = works.filter((work) => {
    if (filter === "all") return true;
    const sealed = work.chain.state === "found" && work.chain.status === "sealed";
    return filter === "sealed" ? sealed : !sealed;
  });
  const empty = works.length === 0 && unregistered.length === 0;

  return (
    <StudioPage>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-fude-l text-ink">My works</h1>
          {!empty && (
            <p className="text-body-m text-secondary">
              {plural(works.length, "work", "works")} · {sealedCount} sealed · {plural(inProcessCount, "draft", "drafts")}
            </p>
          )}
        </div>
        {works.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter works">
            {(
              [
                ["all", "All"],
                ["in_process", "Drafts"],
                ["sealed", "Sealed"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`rounded-full px-3 py-1 text-label-s focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                  filter === value ? "bg-ink text-on-ink" : "border border-hairline bg-canvas text-ink hover:bg-subtle"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {unregistered.map((work) => (
        <Notice
          key={work.slug}
          tone="error"
          action={
            <Button kind="ink" onClick={() => void finish(work)} disabled={finishing !== null}>
              {finishing === work.slug ? "Finishing…" : "Finish setting up"}
            </Button>
          }
        >
          <span className="font-medium">{work.title || work.slug}</span> was started but is not in your list yet.
          {finishError && finishing === null && <span className="mt-1 block text-secondary">{finishError}</span>}
        </Notice>
      ))}

      {empty ? (
        <EmptyState />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((work) => (
            <StudioWorkCard key={work.slug} work={work} cover={covers[work.slug] ?? null} />
          ))}
        </div>
      )}

      <p className="flex items-start gap-2 rounded-md bg-subtle px-4 py-3 text-body-s text-secondary">
        <Icon name="shield-check" size={16} className="mt-0.5 shrink-0" />
        A draft is a work you have not sealed yet: add milestones whenever you make progress, and seal it when it is
        finished. Each milestone you confirm on this device is recorded on Stellar at no cost to you and is public; the
        fingerprint of every capture is computed in your browser.
      </p>
    </StudioPage>
  );
}

function StudioWorkCard({ work, cover }: { work: StudioWork; cover: string | null }) {
  const href = `/studio/works/${encodeURIComponent(work.slug)}`;
  const title = work.title || work.slug;
  if (work.chain.state !== "found") {
    return (
      <article className="flex flex-col gap-3 rounded-lg border border-hairline bg-canvas p-6">
        <h3 className="truncate text-display-s text-ink">
          <Link href={href} className="hover:underline">
            {title}
          </Link>
        </h3>
        <p className="text-body-s text-secondary">
          {work.chain.state === "unavailable"
            ? "We could not read its status right now. Reload in a moment."
            : "Its record could not be found."}
        </p>
      </article>
    );
  }
  const { chain } = work;
  const sealed = chain.status === "sealed";
  return (
    <div className="flex flex-col gap-2">
      <WorkCard
        title={title}
        href={sealed ? `${href}/share` : href}
        mediumLabel={formatMedium(work.medium)}
        status={chain.status}
        milestoneCount={chain.milestoneCount}
        openedAt={chain.openedAt}
        lastMilestoneAt={chain.lastMilestoneAt}
        sealedAt={chain.sealedAt}
        spanSeconds={chain.spanSeconds}
        coverUrl={cover}
        shareUrl={sealed ? `${siteUrl()}/w/${work.artist}/${encodeURIComponent(work.slug)}` : undefined}
        qrHref={sealed ? `${href}/share` : undefined}
      />
      {work.moderation !== "none" && (
        <p className="px-1 text-body-s text-review">
          {work.moderation === "under_review" ? "Under review after a report." : "Hidden after a report."}
        </p>
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <section className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-strong bg-canvas px-6 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-subtle text-ink">
        <Icon name="image" size={22} />
      </span>
      <div className="flex max-w-md flex-col gap-2">
        <h2 className="text-display-s text-ink">Start your first work</h2>
        <p className="text-body-m text-secondary">
          Open a work, then save a few moments of your process: each one carries a code that only exists from that
          moment on. When you finish, seal it and share the link.
        </p>
      </div>
      <ButtonLink href="/studio/new" kind="ink" size="l" icon="plus">
        New work
      </ButtonLink>
    </section>
  );
}
