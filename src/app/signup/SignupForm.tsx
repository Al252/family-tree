"use client";

import { useActionState } from "react";
import { signup } from "@/app/actions/auth";
import { FormMessage } from "@/components/account/AuthShell";

export function SignupForm({ next, invite, askFamilyPassword }: { next: string; invite: string | null; askFamilyPassword: boolean }) {
  const [state, action, pending] = useActionState(signup, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      {invite && <input type="hidden" name="invite" value={invite} />}
      <div>
        <label htmlFor="name" className="label">
          Your name
        </label>
        <input id="name" name="name" defaultValue={state.fields?.name} autoComplete="name" required autoFocus className="field" />
      </div>
      <div>
        <label htmlFor="email" className="label">
          Email
        </label>
        <input id="email" name="email" defaultValue={state.fields?.email} type="email" autoComplete="username" required className="field" />
      </div>
      <div>
        <label htmlFor="password" className="label">
          Choose a password
        </label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className="field" />
        <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
      </div>
      {askFamilyPassword && (
        <div>
          <label htmlFor="familyPassword" className="label">
            Family password
          </label>
          <input id="familyPassword" name="familyPassword" type="password" autoComplete="off" required className="field" />
          <p className="mt-1 text-xs text-muted">The shared password the family used before accounts.</p>
        </div>
      )}
      <FormMessage state={state} />
      <button className="btn-primary" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
