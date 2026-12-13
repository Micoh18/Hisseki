"use client";

import { useSyncExternalStore } from "react";
import { ButtonLink } from "@/components/ui/button";
import { readSession } from "@/lib/wallet/session";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

const signedIn = () => readSession() !== null;

/**
 * "Start with Passkey", or "My works" once this browser holds a studio session.
 * The server always renders the signed-out button; the session lives in localStorage.
 */
export function StartOrStudio({ startLabel, studioLabel }: { startLabel: string; studioLabel: string }) {
  const inStudio = useSyncExternalStore(subscribe, signedIn, () => false);
  return inStudio ? (
    <ButtonLink href="/studio" kind="ink" icon="image">
      {studioLabel}
    </ButtonLink>
  ) : (
    <ButtonLink href="/login" kind="ink" icon="key">
      {startLabel}
    </ButtonLink>
  );
}
