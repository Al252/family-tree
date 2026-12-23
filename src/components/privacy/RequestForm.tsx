"use client";

import { useActionState } from "react";
import { sendPrivacyRequest } from "@/app/actions/privacy";
import { FormMessage } from "@/components/account/AuthShell";

const KINDS = [
  ["remove", "Take someone off a family tree"],
  ["correct", "Correct someone’s details"],
  ["copy", "Get a copy of what’s held"],
  ["other", "Ask a question or complain"],
];
const ABOUT = [
  ["self", "Me"],
  ["child", "A child I’m the parent or guardian of"],
  ["other", "Someone else, with their permission"],
  ["died", "Someone who has died"],
];

export function RequestForm() {
  const [state, action, pending] = useActionState(sendPrivacyRequest, {});
  if (state.ok) return <FormMessage state={state} />;
  const f = state.fields ?? {};
  // React resets the form after an action, and a select only takes a new default when it is remounted.
  const select = (id: string, label: string, options: string[][]) => (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <select id={id} name={id} key={f[id]} defaultValue={f[id]} className="field">
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      {select("kind", "What would you like?", KINDS)}
      {select("about", "Who is it about?", ABOUT)}
      <div>
        <label htmlFor="personName" className="label">
          Their full name
        </label>
        <input id="personName" name="personName" defaultValue={f.personName} required maxLength={120} className="field" />
        <p className="mt-1 text-xs text-muted">As the family would write it. If it’s about you, your own name.</p>
      </div>
      <div>
        <label htmlFor="familyName" className="label">
          Which family’s tree? <span className="font-normal text-muted">(if you know)</span>
        </label>
        <input id="familyName" name="familyName" defaultValue={f.familyName} maxLength={120} placeholder="e.g. Hart family" className="field" />
      </div>
      <div>
        <label htmlFor="details" className="label">
          Anything that helps us find the right person <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea id="details" name="details" defaultValue={f.details} rows={4} maxLength={2000} className="field" placeholder="e.g. year of birth, a parent’s name, or what needs correcting" />
        <p className="mt-1 text-xs text-muted">Please don’t send ID documents or anything sensitive.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="requesterName" className="label">
            Your name
          </label>
          <input id="requesterName" name="requesterName" defaultValue={f.requesterName} required maxLength={100} autoComplete="name" className="field" />
        </div>
        <div>
          <label htmlFor="requesterEmail" className="label">
            Your email
          </label>
          <input id="requesterEmail" name="requesterEmail" type="email" defaultValue={f.requesterEmail} required autoComplete="email" className="field" />
        </div>
      </div>
      {/* Left empty by people, who never see it. */}
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <label htmlFor="contact_ref">Leave this empty</label>
        <input id="contact_ref" name="contact_ref" tabIndex={-1} autoComplete="off" />
      </div>
      <FormMessage state={state} />
      <button className="btn-primary" disabled={pending}>
        {pending ? "Sending…" : "Send request"}
      </button>
    </form>
  );
}
