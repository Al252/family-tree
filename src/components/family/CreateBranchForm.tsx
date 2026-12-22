"use client";

import { useActionState } from "react";
import { createBranch } from "@/app/actions/family";

export function CreateBranchForm({
  people,
  accounts,
}: {
  people: { id: string; name: string; label: string }[];
  accounts: { id: string; name: string; personName: string | null }[];
}) {
  const [state, action, pending] = useActionState(createBranch, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="branch-root" className="label">
            Branch starts from
          </label>
          <select id="branch-root" name="rootPersonId" required className="field" defaultValue="">
            <option value="" disabled>
              Choose an ancestor…
            </option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.label ? ` (${p.label})` : ""}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted">The branch covers them, their partners and all their descendants.</p>
        </div>
        <div>
          <label htmlFor="branch-head" className="label">
            Family head
          </label>
          <select id="branch-head" name="headUserId" className="field" defaultValue="">
            <option value="">Choose later</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.personName ? ` (${a.personName})` : ""}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted">Must be linked to someone in the branch.</p>
        </div>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Creating…" : "Create branch"}
        </button>
      </div>
    </form>
  );
}
