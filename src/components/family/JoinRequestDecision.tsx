"use client";

import { useState, useTransition } from "react";
import { decideJoin } from "@/app/actions/join";

/** Approve (as editor or viewer, optionally linking them to a person) or decline a request to join. */
export function JoinRequestDecision({ userId, people }: { userId: string; people: { id: string; name: string; label: string }[] }) {
  const [role, setRole] = useState("editor");
  const [personId, setPersonId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (approve: boolean) =>
    start(async () => {
      setError(null);
      const fd = new FormData();
      fd.set("role", role);
      fd.set("personId", personId);
      const r = await decideJoin(userId, approve, fd);
      if (r.error) setError(r.error);
    });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Access" value={role} onChange={(e) => setRole(e.target.value)} className="field h-9 w-auto py-0 text-sm">
          <option value="editor">Editor</option>
          <option value="viewer">Viewer</option>
        </select>
        <select aria-label="This person is" value={personId} onChange={(e) => setPersonId(e.target.value)} className="field h-9 w-auto max-w-64 py-0 text-sm">
          <option value="">Not on the tree yet</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              They are {p.name}
              {p.label ? ` (${p.label})` : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-primary h-9 px-3 text-sm" disabled={pending} onClick={() => run(true)}>
          Approve
        </button>
        <button type="button" className="btn-secondary h-9 px-3 text-sm" disabled={pending} onClick={() => run(false)}>
          Decline
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
