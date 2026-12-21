"use client";

import { useState, useTransition } from "react";

/** A button for a server action that may refuse with a message (shown inline). */
export function RunButton({
  action,
  label,
  pendingLabel,
  className = "btn-secondary",
}: {
  action: () => Promise<{ error?: string } | void>;
  label: React.ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              const r = await action();
              if (r && r.error) setError(r.error);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Something went wrong.");
            }
          })
        }
      >
        {pending ? (pendingLabel ?? "Working…") : label}
      </button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
