"use client";

import { useActionState } from "react";
import { resetPassword } from "@/app/actions/auth";
import { FormMessage } from "@/components/account/AuthShell";

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword.bind(null, token), {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div>
        <label htmlFor="password" className="label">
          New password
        </label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required autoFocus className="field" />
        <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
      </div>
      <FormMessage state={state} />
      <button className="btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Set password and sign in"}
      </button>
    </form>
  );
}
