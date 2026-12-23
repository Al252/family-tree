"use client";

import { useActionState } from "react";
import { correctEmail, deleteMyAccount, requestReset, resendConfirmation, sendTestEmail, setEmailNotices } from "@/app/actions/auth";
import { FormMessage } from "./AuthShell";

export function ResendButton() {
  const [state, action, pending] = useActionState(resendConfirmation, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button className="btn-secondary h-10 px-4" disabled={pending}>
        {pending ? "Sending…" : "Send the link again"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

/** Shown to new accounts before they can look for a family. */
export function ConfirmEmailPanel({ email }: { email: string }) {
  const [state, action, pending] = useActionState(correctEmail, {});
  return (
    <section className="card p-6">
      <h2 className="font-display text-[22px] leading-tight">Confirm your email address</h2>
      <p className="mt-1 mb-4 text-sm text-muted">
        We sent a link to <span className="font-semibold text-ink">{email}</span>. Open it, then come back here to find your family or start a new
        one. If it hasn’t arrived in a few minutes, check your spam folder.
      </p>
      <ResendButton />
      <details className="mt-4">
        <summary className="link cursor-pointer text-sm">Wrong address?</summary>
        <form action={action} className="mt-3 flex flex-col gap-3">
          <div className="flex gap-2">
            <label htmlFor="correct-email" className="sr-only">
              Your email
            </label>
            <input id="correct-email" name="email" type="email" required autoComplete="email" placeholder="Your email" className="field" />
            <button className="btn-secondary shrink-0" disabled={pending}>
              {pending ? "Sending…" : "Use this one"}
            </button>
          </div>
          <FormMessage state={state} />
        </form>
      </details>
    </section>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestReset, {});
  if (state.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <div>
        <label htmlFor="email" className="label">
          Email
        </label>
        <input id="email" name="email" type="email" defaultValue={state.fields?.email} autoComplete="username" required autoFocus className="field" />
      </div>
      <FormMessage state={state} />
      <button className="btn-primary" disabled={pending}>
        {pending ? "Sending…" : "Email me a link"}
      </button>
    </form>
  );
}

export function EmailNoticesForm({ on }: { on: boolean }) {
  const [state, action, pending] = useActionState(setEmailNotices, {});
  return (
    <form action={action} className="flex flex-col gap-1 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="on"
          key={String(on)}
          defaultChecked={on}
          disabled={pending}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className="h-4 w-4 accent-accent"
        />
        Email me about edits to approve, join requests and answers
      </label>
      <p className="text-xs text-muted">Changes of family head and account security are always emailed.</p>
      <FormMessage state={state} />
    </form>
  );
}

export function TestEmailButton() {
  const [state, action, pending] = useActionState(sendTestEmail, {});
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Sending…" : "Send me a test email"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

type Family = { id: string; name: string };
const names = (l: Family[]) => l.map((t) => t.name).join(", ");

export function DeleteAccountForm({ plan }: { plan: { deletes: Family[]; blocked: Family[]; leaves: Family[] } }) {
  const [state, action, pending] = useActionState(deleteMyAccount, {});
  if (plan.blocked.length)
    return (
      <p className="text-sm text-muted">
        You’re the only owner of {names(plan.blocked)}. Make someone else an owner under Family members first, so the family isn’t left without
        one.
      </p>
    );
  return (
    <details>
      <summary className="cursor-pointer text-sm text-danger hover:underline">Delete my account…</summary>
      <form action={action} className="mt-4 flex flex-col gap-4">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Your sign-in, email address and settings are deleted straight away. This can’t be undone.</li>
          {plan.leaves.length > 0 && (
            <li>
              You leave {names(plan.leaves)}. The person you’re linked to and photos you added stay on the tree, because they belong to the family.
              If you want your details taken off it, do that or ask a family head before you delete your account.
            </li>
          )}
          {plan.deletes.length > 0 && (
            <li className="font-semibold text-danger">
              Nobody else belongs to {names(plan.deletes)}, so the whole tree and its photos are deleted too. Download a copy first from Import /
              export if you want one.
            </li>
          )}
        </ul>
        {plan.deletes.map((t) => (
          <label key={t.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="deletes" value={t.id} required className="h-4 w-4" />
            Delete the {t.name} tree and its photos
          </label>
        ))}
        <div className="max-w-xs">
          <label htmlFor="delete-password" className="label">
            Your password
          </label>
          <input id="delete-password" name="password" type="password" autoComplete="current-password" required className="field" />
        </div>
        <FormMessage state={state} />
        <div>
          <button className="btn-danger" disabled={pending}>
            {pending ? "Deleting…" : "Delete my account for good"}
          </button>
        </div>
      </form>
    </details>
  );
}
