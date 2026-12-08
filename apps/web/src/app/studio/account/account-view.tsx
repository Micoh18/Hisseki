"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/wallet";
import { Notice, StudioPage, useStudioSession } from "../_components/shell";
import { forgetProof, registerArtist } from "../_lib/api";
import { artistMessage, isCancelled, logFailure } from "../_lib/errors";
import { forgetArtistData } from "../_lib/local-store";
import { notifySessionChange, rememberAlias } from "../_lib/session";

export function AccountView() {
  const session = useStudioSession();
  const router = useRouter();
  const [alias, setAlias] = useState(session.alias);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const name = alias.trim().replace(/\s+/g, " ");
    if (!name) {
      setMessage({ tone: "error", text: "Write the name you sign your work with." });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await registerArtist(session, name);
      rememberAlias(session.address, name);
      setMessage({ tone: "success", text: "Saved. Your public pages now show this name." });
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("save alias", failure);
      setMessage({ tone: "error", text: artistMessage(failure) });
    } finally {
      setSaving(false);
    }
  };

  const [leaving, setLeaving] = useState(false);
  const leave = async () => {
    setLeaving(true);
    // Everything this device kept for the session: the proof of control,
    // live codes, seal drafts and the copies of the files.
    forgetProof();
    await forgetArtistData(session.address);
    signOut();
    notifySessionChange();
    router.replace("/login");
  };

  return (
    <StudioPage narrow>
      <h1 className="text-display-l text-ink">Account</h1>

      <form onSubmit={save} className="flex flex-col gap-4 rounded-lg border border-hairline bg-canvas p-6 md:p-8">
        <label className="flex flex-col gap-1.5">
          <span className="text-label-s text-ink">Artist name</span>
          <input
            value={alias}
            onChange={(event) => setAlias(event.target.value)}
            maxLength={40}
            disabled={saving}
            className="rounded-sm border border-strong bg-canvas px-3 py-2.5 text-body-m text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink"
          />
          <span className="text-body-s text-secondary">Shown on the public page of each work.</span>
        </label>
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <Button type="submit" kind="ink" disabled={saving || alias.trim() === session.alias} className="self-start">
          {saving ? "Saving…" : "Save name"}
        </Button>
      </form>

      <section className="flex flex-col gap-3 rounded-lg border border-hairline bg-canvas p-6 md:p-8">
        <h2 className="text-heading-s text-ink">Sign out</h2>
        <p className="text-body-s text-secondary">
          Signing out forgets your access on this device only, together with the codes, drafts and file copies it kept
          for unfinished steps. Your works stay published, and you can sign in again with Face ID, your fingerprint or
          your screen lock.
        </p>
        <Button kind="outline" onClick={() => void leave()} disabled={leaving} className="self-start">
          {leaving ? "Signing out…" : "Sign out"}
        </Button>
      </section>
    </StudioPage>
  );
}
