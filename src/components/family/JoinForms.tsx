"use client";

import { useActionState } from "react";
import { claimOrphanedFamily, requestToJoin, startFamily } from "@/app/actions/join";

export function JoinRequestForm({ treeId, branches }: { treeId: string; branches: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(requestToJoin.bind(null, treeId), {});
  if (state.ok)
    return (
      <p role="status" className="text-sm text-accent">
        {state.ok}
      </p>
    );
  return (
    <form action={action} className="flex flex-col gap-3">
      <div>
        <label htmlFor={`msg-${treeId}`} className="label">
          How are you related?
        </label>
        <textarea
          id={`msg-${treeId}`}
          name="message"
          rows={2}
          required
          maxLength={500}
          placeholder="e.g. I’m Daniel, son of Thomas Hart and Ruth Bell, born 1984 in Leeds"
          className="field"
        />
      </div>
      {branches.length > 0 && (
        <div>
          <label htmlFor={`br-${treeId}`} className="label">
            Your branch (optional)
          </label>
          <select id={`br-${treeId}`} name="branchId" className="field" defaultValue="">
            <option value="">Not sure</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Sending…" : "Ask to join"}
        </button>
      </div>
    </form>
  );
}

export function StartFamilyForm({ surname }: { surname: string }) {
  const [state, action, pending] = useActionState(startFamily, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="new-surname" className="label">
            Family surname
          </label>
          <input id="new-surname" name="surname" defaultValue={surname} required maxLength={60} className="field" />
        </div>
        <div>
          <label htmlFor="new-origin" className="label">
            Place of origin (optional)
          </label>
          <input id="new-origin" name="origin" placeholder="e.g. Kumasi, Ghana" maxLength={120} className="field" />
        </div>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Starting…" : "Start a new family"}
        </button>
      </div>
    </form>
  );
}

export function ClaimFamilyForm() {
  const [state, action, pending] = useActionState(claimOrphanedFamily, {});
  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex-1">
        <label htmlFor="claim-password" className="label">
          Family password
        </label>
        <input id="claim-password" name="password" type="password" autoComplete="off" required className="field" />
      </div>
      <button className="btn-primary" disabled={pending}>
        {pending ? "Checking…" : "Claim as owner"}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-danger sm:basis-full">
          {state.error}
        </p>
      )}
    </form>
  );
}
