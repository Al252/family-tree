"use client";

import { useRef, useState, useTransition } from "react";
import { postMessage, type BoardResult } from "@/app/actions/board";
import { Avatar } from "@/components/Avatar";
import { SendIcon } from "@/components/icons";
import { MAX_MESSAGE } from "@/lib/board";

/** Send what is typed. The words stay in the box until the server has them, so nothing is lost if it fails. */
function useSend(send: (body: string) => Promise<BoardResult>) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = () => {
    const body = text;
    if (!body.trim() || pending) return;
    setError(null);
    start(async () => {
      try {
        const r = await send(body);
        if (r.error) setError(r.error);
        else setText("");
      } catch {
        setError("That didn’t send. Check your connection and try again.");
      }
    });
  };
  const box = {
    value: text,
    maxLength: MAX_MESSAGE,
    readOnly: pending,
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        submit();
      }
    },
  };
  return { box, error, pending, ready: !!text.trim(), submit };
}

const Problem = ({ text }: { text: string | null }) =>
  text && (
    <p role="alert" className="text-sm text-danger">
      {text}
    </p>
  );

/** Start a new conversation. */
export function Composer({ treeId, meName }: { treeId: string; meName: string }) {
  const { box, error, pending, ready, submit } = useSend((body) => postMessage(treeId, null, body));
  const area = useRef<HTMLTextAreaElement>(null);
  return (
    <form
      action={submit}
      onClick={() => area.current?.focus()}
      className="card flex cursor-text flex-col gap-3 p-5 transition-shadow duration-300 focus-within:shadow-(--lift)"
    >
      <div className="flex gap-3.5">
        <Avatar name={meName} size={44} />
        <textarea
          ref={area}
          {...box}
          rows={2}
          aria-label="Write to the family"
          placeholder="Share some news, or ask the family something"
          className="field-sizing-content max-h-[50vh] min-h-14 w-full min-w-0 resize-none bg-transparent pt-2 text-[17px] leading-relaxed outline-none placeholder:text-muted"
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Only your family can see this.</p>
        <button type="submit" className="btn-primary" disabled={!ready || pending}>
          {pending ? "Posting…" : "Post"}
        </button>
      </div>
      <Problem text={error} />
    </form>
  );
}

/** One line that grows as you type. */
export function ReplyBox({ treeId, postId, to }: { treeId: string; postId: string; to: string }) {
  const { box, error, pending, ready, submit } = useSend((body) => postMessage(treeId, postId, body));
  return (
    <form action={submit} className="flex flex-col gap-2">
      <div className="relative">
        <textarea
          {...box}
          rows={1}
          aria-label={`Reply to ${to}`}
          placeholder="Write a reply"
          className="field-sizing-content block max-h-[40vh] min-h-12 w-full resize-none rounded-3xl bg-fill py-3 pr-13 pl-4.5 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
        />
        <button
          type="submit"
          aria-label="Send reply"
          disabled={!ready || pending}
          className={`press absolute right-0.5 bottom-0.5 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full disabled:cursor-default ${ready ? "" : "scale-60 opacity-0"}`}
        >
          <span className={`flex h-9 w-9 items-center justify-center rounded-full bg-accent text-on-accent ${pending ? "opacity-50" : ""}`}>
            <SendIcon size={19} strokeWidth={2.4} />
          </span>
        </button>
      </div>
      <Problem text={error} />
    </form>
  );
}
