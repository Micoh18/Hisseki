/**
 * SLOT: "Report this work" trigger.
 *
 * The report modal and its trigger live in `components/report/**` (reports and
 * moderation). Render that trigger here, passing `artist` and `slug`; this
 * component is the only place the public page needs to change. Until then it
 * renders nothing, so the page never shows a control that does not work.
 * Keep the trigger discreet (a text-style button), per the UX notes.
 */
export function ReportSlot({ artist, slug }: { artist: string; slug: string }) {
  void artist;
  void slug;
  return null;
}
