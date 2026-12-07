"use client";

import { useSyncExternalStore } from "react";
import { currentSession, type WalletSession } from "@/lib/wallet";

/*
 * React view of the Contract A session. The wallet keeps it in localStorage;
 * this store re-reads it when this tab signs in or out (`notifySessionChange`)
 * and when another tab does (`storage` event).
 */

const CHANGE_EVENT = "hisseki:session";
const ALIAS_KEY = "hisseki.studio.alias.v1";

let cache: { key: string; value: WalletSession | null } | null = null;

function snapshot(): WalletSession | null {
  const value = currentSession();
  const override = value ? readAliasOverride(value.address) : null;
  const merged = value && override ? { ...value, alias: override } : value;
  const key = JSON.stringify(merged);
  if (!cache || cache.key !== key) cache = { key, value: merged };
  return cache.value;
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

/** Undefined during prerender and hydration; then the session or null. */
export function useWalletSession(): WalletSession | null | undefined {
  return useSyncExternalStore<WalletSession | null | undefined>(subscribe, snapshot, () => undefined);
}

export function notifySessionChange() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function readAliases(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ALIAS_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function readAliasOverride(address: string): string | null {
  const value = readAliases()[address];
  return typeof value === "string" && value.trim() ? value : null;
}

/**
 * The display name the artist chose in the studio. The wallet only remembers
 * the alias in the browser that created the account; this keeps the one
 * restored from Hisseki's records or edited on the account page.
 */
export function rememberAlias(address: string, alias: string) {
  try {
    const aliases = readAliases();
    aliases[address] = alias;
    localStorage.setItem(ALIAS_KEY, JSON.stringify(aliases));
  } catch {
    // Private mode without storage: the alias stays for this page only.
  }
  notifySessionChange();
}

/** Same-origin path to return to after signing in, or null. */
export function safeNextPath(value: string | null): string | null {
  if (!value || !value.startsWith("/studio") || value.startsWith("//")) return null;
  return value;
}
