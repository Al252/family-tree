"use client";

import { useActionState, useState } from "react";
import { answerPrivacyRequest, askFamilyAbout, removePersonFor } from "@/app/actions/privacy";
import { FormMessage } from "@/components/account/AuthShell";
import { RunButton } from "@/components/family/RunButton";

export function MatchActions({ requestId, personId, asked, canRemove }: { requestId: string; personId: string; asked: boolean; canRemove: boolean }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {asked ? (
        <span className="text-xs text-muted">Family asked</span>
      ) : (
        <RunButton action={askFamilyAbout.bind(null, requestId, personId)} label="Ask the family" className="btn-secondary h-9 px-3 text-sm" />
      )}
      {canRemove &&
        (sure ? (
          <>
            <RunButton action={removePersonFor.bind(null, requestId, personId)} label="Yes, delete for good" className="btn-danger h-9 px-3 text-sm" />
            <button type="button" className="btn-secondary h-9 px-3 text-sm" onClick={() => setSure(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className="btn-danger h-9 px-3 text-sm" onClick={() => setSure(true)}>
            Remove from tree
          </button>
        ))}
    </div>
  );
}

export function ReplyForm({ requestId, emails }: { requestId: string; emails: boolean }) {
  const [state, action, pending] = useActionState(answerPrivacyRequest.bind(null, requestId), {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div>
        <label htmlFor={`reply-${requestId}`} className="label">
          {emails ? "Your reply" : "What you did or told them"}
        </label>
        <textarea id={`reply-${requestId}`} name="reply" rows={3} required maxLength={4000} className="field" />
        <p className="mt-1 text-xs text-muted">
          {emails
            ? "Say what you did. Don’t confirm that someone is on a tree unless you’re sure who is asking."
            : "The site can’t send email yet, so write to them yourself first."}
        </p>
      </div>
      <FormMessage state={state} />
      <div>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Working…" : emails ? "Send reply and close" : "Close request"}
        </button>
      </div>
    </form>
  );
}
