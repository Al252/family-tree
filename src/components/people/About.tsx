"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { EditIcon } from "@/components/icons";

const MAX = 4000;
/** Ways in for someone facing an empty box. */
const STARTERS = ["I grew up in ", "I work as ", "I love ", "People may not know that I "];

/** Who this person is, written and changed in place on their profile. */
export function About({
  text,
  name,
  isMe,
  canEdit,
  asks,
  action,
}: {
  text: string;
  name: string;
  isMe: boolean;
  canEdit: boolean;
  /** Saving sends it to a family head first. */
  asks: boolean;
  action: (text: string) => Promise<{ error?: string; queued?: boolean }>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const area = useRef<HTMLTextAreaElement>(null);
  const editing = draft !== null;

  useEffect(() => {
    const el = area.current;
    if (!editing || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  const open = () => {
    setError("");
    setSent(false);
    setDraft(text);
  };
  const save = () =>
    start(async () => {
      try {
        const r = await action(draft ?? "");
        if (r.error) return setError(r.error);
        setSent(!!r.queued);
        setDraft(null);
      } catch {
        setError("That didn’t save. Check your connection and try again.");
      }
    });
  const begin = (s: string) => {
    setDraft((d) => (d?.trim() ? `${d.trimEnd()}\n${s}` : s));
    area.current?.focus();
  };

  return (
    <section className="card p-5 md:p-7" aria-labelledby="about-h">
      <div className="flex items-center justify-between gap-4">
        <h2 id="about-h" className="title-2">
          About {isMe ? "you" : name}
        </h2>
        {canEdit && !editing && text && (
          <button type="button" onClick={open} className="btn-secondary h-10 px-4">
            <EditIcon size={16} />
            Edit<span className="sr-only"> what’s written about {isMe ? "you" : name}</span>
          </button>
        )}
      </div>

      {editing ? (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <textarea
            ref={area}
            aria-labelledby="about-h"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MAX}
            rows={5}
            className="field field-sizing-content min-h-36 leading-relaxed"
            placeholder={isMe ? "Who are you? Write it as you’d tell a cousin you’ve never met." : `Who is ${name}? What they do, what they love, a story worth keeping.`}
          />
          {isMe && (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Ways to start">
              {STARTERS.map((s) => (
                <button key={s} type="button" onClick={() => begin(s)} className="press h-10 cursor-pointer rounded-full bg-fill px-4 text-sm text-ink-2 hover:bg-line">
                  {s.trim()}…
                </button>
              ))}
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" className="btn-primary" disabled={pending || draft.trim() === text}>
              {pending ? "Saving…" : asks ? "Send for approval" : "Save"}
            </button>
            <button type="button" className="btn-secondary" disabled={pending} onClick={() => setDraft(null)}>
              Cancel
            </button>
            <p className="text-sm text-muted">{draft.length > MAX - 500 ? `${MAX - draft.length} characters left` : "Everyone in the family can read this."}</p>
          </div>
        </form>
      ) : text ? (
        <p className="mt-3 max-w-[68ch] text-lg leading-relaxed break-words whitespace-pre-line text-ink-2">{text}</p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <p className="text-ink-2">{isMe ? "Tell your family who you are, in your own words." : `Nothing here yet. What should the family know about ${name}?`}</p>
          <button type="button" onClick={open} className="btn-outline">
            <EditIcon size={16} />
            Write something
          </button>
        </div>
      )}
      {sent && (
        <p role="status" className="note mt-4">
          Sent for approval. It will show here once it’s approved.
        </p>
      )}
    </section>
  );
}
