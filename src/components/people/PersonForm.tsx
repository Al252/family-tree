"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/actions/people";
import { Avatar } from "@/components/Avatar";
import { PersonIcon } from "@/components/icons";
import { Segmented } from "@/components/Segmented";
import type { PersonFormValues } from "@/lib/person-form";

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

  const [sex, setSex] = useState(initial.sex);
  const [name, setName] = useState([initial.givenName, initial.surname]);
  const [pick, setPick] = useState("");
  const picked = mode === "existing" ? existing?.find((p) => p.id === pick) : undefined;
  const full = picked?.name ?? (mode === "existing" ? "" : name.map((n) => n.trim()).filter(Boolean).join(" "));

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {/* The portrait their name brings, changing as it is typed. */}
      <div className="flex flex-col items-center gap-3 text-center" aria-hidden="true">
        {full ? (
          <Avatar name={full} size={104} className="shadow-[0_12px_32px_rgb(0_0_0/0.14)]" />
        ) : (
          <span className="flex h-26 w-26 items-center justify-center rounded-full bg-fill text-muted">
            <PersonIcon size={46} />
          </span>
        )}
        <p className="min-h-7 text-xl font-semibold tracking-tight">{full}</p>
      </div>
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}

      {state.error && (
        <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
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
        <Segmented
          label="Who is it?"
          name="_mode"
          options={[
            { id: "new", label: "Someone new" },
            { id: "existing", label: "Already in the tree" },
          ]}
          value={mode}
          onChange={setMode}
        />
      )}

      {mode === "existing" && existing ? (
        <div>
          <label htmlFor="existingId" className="label">
            Person
          </label>
          <select id="existingId" name="existingId" className="field" required value={pick} onChange={(e) => setPick(e.target.value)}>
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
              <input id="givenName" name="givenName" defaultValue={initial.givenName} onChange={(e) => setName([e.target.value, name[1]])} className="field" autoComplete="off" autoFocus />
            </div>
            <div>
              <label htmlFor="surname" className="label">
                Surname
              </label>
              <input id="surname" name="surname" defaultValue={initial.surname} onChange={(e) => setName([name[0], e.target.value])} className="field" autoComplete="off" />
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

          <div>
            <p className="label" aria-hidden="true">
              Sex
            </p>
            <Segmented
              label="Sex"
              name="sex"
              options={[
                { id: "female", label: "Female" },
                { id: "male", label: "Male" },
                { id: "unknown", label: "Not known or other" },
              ]}
              value={sex}
              onChange={setSex}
              small
            />
          </div>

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

          <label className="flex cursor-pointer flex-row-reverse items-center justify-between gap-4 rounded-2xl bg-surface p-4">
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
      <div className="flex gap-3 *:flex-1">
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
