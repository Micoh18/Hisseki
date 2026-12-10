import { HissekiProtocolError } from "@hisseki/sdk";
import { WalletError } from "@/lib/wallet";
import { waitPhrase } from "@/lib/wallet/rate-limit";

/** A failed call to the off-chain API (Contract B). */
export class ApiFailure extends Error {
  readonly status: number;
  readonly code: string;
  /** Seconds from the Retry-After header of a 429, when present. */
  readonly retryAfterSeconds?: number;

  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "ApiFailure";
    this.status = status;
    this.code = code;
    if (retryAfterSeconds) this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isCancelled(error: unknown): boolean {
  return error instanceof WalletError && error.code === "cancelled";
}

/**
 * True when the contract itself refused the call. Anything else that is not a
 * cancellation (relay, network, a lost answer) leaves the outcome unknown.
 */
export function isRefusal(error: unknown): boolean {
  return error instanceof HissekiProtocolError;
}

/** Shown when a write may or may not have landed. The same code cannot be used twice, so retrying is safe. */
export const UNCONFIRMED_WRITE =
  "We could not confirm whether this was saved. Check your connection and press the button again: it cannot be saved twice.";

export const CHAIN_UNREACHABLE = "We could not reach the network. Check your connection and try again.";

const PROTOCOL: Record<HissekiProtocolError["code"], string> = {
  ChallengeExpired: "This code expired before it was saved. Ask for another one, it is free and takes 3 seconds.",
  MilestoneTooSoon: "It is too soon after your last milestone. Keep working and save this one a little later.",
  ChallengeNotFound: "This code was already used or replaced by a newer one. Ask for a new code.",
  WorkAlreadySealed: "This work is already sealed. Its record can no longer change.",
  WorkAlreadyExists: "You already have a work with this name.",
  NoMilestones: "Save at least one milestone before sealing.",
  Unauthorized: "This work belongs to another artist.",
  InvalidInput: "Something in this step is not valid. Check the file and try again.",
  WorkNotFound: "We could not find this work in your studio.",
};

const API: Record<string, string> = {
  hash_mismatch: "This is not the file you saved. Choose exactly the same file, without editing or re-exporting it.",
  file_too_large: "This file is too large. Images can be up to 25 MB and videos up to 200 MB.",
  unsupported_file: "This file type is not supported. Use PNG, JPEG, WebP or TIFF images, or MP4 or MOV video.",
  work_hidden: "This work was hidden after a report, so it cannot be changed.",
  proof_required: "We could not confirm it is you. Try again.",
  invalid_proof: "We could not confirm it is you. Try again.",
  chain_unavailable: "We could not reach the network. Check your connection and try again.",
  work_not_on_chain: "This work is still being created. Wait a few seconds and try again.",
  artist_not_registered: "Add your artist name on the Account page first, then try again.",
  rate_limited: "Too many attempts from this connection. Wait a few minutes and try again.",
  upload_limit: "This work has too many unfinished uploads. Wait a couple of hours and try again.",
  upload_expired: "This upload took too long. Try again.",
  not_anchored_yet: "This step is still being saved. Wait a few seconds and try again.",
};

function rateLimited(retryAfterSeconds: number | undefined): string {
  if (!retryAfterSeconds) return API.rate_limited;
  return `Too many attempts from this connection. Wait ${waitPhrase(retryAfterSeconds)} and try again.`;
}

/**
 * Artist-language message for anything a studio action can throw. Never
 * mentions keys, wallets, networks, fees or error codes.
 */
export function artistMessage(error: unknown): string {
  if (error instanceof HissekiProtocolError) return PROTOCOL[error.code] ?? PROTOCOL.InvalidInput;
  if (error instanceof WalletError) {
    switch (error.code) {
      case "cancelled":
        return "You closed the confirmation, so nothing was saved. Try again when you are ready.";
      case "unsupported":
        if (/no hisseki account/i.test(error.message)) {
          return "We could not find a Hisseki access on this device. Create your access first.";
        }
        if (/name/i.test(error.message)) return "Choose a name of up to 64 characters.";
        return "This browser cannot keep a secure access here. Use a recent Safari, Chrome, Edge or Firefox.";
      case "network":
        if (/still being created/i.test(error.message)) {
          return "Your access is still being created. Wait a minute and press the button again: it continues the same access, without a new passkey.";
        }
        if (/confirmed yet/i.test(error.message)) {
          return "Your access was created a moment ago and is still being confirmed. Wait a minute and sign in again.";
        }
        return "We could not reach the network. Check your connection and try again.";
      case "relayer":
        if (error.retryAfterSeconds || /rate|too many|429/i.test(error.message)) return rateLimited(error.retryAfterSeconds);
        return "Hisseki could not save this right now. Try again in a moment.";
    }
  }
  if (error instanceof ApiFailure) {
    if (error.code === "rate_limited") return rateLimited(error.retryAfterSeconds);
    if (API[error.code]) return API[error.code];
    if (error.status === 429) return rateLimited(error.retryAfterSeconds);
    if (error.status === 0) return API.chain_unavailable;
    if (error.status >= 500) return "Hisseki could not save this right now. Try again in a moment.";
    return "Something went wrong with this step. Try again.";
  }
  if (error instanceof TypeError) return API.chain_unavailable;
  return "Something went wrong. Try again in a moment.";
}

/** Keeps the technical detail in the console for support, never on screen. */
export function logFailure(context: string, error: unknown) {
  console.error(`[studio] ${context}`, error);
}
