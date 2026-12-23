"use client";

import { useMemo, useState } from "react";
import { linkMe } from "@/app/actions/family";
import { Avatar } from "@/components/Avatar";
import { RunButton } from "./RunButton";

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Search the tree for yourself and press "This is me". */
export function PickMe({ people }: { people: { id: string; name: string; label: string; taken: boolean }[] }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const f = fold(q.trim());
    return people.filter((p) => !f || fold(p.name).includes(f)).slice(0, 30);
  }, [q, people]);
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="find-me" className="label">
        Find yourself
      </label>
      <input id="find-me" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type your name…" className="field" />
      <ul className="flex flex-col divide-y divide-line">
        {shown.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <Avatar name={p.name} size={44} />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{p.name}</span>
              {p.label && <span className="text-muted"> · {p.label}</span>}
            </span>
            {p.taken ? (
              <span className="text-xs text-muted">Linked to another account</span>
            ) : (
              <RunButton action={linkMe.bind(null, p.id)} label="This is me" className="btn-secondary h-10 px-4" />
            )}
          </li>
        ))}
        {shown.length === 0 && <li className="py-2 text-sm text-muted">No one matches. You can add yourself below.</li>}
      </ul>
    </div>
  );
}
