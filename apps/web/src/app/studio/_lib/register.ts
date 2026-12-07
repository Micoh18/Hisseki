"use client";

import type { WalletSession } from "@/lib/wallet";
import { registerArtist, registerWork } from "./api";
import { ApiFailure } from "./errors";
import { forgetUnregistered } from "./local-store";

/**
 * Registers an on-chain work off-chain (artist row + work row). Safe to repeat:
 * both routes upsert. Uses one confirmation for both calls.
 */
export async function finishRegistration(session: WalletSession, slug: string, title: string | null): Promise<void> {
  if (session.alias) await registerArtist(session, session.alias);
  try {
    await registerWork(session, slug, title);
  } catch (error) {
    // Signed in on a new device before the name was restored.
    if (error instanceof ApiFailure && error.code === "artist_not_registered") {
      throw new ApiFailure(409, "artist_not_registered", "Set your artist name on the account page first.");
    }
    throw error;
  }
  forgetUnregistered(session.address, slug);
}
