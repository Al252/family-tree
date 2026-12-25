"use client";

import { useActionState } from "react";
import { ConfirmPassword } from "@/components/account/ConfirmPassword";
import { signup } from "@/app/actions/auth";
import { FormMessage } from "@/components/account/AuthShell";

export function SignupForm({ next, invite }: { next: string; invite: string | null }) {
  const [state, action, pending] = useActionState(signup, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      {invite && <input type="hidden" name="invite" value={invite} />}
      <div>
        <label htmlFor="name" className="label">
          Your full name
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
      <ConfirmPassword id="password-confirm" />
      {/* Left empty by people, who never see it. */}
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <label htmlFor="contact_ref">Leave this empty</label>
        <input id="contact_ref" name="contact_ref" tabIndex={-1} autoComplete="off" />
      </div>
      <p className="text-xs text-muted">
        By creating an account you agree to the{" "}
        <a href="/terms" target="_blank" className="link">
          terms
        </a>
        . The{" "}
        <a href="/privacy" target="_blank" className="link">
          privacy policy
        </a>{" "}
        says what we keep and who sees it.
      </p>
      <FormMessage state={state} />
      <button className="btn-primary" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
