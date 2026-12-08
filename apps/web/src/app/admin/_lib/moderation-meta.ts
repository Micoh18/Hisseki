/**
 * Moderation vocabulary shared by the admin UI and the server. Values mirror
 * the `moderation_action` and `moderation_state` enums in the init migration.
 */

export type ModerationState = "none" | "under_review" | "revoked" | "hidden";
export type ModerationAction = "dismiss" | "under_review" | "revoke_seal" | "hide" | "restore";

export const MODERATION_ACTIONS: readonly ModerationAction[] = [
  "dismiss",
  "under_review",
  "revoke_seal",
  "hide",
  "restore",
];

export const ACTION_LABELS: Record<ModerationAction, string> = {
  dismiss: "Dismiss",
  under_review: "Under review",
  revoke_seal: "Withdraw seal",
  hide: "Hide",
  restore: "Restore",
};

export const ACTION_HELP: Record<ModerationAction, string> = {
  dismiss: "The reports do not hold up. The work keeps its public state.",
  under_review: "Shows an “Under review” notice on the public page. The seal stands.",
  revoke_seal: "The public page says Hisseki no longer vouches for the process. The on-chain record stays.",
  hide: "Illegal content only. The public page answers 404 and the work's files are deleted from storage.",
  restore: "Back to the normal public state. Files deleted by Hide do not come back: the artist must upload them again.",
};

export const STATE_LABELS: Record<ModerationState, string> = {
  none: "Public",
  under_review: "Under review",
  revoked: "Seal withdrawn",
  hidden: "Hidden",
};

/** State each action leads to. */
export const ACTION_TARGET: Record<ModerationAction, ModerationState> = {
  dismiss: "none",
  under_review: "under_review",
  revoke_seal: "revoked",
  hide: "hidden",
  restore: "none",
};

/**
 * States an action may start from. Hide may repeat on a hidden work so a
 * storage purge that failed half-way can be retried.
 */
export const ACTION_FROM: Record<ModerationAction, readonly ModerationState[]> = {
  dismiss: ["none", "under_review"],
  under_review: ["none"],
  revoke_seal: ["none", "under_review"],
  hide: ["none", "under_review", "revoked", "hidden"],
  restore: ["revoked", "hidden"],
};

export function allowedActions(state: ModerationState): ModerationAction[] {
  return MODERATION_ACTIONS.filter((action) => ACTION_FROM[action].includes(state));
}

/** The 5-point checklist from the moderation wireframe. */
export const CHECKLIST = [
  "Does each milestone's challenge code match the anchored one, and is it visible in the capture?",
  "Does the timelapse show the work being built, with the code on the canvas?",
  "Is the time between milestones consistent?",
  "Does the final export match the anchored fingerprint?",
  "Does the report bring concrete evidence, or is it an unsupported accusation?",
] as const;

export const MAX_NOTE = 1000;
