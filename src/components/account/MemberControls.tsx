"use client";

import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import { createInvite, createResetLink, type LinkResult } from "@/app/actions/members";

/** Shows a one-time link with the site's own address and a copy button. */
function ShareLink({ result }: { result: LinkResult }) {
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const [copied, setCopied] = useState(false);
  if (result.error)
    return (
      <p role="alert" className="text-sm text-danger">
        {result.error}
      </p>
    );
  if (!result.path) return null;
  const url = origin + result.path;
  return (
    <div className="rounded-2xl border border-line bg-ground p-3">
      <p className="mb-2 text-xs text-muted">{result.label}. Send it to them yourself, for example by text or email.</p>
      <div className="flex gap-2">
        <input readOnly value={url} aria-label="Link to share" className="field min-w-0 flex-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn-secondary shrink-0"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

export function InviteForm() {
  const [state, action, pending] = useActionState(createInvite, {});
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="invite-note" className="label">
            Who is it for? (optional)
          </label>
          <input id="invite-note" name="note" placeholder="e.g. Aunt Mary" maxLength={100} className="field" />
        </div>
        <div>
          <label htmlFor="invite-role" className="label">
            Access
          </label>
          <select id="invite-role" name="role" defaultValue="editor" className="field">
            <option value="editor">Editor</option>
            <option value="viewer">Viewer</option>
            <option value="owner">Owner</option>
          </select>
        </div>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Making link…" : "Create invite link"}
        </button>
      </form>
      <ShareLink key={state.path} result={state} />
    </div>
  );
}

export function ResetLinkButton({ userId }: { userId: string }) {
  const [result, setResult] = useState<LinkResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="link text-left text-xs" disabled={pending} onClick={() => start(async () => setResult(await createResetLink(userId)))}>
        {pending ? "Making link…" : "Password reset link"}
      </button>
      {result && <ShareLink key={result.path} result={result} />}
    </div>
  );
}

export function RoleSelect({ action, role, disabled }: { action: (fd: FormData) => Promise<void>; role: string; disabled?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <select
      name="role"
      aria-label="Access"
      defaultValue={role}
      disabled={disabled || pending}
      className="field h-9 w-auto py-0 text-sm"
      onChange={(e) => {
        const fd = new FormData();
        fd.set("role", e.target.value);
        start(() => action(fd));
      }}
    >
      <option value="owner">Owner</option>
      <option value="editor">Editor</option>
      <option value="viewer">Viewer</option>
    </select>
  );
}
