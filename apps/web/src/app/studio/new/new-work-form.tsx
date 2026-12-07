"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { artistClient } from "@/lib/wallet";
import { Notice, StudioPage, useStudioSession } from "../_components/shell";
import { MEDIUMS, freeSlug, readTimeline, settleWrite, slugFromTitle } from "../_lib/chain";
import { UNCONFIRMED_WRITE, artistMessage, isCancelled, isRefusal, logFailure } from "../_lib/errors";
import { rememberUnregistered } from "../_lib/local-store";
import { finishRegistration } from "../_lib/register";
import { rememberAlias } from "../_lib/session";

type Phase = "idle" | "naming" | "opening" | "registering";

const PHASE_TEXT: Record<Exclude<Phase, "idle">, string> = {
  naming: "Choosing an address for your work…",
  opening: "Confirm on your device to open the work…",
  registering: "Confirm once more to add it to your studio…",
};

function untitledBase(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `work-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
}

export function NewWorkForm() {
  const session = useStudioSession();
  const router = useRouter();
  /** Name used by the last open attempt, kept so a retry does not open a second work. */
  const attempted = useRef<string | null>(null);
  const [title, setTitle] = useState("");
  const [alias, setAlias] = useState("");
  const [medium, setMedium] = useState<(typeof MEDIUMS)[number]["value"]>("digital");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ slug: string; title: string | null } | null>(null);
  const needsAlias = !session.alias;

  const register = async (slug: string, cleanTitle: string | null) => {
    setPhase("registering");
    const effective = needsAlias && alias.trim() ? { ...session, alias: alias.trim() } : session;
    await finishRegistration(effective, slug, cleanTitle);
    if (needsAlias && alias.trim()) rememberAlias(session.address, alias.trim());
    router.replace(`/studio/works/${encodeURIComponent(slug)}`);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (needsAlias && !alias.trim()) {
      setError("Write the name you sign your work with.");
      return;
    }
    setError(null);
    const cleanTitle = title.trim().replace(/\s+/g, " ") || null;

    // Opened on-chain already (registration failed): only register.
    if (opened) {
      try {
        await register(opened.slug, opened.title);
      } catch (failure) {
        if (!isCancelled(failure)) logFailure("register work", failure);
        setError(artistMessage(failure));
        setPhase("idle");
      }
      return;
    }

    let slug: string;
    let alreadyOpen = false;
    try {
      setPhase("naming");
      // An earlier attempt whose outcome was unknown may have landed since:
      // reuse its name instead of opening a second work next to it.
      const earlier = attempted.current;
      if (earlier && (await readTimeline(session, earlier))) {
        slug = earlier;
        alreadyOpen = true;
      } else {
        slug = await freeSlug(session, slugFromTitle(cleanTitle ?? "") || untitledBase());
      }
    } catch (failure) {
      logFailure("check slug", failure);
      setError(artistMessage(failure));
      setPhase("idle");
      return;
    }

    try {
      setPhase("opening");
      attempted.current = slug;
      if (!alreadyOpen) await artistClient(session).openWork(session.address, { workId: slug, medium });
    } catch (failure) {
      if (isCancelled(failure)) {
        setError(artistMessage(failure));
        setPhase("idle");
        return;
      }
      logFailure("open work", failure);
      // The name was free a moment ago, so if the work exists now this call
      // opened it, even though it failed or its answer was lost.
      const settled = await settleWrite(() => readTimeline(session, slug), isRefusal(failure));
      if (settled.kind !== "landed") {
        setError(settled.kind === "absent" ? artistMessage(failure) : UNCONFIRMED_WRITE);
        setPhase("idle");
        return;
      }
    }

    rememberUnregistered(session.address, {
      slug,
      title: cleanTitle,
      medium,
      openedAt: Math.floor(Date.now() / 1000),
    });
    setOpened({ slug, title: cleanTitle });

    try {
      await register(slug, cleanTitle);
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("register work", failure);
      setError(`Your work is open. ${artistMessage(failure)}`);
      setPhase("idle");
    }
  };

  const busy = phase !== "idle";

  return (
    <StudioPage narrow>
      <nav className="text-mono-s text-secondary" aria-label="Breadcrumb">
        <Link href="/studio" className="hover:underline">
          My works
        </Link>{" "}
        / New work
      </nav>
      <div className="flex flex-col gap-2">
        <h1 className="text-display-l text-ink">New work</h1>
        <p className="text-body-m text-secondary">
          Opening the work starts its record. You will then save at least two moments of your process before sealing
          it.
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-6 rounded-lg border border-hairline bg-canvas p-6 md:p-8" noValidate>
        {needsAlias && (
          <label className="flex flex-col gap-1.5">
            <span className="text-label-s text-ink">Your artist name</span>
            <input
              value={alias}
              onChange={(event) => setAlias(event.target.value)}
              maxLength={40}
              disabled={busy}
              className="rounded-sm border border-strong bg-canvas px-3 py-2.5 text-body-m text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink"
            />
          </label>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="text-label-s text-ink">
            Title <span className="font-normal text-secondary">(optional)</span>
          </span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            disabled={busy || opened !== null}
            placeholder="e.g. Night tide study"
            className="rounded-sm border border-strong bg-canvas px-3 py-2.5 text-body-m text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink disabled:opacity-60"
          />
          <span className="text-body-s text-secondary">
            {opened
              ? `Link: /w/…/${opened.slug}`
              : slugFromTitle(title)
                ? `Link: /w/…/${slugFromTitle(title)}`
                : "Without a title the link uses today's date."}
          </span>
        </label>

        <fieldset className="flex flex-col gap-2" disabled={busy || opened !== null}>
          <legend className="mb-1.5 text-label-s text-ink">Medium</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {MEDIUMS.map((option) => (
              <label
                key={option.value}
                className={`flex cursor-pointer items-center gap-2 rounded-sm border px-3 py-2.5 text-body-m ${
                  medium === option.value ? "border-ink bg-subtle text-ink" : "border-strong bg-canvas text-ink"
                }`}
              >
                <input
                  type="radio"
                  name="medium"
                  value={option.value}
                  checked={medium === option.value}
                  onChange={() => setMedium(option.value)}
                  className="accent-ink"
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        {error && <Notice tone="error">{error}</Notice>}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button type="submit" kind="ink" size="l" disabled={busy}>
            {busy ? PHASE_TEXT[phase as Exclude<Phase, "idle">] : opened ? "Finish setting up" : "Open work"}
          </Button>
          <span className="text-body-s text-secondary">Free. You confirm with Face ID, your fingerprint or your screen lock.</span>
        </div>
      </form>
    </StudioPage>
  );
}
