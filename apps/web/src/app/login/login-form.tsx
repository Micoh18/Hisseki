"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useIsClient } from "@/lib/client/clock";
import { createAccount, signIn } from "@/lib/wallet";
import { artistMessage, isCancelled, logFailure } from "../studio/_lib/errors";
import { notifySessionChange, safeNextPath, useWalletSession } from "../studio/_lib/session";

type Busy = "create" | "signin" | null;

function deviceSupported(): boolean {
  return typeof window.PublicKeyCredential === "function" && window.isSecureContext;
}

export function LoginForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const isClient = useIsClient();
  const session = useWalletSession();
  const [alias, setAlias] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  // Already signed in on this device.
  useEffect(() => {
    if (session && !busy) router.replace(next ?? "/studio");
  }, [session, busy, next, router]);

  const supported = !isClient || deviceSupported();

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!alias.trim()) {
      setError("Write the name you sign your work with.");
      return;
    }
    setBusy("create");
    setError(null);
    try {
      await createAccount(alias);
      notifySessionChange();
      router.replace("/studio/new");
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("create access", failure);
      setError(artistMessage(failure));
      setBusy(null);
    }
  };

  const enter = async () => {
    setBusy("signin");
    setError(null);
    try {
      await signIn();
      notifySessionChange();
      router.replace(next ?? "/studio");
    } catch (failure) {
      if (!isCancelled(failure)) logFailure("sign in", failure);
      setError(artistMessage(failure));
      setBusy(null);
    }
  };

  if (!supported) {
    return (
      <div role="alert" className="flex w-full flex-col gap-2 rounded-md border border-review/30 bg-review-tint px-4 py-4 text-body-s text-ink">
        <p className="font-medium">This browser cannot keep a secure access here.</p>
        <p className="text-secondary">
          Open Hisseki in a recent Safari, Chrome, Edge or Firefox on your phone or computer. You will confirm with
          Face ID, your fingerprint or your screen lock.
        </p>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-5">
      <form onSubmit={create} className="flex flex-col gap-4" noValidate>
        <label className="flex flex-col gap-1.5">
          <span className="text-label-s text-ink">Artist name</span>
          <input
            value={alias}
            onChange={(event) => setAlias(event.target.value)}
            maxLength={40}
            autoComplete="nickname"
            placeholder="The name you sign your work with"
            disabled={busy !== null}
            className="rounded-sm border border-strong bg-canvas px-3 py-2.5 text-body-m text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink disabled:opacity-60"
          />
        </label>
        <Button type="submit" kind="ink" size="l" icon="key" disabled={busy !== null} className="w-full">
          {busy === "create" ? "Creating your access…" : "Create my access"}
        </Button>
        <p className="text-body-s text-secondary" id="create-note">
          Your device asks you to confirm <strong className="font-medium text-ink">twice</strong>: once to create your
          passkey, and once to tie it to your new Hisseki account.
        </p>
      </form>

      {error && (
        <p role="alert" className="rounded-sm bg-review-tint px-3 py-2 text-body-s text-ink">
          {error}
        </p>
      )}

      <p className="text-center text-body-s text-secondary">
        Your access lives on this device. You confirm each step with Face ID, your fingerprint or your screen lock,
        and Hisseki never sees it.
      </p>

      <div className="flex flex-col items-center gap-3 border-t border-hairline pt-5">
        <button
          type="button"
          onClick={enter}
          disabled={busy !== null}
          className="inline-flex items-center gap-1 rounded-xs text-label-m text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
        >
          {busy === "signin" ? "Signing you in…" : "Already have access? Sign in"}
          {busy !== "signin" && <Icon name="arrow-right" size={14} />}
        </button>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-label-s text-secondary">
          <li className="inline-flex items-center gap-1">
            <Icon name="shield-check" size={14} /> Nothing to memorize
          </li>
          <li className="inline-flex items-center gap-1">
            <Icon name="check" size={14} /> Free to use
          </li>
        </ul>
      </div>
    </div>
  );
}
