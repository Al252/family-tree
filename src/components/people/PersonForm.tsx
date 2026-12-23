"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/actions/people";

export interface PersonFormValues {
  givenName: string;
  surname: string;
  birthSurname: string;
  nickname: string;
  sex: "male" | "female" | "unknown";
  living: "auto" | "yes" | "no";
  birthDate: string;
  birthPlace: string;
  deathDate: string;
  deathPlace: string;
  notes: string;
}

export const EMPTY_PERSON: PersonFormValues = {
  givenName: "",
  surname: "",
  birthSurname: "",
  nickname: "",
  sex: "unknown",
  living: "auto",
  birthDate: "",
  birthPlace: "",
  deathDate: "",
  deathPlace: "",
  notes: "",
};

interface Props {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  initial: PersonFormValues;
  submitLabel: string;
  hidden?: Record<string, string>;
  /** Existing people that can be linked instead of creating someone new. */
  existing?: { id: string; name: string; label: string }[];
  /** Families of the anchor person, to choose which partner a new child belongs to. */
  familyChoices?: { id: string; label: string }[];
  cancelHref: string;
  /** Shown above the buttons, e.g. a "This is me" checkbox. */
  extra?: React.ReactNode;
}

export function PersonForm({ action, initial, submitLabel, hidden, existing, familyChoices, cancelHref, extra }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [deceased, setDeceased] = useState(initial.living === "no" || !!initial.deathDate || !!initial.deathPlace);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}

      {state.error && (
        <p role="alert" className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}

      {familyChoices && familyChoices.length > 1 && (
        <div>
          <label htmlFor="familyId" className="label">
            Other parent
          </label>
          <select id="familyId" name="familyId" className="field" defaultValue={familyChoices[0].id}>
            {familyChoices.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {existing && existing.length > 0 && (
        <fieldset className="flex flex-wrap gap-4">
          <legend className="label">Who is it?</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="_mode" checked={mode === "new"} onChange={() => setMode("new")} />
            Someone new
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="_mode" checked={mode === "existing"} onChange={() => setMode("existing")} />
            Someone already in the tree
          </label>
        </fieldset>
      )}

      {mode === "existing" && existing ? (
        <div>
          <label htmlFor="existingId" className="label">
            Person
          </label>
          <select id="existingId" name="existingId" className="field" required>
            <option value="">Choose a person…</option>
            {existing.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.label ? ` (${p.label})` : ""}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="givenName" className="label">
                First and middle names
              </label>
              <input id="givenName" name="givenName" defaultValue={initial.givenName} className="field" autoComplete="off" autoFocus />
            </div>
            <div>
              <label htmlFor="surname" className="label">
                Surname
              </label>
              <input id="surname" name="surname" defaultValue={initial.surname} className="field" autoComplete="off" />
            </div>
            <div>
              <label htmlFor="birthSurname" className="label">
                Surname at birth <span className="font-normal text-muted">(if different)</span>
              </label>
              <input id="birthSurname" name="birthSurname" defaultValue={initial.birthSurname} className="field" autoComplete="off" />
            </div>
            <div>
              <label htmlFor="nickname" className="label">
                Nickname
              </label>
              <input id="nickname" name="nickname" defaultValue={initial.nickname} className="field" autoComplete="off" />
            </div>
          </div>

          <fieldset>
            <legend className="label">Sex</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              {[
                ["female", "Female"],
                ["male", "Male"],
                ["unknown", "Unknown or other"],
              ].map(([v, l]) => (
                <label key={v} className="flex items-center gap-2">
                  <input type="radio" name="sex" value={v} defaultChecked={initial.sex === v} />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="birthDate" className="label">
                Birth date
              </label>
              <input id="birthDate" name="birthDate" defaultValue={initial.birthDate} placeholder="e.g. 12 Mar 1981, abt 1890" className="field" />
            </div>
            <div>
              <label htmlFor="birthPlace" className="label">
                Birthplace
              </label>
              <input id="birthPlace" name="birthPlace" defaultValue={initial.birthPlace} placeholder="Town, region, country" className="field" />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={deceased} onChange={(e) => setDeceased(e.target.checked)} />
            This person has died
          </label>
          <input type="hidden" name="living" value={deceased ? "no" : initial.living === "yes" ? "yes" : "auto"} />

          {!deceased && (
            <p className="-mt-3 text-xs text-muted">
              For someone living, add only what they’d be happy for the family to see. For a child, ask a parent or guardian first.
            </p>
          )}

          {deceased && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="deathDate" className="label">
                  Date of death
                </label>
                <input id="deathDate" name="deathDate" defaultValue={initial.deathDate} placeholder="e.g. 1998, bef 1950" className="field" />
              </div>
              <div>
                <label htmlFor="deathPlace" className="label">
                  Place of death
                </label>
                <input id="deathPlace" name="deathPlace" defaultValue={initial.deathPlace} className="field" />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="notes" className="label">
              Notes
            </label>
            <textarea id="notes" name="notes" rows={4} defaultValue={initial.notes} className="field" />
          </div>
          <p className="-mt-3 text-xs text-muted">
            Dates can be rough: “1890”, “Mar 1890”, “abt 1890”, “before 1900” or “between 1850 and 1855” all work.
          </p>
        </>
      )}

      {extra}
      <div className="flex gap-3">
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
        <a href={cancelHref} className="btn-secondary">
          Cancel
        </a>
      </div>
    </form>
  );
}
