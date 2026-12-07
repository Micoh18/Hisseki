import type { ReactNode } from "react";

/**
 * Collapsed-by-default panel built on <details>, so it works without
 * JavaScript and is announced as expandable by screen readers.
 */
export function Disclosure({
  id,
  title,
  aside,
  children,
}: {
  id?: string;
  title: ReactNode;
  /** Short status shown on the closed row, e.g. "3 milestones + seal". */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details id={id} className="group rounded-md border border-hairline bg-canvas open:shadow-gallery">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-md px-4 py-3.5 select-none hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [&::-webkit-details-marker]:hidden">
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden
          className="shrink-0 text-secondary transition-transform group-open:rotate-90"
        >
          <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="min-w-0 flex-1 text-label-m text-ink">{title}</span>
        {aside && <span className="flex shrink-0 items-center gap-2">{aside}</span>}
      </summary>
      <div className="border-t border-hairline px-4 pt-4 pb-5">{children}</div>
    </details>
  );
}
