"use client";

import { useActionState } from "react";
import { ConfirmPassword } from "@/components/account/ConfirmPassword";
import { changePassword, updateProfile } from "@/app/actions/auth";
import { FormMessage } from "./AuthShell";

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [state, action, pending] = useActionState(updateProfile, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="acct-name" className="label">
            Name
          </label>
          <input id="acct-name" name="name" defaultValue={name} autoComplete="name" required className="field" />
        </div>
        <div>
          <label htmlFor="acct-email" className="label">
            Email
          </label>
          <input id="acct-email" name="email" type="email" defaultValue={email} autoComplete="username" required className="field" />
        </div>
      </div>
      <FormMessage state={state} />
      <div>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="pw-current" className="label">
            Current password
          </label>
          <input id="pw-current" name="current" type="password" autoComplete="current-password" required className="field" />
        </div>
        <div>
          <label htmlFor="pw-new" className="label">
            New password
          </label>
          <input id="pw-new" name="password" type="password" autoComplete="new-password" minLength={8} required className="field" />
        </div>
        <ConfirmPassword id="pw-confirm" label="Confirm new password" />
      </div>
      <FormMessage state={state} />
      <div>
        <button className="btn-secondary" disabled={pending}>
          {pending ? "Changing…" : "Change password"}
        </button>
      </div>
    </form>
  );
}
