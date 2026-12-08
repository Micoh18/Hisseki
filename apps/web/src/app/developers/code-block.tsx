"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";

/** Dark code panel with a copy button. The code is shown exactly as it is copied. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="w-full overflow-hidden rounded-sm bg-ink">
      <div className="flex justify-end border-b border-on-ink/10 px-1.5 py-1">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            } catch {
              // Clipboard refused (permissions or insecure context): nothing to undo.
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-xs px-2 py-1 text-mono-s text-on-ink/70 transition-colors hover:bg-on-ink/10 hover:text-on-ink focus-visible:outline-2 focus-visible:outline-on-ink"
          aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
        >
          <Icon name={copied ? "check" : "copy"} size={14} />
          <span aria-hidden>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3 font-mono text-[12px] leading-[19px] text-on-ink [font-variant-ligatures:none]">
        <code>{code}</code>
      </pre>
    </div>
  );
}
