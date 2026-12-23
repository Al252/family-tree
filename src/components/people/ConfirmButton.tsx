"use client";

import { useState, useTransition } from "react";

/** A button that asks "Are you sure?" inline (no browser dialog) before running a server action. */
export function ConfirmButton({
  action,
  label,
  confirmLabel = "Yes, remove",
  className = "btn-danger",
  prompt = "Are you sure?",
}: {
  action: () => Promise<void>;
  label: React.ReactNode;
  confirmLabel?: string;
  className?: string;
  prompt?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  if (!asking)
    return (
      <button type="button" className={className} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-sm">
      <span className="text-ink-2">{prompt}</span>
      <button type="button" className="btn-danger h-10 px-3" disabled={pending} onClick={() => start(() => action())}>
        {pending ? "Working…" : confirmLabel}
      </button>
      <button type="button" className="btn-secondary h-10 px-3" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}
