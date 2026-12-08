const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

/** Ledger close time, rendered in UTC so the server output is deterministic. */
export function formatLedgerTime(unixSeconds: number): string {
  return `${DATE_TIME.format(new Date(unixSeconds * 1000))} UTC`;
}

const SHORT_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

/** Compact ledger time for narrow rows: "06 Dec · 21:37 UTC". */
export function formatShortLedgerTime(unixSeconds: number): string {
  const parts = SHORT_DATE_TIME.formatToParts(new Date(unixSeconds * 1000));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")} ${get("month")} · ${get("hour")}:${get("minute")} UTC`;
}

/** Compact gap between two milestones: "+26 h", "+3 days", "+2 d 8 h". */
export function formatGap(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86_400);
  const hours = Math.floor((s % 86_400) / 3_600);
  const minutes = Math.floor((s % 3_600) / 60);
  if (days >= 3 && hours === 0) return `+${days} days`;
  if (days >= 3) return `+${days} d ${hours} h`;
  if (days >= 1) return `+${days * 24 + hours} h`;
  if (hours >= 1) return minutes ? `+${hours} h ${minutes} min` : `+${hours} h`;
  if (minutes >= 1) return `+${minutes} min`;
  return `+${s} s`;
}

/**
 * Whole span for the metric strip: value + unit, e.g. { value: "4", unit: "days" }.
 * Rounded down, never up: 36 hours is "1 day", not "2 days".
 */
export function formatSpan(seconds: number): { value: string; unit: string } {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 86_400) {
    const days = Math.floor(s / 86_400);
    return { value: String(days), unit: days === 1 ? "day" : "days" };
  }
  if (s >= 3_600) {
    const hours = Math.floor(s / 3_600);
    return { value: String(hours), unit: hours === 1 ? "hour" : "hours" };
  }
  if (s >= 60) {
    const minutes = Math.floor(s / 60);
    return { value: String(minutes), unit: minutes === 1 ? "minute" : "minutes" };
  }
  return { value: String(s), unit: s === 1 ? "second" : "seconds" };
}

/** "3 milestones · 4 days": the backing shown next to the seal, everywhere. */
export function formatBacking(milestones: number, spanSeconds: number): string {
  if (spanSeconds <= 0) return `${milestones} ${milestones === 1 ? "milestone" : "milestones"} · just started`;
  const span = formatSpan(spanSeconds);
  return `${milestones} ${milestones === 1 ? "milestone" : "milestones"} · ${span.value} ${span.unit}`;
}

/** ISO-like UTC stamp for audit tables: 2026-12-08 10:42:17 UTC. */
export function formatUtc(unixSeconds: number): string {
  return `${new Date(unixSeconds * 1000).toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

/** 9f2c41d0a8e3…b7e41a3c */
export function shortHash(hex: string, head = 12, tail = 8): string {
  return hex.length <= head + tail + 1 ? hex : `${hex.slice(0, head)}…${hex.slice(-tail)}`;
}

/** GBUJEX…KGJZ */
export function shortAddress(address: string): string {
  return address.length <= 12 ? address : `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** mm:ss for timelapse positions. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(s / 60);
  return `${String(minutes).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** On-chain labels are free text written by the artist's app; show them as a title. */
export function milestoneTitle(label: string): string {
  const clean = label.replace(/[_-]+/g, " ").trim();
  if (!clean) return "Milestone";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function formatMedium(medium: string): string {
  switch (medium) {
    case "digital":
      return "Digital illustration";
    case "painting":
      return "Painting";
    case "design":
      return "Design";
    default:
      return milestoneTitle(medium);
  }
}
