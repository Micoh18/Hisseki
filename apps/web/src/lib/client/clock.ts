"use client";

import { useSyncExternalStore } from "react";

/*
 * Time and "am I in the browser" hooks. Both return null on the server and
 * during hydration, so prerendering never reads the clock (Cache Components
 * rejects Date.now() in render) and local-time text never mismatches.
 */

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribeSeconds(listener: () => void) {
  listeners.add(listener);
  if (!timer) timer = setInterval(() => listeners.forEach((l) => l()), 1000);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const nowSeconds = () => Math.floor(Date.now() / 1000);
const serverNull = () => null;

/** Current unix time in seconds, ticking every second. Null before hydration. */
export function useNowSeconds(): number | null {
  return useSyncExternalStore(subscribeSeconds, nowSeconds, serverNull);
}

const noopSubscribe = () => () => {};

/** True once rendering in the browser. */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
