"use client";

import { useActionState } from "react";
import { updateFamily } from "@/app/actions/settings";

export function FamilyForm({ name, surname, origin, canEdit }: { name: string; surname: string; origin: string; canEdit: boolean }) {
  const [state, action, pending] = useActionState(updateFamily, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div>
        <label htmlFor="tree-name" className="label">
          Family name
        </label>
        <input id="tree-name" name="name" defaultValue={name} className="field" required disabled={!canEdit} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="tree-surname" className="label">
            Surname
          </label>
          <input id="tree-surname" name="surname" defaultValue={surname} className="field" disabled={!canEdit} />
          <p className="mt-1 text-xs text-muted">New members with this surname are shown your family.</p>
        </div>
        <div>
          <label htmlFor="tree-origin" className="label">
            Place of origin
          </label>
          <input id="tree-origin" name="origin" defaultValue={origin} placeholder="e.g. Leeds, England" className="field" disabled={!canEdit} />
          <p className="mt-1 text-xs text-muted">Helps tell your family apart from others with the same surname.</p>
        </div>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="text-sm text-accent">
          {state.ok}
        </p>
      )}
      {canEdit && (
        <div>
          <button className="btn-primary" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </form>
  );
}
