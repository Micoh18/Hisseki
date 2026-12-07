"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";

/**
 * Accepts a full verification link (…/w/ARTIST/slug) or a canonical work id
 * (ARTIST/slug) and opens the public record.
 */
function toPath(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  const fromLink = /\/w\/([GC][A-Z2-7]{55})\/([^/?#\s]+)/.exec(value);
  if (fromLink) return `/w/${fromLink[1]}/${fromLink[2]}`;
  const canonical = /^([GC][A-Z2-7]{55})\/([^/?#\s]+)$/.exec(value);
  if (canonical) return `/w/${canonical[1]}/${encodeURIComponent(canonical[2]!)}`;
  return null;
}

export function VerifyForm() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const path = toPath(value);
        if (!path) {
          setError("Paste the verification link from the QR code, or an id like G…/my-work.");
          return;
        }
        setError(null);
        router.push(path);
      }}
    >
      <label htmlFor="verify-input" className="text-label-m text-ink">
        Verify a work
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="verify-input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Paste a Hisseki verification link"
          className="min-w-0 flex-1 rounded-sm border border-strong bg-canvas px-3 py-2.5 text-body-m text-ink placeholder:text-muted focus:border-ink focus:outline-none"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "verify-error" : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 rounded-sm bg-ink px-4 py-2.5 text-label-m text-on-ink hover:bg-ink/90"
        >
          Verify
          <Icon name="arrow-right" size={16} />
        </button>
      </div>
      {error && (
        <p id="verify-error" className="text-body-s text-vermilion">
          {error}
        </p>
      )}
    </form>
  );
}
