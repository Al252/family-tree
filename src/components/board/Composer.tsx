"use client";

import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";
import { postMessage, postReply, type BoardResult } from "@/app/actions/board";
import { Avatar } from "@/components/Avatar";
import { ChevronIcon, CrownIcon, PeopleIcon, SendIcon, TreeIcon } from "@/components/icons";
import { MAX_MESSAGE, namesInShort } from "@/lib/board";
import type { TargetOption } from "@/server/board";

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

/** Start a new conversation, and choose who it's for. */
export function Composer({ treeId, meName, targets, linked }: { treeId: string; meName: string; targets: TargetOption[]; linked: boolean }) {
  const [picked, setPicked] = useState("family");
  const [announce, setAnnounce] = useState(false);
  const gone = !targets.some((t) => t.id === picked);
  const target = targets.find((t) => t.id === picked) ?? targets[0];
  const announcement = announce && target.canAnnounce;
  const { box, error, pending, ready, submit } = useSend(async (body) => {
    const r = await postMessage(treeId, target.id, announcement, body);
    // Back to the usual choice, so the next message isn't sent to a group by accident.
    if (!r.error) {
      setPicked("family");
      setAnnounce(false);
    }
    return r;
  });
  const area = useRef<HTMLTextAreaElement>(null);
  const hint = useId();
  return (
    <form action={submit} className="card flex flex-col gap-3 p-5 transition-shadow duration-300 focus-within:shadow-(--lift)">
      <div className="flex cursor-text gap-3.5" onClick={() => area.current?.focus()}>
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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className="relative flex max-w-full min-w-0 items-center">
          <span className="sr-only">Who is this for?</span>
          <AudienceIcon audience={target.id} size={18} className="pointer-events-none absolute left-3.5 text-ink-2" />
          <select
            value={target.id}
            disabled={pending}
            aria-describedby={hint}
            onChange={(e) => setPicked(e.target.value)}
            className="press field-sizing-content h-11 max-w-full min-w-0 cursor-pointer appearance-none truncate rounded-full bg-fill pr-10 pl-10 text-[15px] font-medium text-ink hover:bg-line"
          >
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <ChevronIcon size={16} className="pointer-events-none absolute right-3.5 rotate-90 text-muted" />
        </label>
        {target.canAnnounce && (
          <label className="flex h-11 cursor-pointer items-center gap-2.5 text-[15px]">
            <input type="checkbox" checked={announce} disabled={pending} onChange={(e) => setAnnounce(e.target.checked)} />
            Announcement
          </label>
        )}
        <button type="submit" className="btn-primary ml-auto" disabled={!ready || pending}>
          {pending ? "Posting…" : "Post"}
        </button>
      </div>
      <p id={hint} aria-live="polite" className="text-sm text-muted">
        {gone && "You can’t write to the group you picked any more. "}
        {target.readers.length ? `${namesInShort(target.readers)} will see this.` : "Nobody else is in this group yet."}
        {!linked && (
          <>
            {" "}
            To write to your branch,{" "}
            <Link href="/me" className="link">
              show who you are on the tree
            </Link>
            .
          </>
        )}
      </p>
      <Problem text={error} />
    </form>
  );
}

export function AudienceIcon({ audience, ...rest }: { audience: string; size: number; className?: string }) {
  const Icon = audience === "family" ? PeopleIcon : audience === "heads" ? CrownIcon : TreeIcon;
  return <Icon {...rest} />;
}

/** One line that grows as you type. */
export function ReplyBox({ treeId, postId, to }: { treeId: string; postId: string; to: string }) {
  const { box, error, pending, ready, submit } = useSend((body) => postReply(treeId, postId, body));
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
