"use client";

import { useState, useTransition } from "react";

/** Pick a head or second from the eligible members; saves on change. */
export function LeaderSelect({
  action,
  current,
  options,
  label,
  allowNone,
}: {
  action: (fd: FormData) => Promise<{ error?: string }>;
  current: string | null;
  options: { id: string; name: string }[];
  label: string;
  allowNone?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <select
        aria-label={label}
        defaultValue={current ?? ""}
        disabled={pending}
        className="field h-9 w-auto py-0 text-sm"
        onChange={(e) => {
          const fd = new FormData();
          fd.set("userId", e.target.value);
          start(async () => {
            setError(null);
            try {
              const r = await action(fd);
              if (r.error) setError(r.error);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not save.");
            }
          });
        }}
      >
        {(allowNone || !current) && <option value="">Nobody</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
