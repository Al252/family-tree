"use client";

import { useActionState, useRef } from "react";
import type { FormState } from "@/app/actions/people";

export function PhotoUpload({ action }: { action: (prev: FormState, fd: FormData) => Promise<FormState> }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const res = await action(prev, fd);
    if (!res.error) formRef.current?.reset();
    return res;
  }, {});
  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-3 rounded-xl border border-dashed border-line-strong bg-ground/60 p-4">
      <label htmlFor="photo-files" className="text-sm font-semibold">
        Add photos or documents
      </label>
      <input id="photo-files" name="files" type="file" multiple accept="image/*,application/pdf" className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-accent-soft file:px-3 file:py-2 file:font-semibold file:text-accent-strong" />
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="photo-caption" className="sr-only">
          Caption
        </label>
        <input id="photo-caption" name="caption" placeholder="Caption (optional)" className="field flex-1" />
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Uploading…" : "Upload"}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
