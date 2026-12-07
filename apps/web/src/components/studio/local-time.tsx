"use client";

import { useIsClient } from "@/lib/client/clock";

const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

const FULL = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZoneName: "short",
});

const FORMATS = { "date-time": DATE_TIME, date: DATE, full: FULL } as const;

/**
 * A ledger timestamp in the artist's own time zone. Renders an empty
 * placeholder on the server, then the local text once hydrated.
 */
export function LocalTime({
  unixSeconds,
  format = "date-time",
  className,
}: {
  unixSeconds: number;
  format?: keyof typeof FORMATS;
  className?: string;
}) {
  const isClient = useIsClient();
  const date = new Date(unixSeconds * 1000);
  return (
    <time dateTime={date.toISOString()} className={className}>
      {isClient ? FORMATS[format].format(date) : " "}
    </time>
  );
}
