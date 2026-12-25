"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { heartMessage, pinPost, removeMessage, saveMessage, type BoardResult } from "@/app/actions/board";
import { Avatar } from "@/components/Avatar";
import { HeartIcon, MoreIcon, PinIcon } from "@/components/icons";
import { linkPieces, MAX_MESSAGE } from "@/lib/board";
import type { BoardMessage, BoardPost } from "@/server/board";
import { ReplyBox } from "./Composer";
import { When } from "./When";

/** On the board itself, a long conversation shows its latest replies and a way to the rest. */
const REPLIES_SHOWN = 3;
const nameOf = (m: BoardMessage) => m.author?.name ?? "Former member";

export function PostCard({ post, treeId, canModerate, fresh, arrived, single }: { post: BoardPost; treeId: string; canModerate: boolean; fresh: boolean; arrived: boolean; single: boolean }) {
  const [first] = useState(() => new Set(post.replies.map((r) => r.id)));
  // Hiding a single reply behind a link would take as much room as showing it.
  const hidden = single || post.replies.length <= REPLIES_SHOWN + 1 ? 0 : post.replies.length - REPLIES_SHOWN;
  return (
    <article aria-label={`Message from ${nameOf(post)}`} className={`card flex flex-col gap-4 p-5 md:p-6 ${arrived ? "rise" : ""}`}>
      <Message
        m={post}
        size={44}
        badge={
          (post.pinned || fresh) && (
            <>
              {fresh && <span className="chip bg-accent-soft text-accent-strong">{post.mine ? "New reply" : "New"}</span>}
              {post.pinned && (
                <span className="chip">
                  <PinIcon size={14} /> Pinned
                </span>
              )}
            </>
          )
        }
        pin={canModerate ? { pinned: post.pinned } : undefined}
        replyCount={post.replies.length}
      />
      <div className="flex flex-col gap-3 sm:pl-[58px]">
        {hidden > 0 && (
          <Link href={`/board/${post.id}`} className="link self-start py-1 text-[15px] font-medium">
            Show {hidden} earlier replies
          </Link>
        )}
        {post.replies.length > 0 && (
          <ul className="flex flex-col gap-4">
            {post.replies.slice(hidden).map((r) => (
              <li key={r.id} className={first.has(r.id) ? "" : "rise"}>
                <Message m={r} size={32} />
              </li>
            ))}
          </ul>
        )}
        <ReplyBox treeId={treeId} postId={post.id} to={nameOf(post)} />
      </div>
    </article>
  );
}

function Message({ m, size, badge, pin, replyCount = 0 }: { m: BoardMessage; size: number; badge?: React.ReactNode; pin?: { pinned: boolean }; replyCount?: number }) {
  const [mode, setMode] = useState<"read" | "edit" | "delete">("read");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (action: () => Promise<BoardResult>) =>
    start(async () => {
      setError(null);
      try {
        const r = await action();
        if (r.error) setError(r.error);
        else setMode("read");
      } catch {
        setError("That didn’t work. Check your connection and try again.");
      }
    });
  const name = nameOf(m);
  const face = <Avatar name={name} photoUrl={m.author?.photoUrl} size={size} />;
  const choices = [
    ...(pin ? [{ label: pin.pinned ? "Unpin" : "Pin to the top", run: () => run(() => pinPost(m.id, !pin.pinned)) }] : []),
    ...(m.mine ? [{ label: "Edit", run: () => setMode("edit") }] : []),
    ...(m.canDelete ? [{ label: "Delete", danger: true, run: () => setMode("delete") }] : []),
  ];

  return (
    <div className="flex gap-3.5">
      {m.author?.personId ? (
        <Link href={`/people/${m.author.personId}`} tabIndex={-1} aria-hidden="true" className="press self-start rounded-full">
          {face}
        </Link>
      ) : (
        face
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {m.author?.personId ? (
                <Link href={`/people/${m.author.personId}`} className="font-semibold break-words hover:underline">
                  {name}
                </Link>
              ) : (
                <span className="font-semibold break-words">{name}</span>
              )}
              {badge}
            </p>
            <p className="text-sm text-muted">
              <When at={m.createdAt} />
              {m.edited && " · Edited"}
            </p>
          </div>
          {choices.length > 0 && mode === "read" && <Menu label={`Options for ${m.mine ? "your" : `${name}’s`} message`} choices={choices} busy={pending} />}
        </div>

        {mode === "edit" ? (
          <EditForm body={m.body} pending={pending} onSave={(body) => run(() => saveMessage(m.id, body))} onCancel={() => setMode("read")} />
        ) : (
          <p className={`mt-1.5 leading-relaxed break-words whitespace-pre-wrap text-ink ${size > 40 ? "text-[17px]" : "text-base"}`}>
            {linkPieces(m.body).map((p, i) =>
              p.href ? (
                <a key={i} href={p.href} target="_blank" rel="noreferrer nofollow" className="link break-all">
                  {p.text}
                </a>
              ) : (
                p.text
              ),
            )}
          </p>
        )}

        {mode === "delete" && (
          <div role="group" aria-label="Delete this message?" className="mt-3 flex flex-wrap items-center gap-2 text-[15px]">
            <span className="mr-1 text-ink-2">
              Delete this for everyone?{replyCount > 0 && ` Its ${replyCount === 1 ? "reply goes" : `${replyCount} replies go`} too.`}
            </span>
            <button type="button" autoFocus className="btn-secondary" disabled={pending} onClick={() => setMode("read")}>
              Keep it
            </button>
            <button type="button" className="btn-danger" disabled={pending} onClick={() => run(() => removeMessage(m.id))}>
              {pending ? "Deleting…" : "Delete"}
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {error}
          </p>
        )}
        {mode !== "edit" && <Heart m={m} onError={setError} />}
      </div>
    </div>
  );
}

function EditForm({ body, pending, onSave, onCancel }: { body: string; pending: boolean; onSave: (body: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(body);
  return (
    <form action={() => onSave(text)} className="mt-2 flex flex-col gap-3">
      <textarea
        autoFocus
        aria-label="Your message"
        value={text}
        maxLength={MAX_MESSAGE}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        className="field field-sizing-content max-h-[50vh] min-h-20 resize-none"
      />
      <div className="flex gap-2">
        <button type="submit" className="btn-primary" disabled={pending || !text.trim()}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn-secondary" disabled={pending} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Fills with a spring the moment it's pressed; saving follows behind. */
function Heart({ m, onError }: { m: BoardMessage; onError: (e: string | null) => void }) {
  const [on, setOn] = useOptimistic(m.hearted);
  const [popped, setPopped] = useState(false);
  const [, start] = useTransition();
  const count = m.hearts.length + (on ? 1 : 0);
  const names = [...(on ? ["You"] : []), ...m.hearts];
  const who = names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} others` : names.join(names.length === 2 ? " and " : ", ");
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`Heart${count ? `, ${who}` : ""}`}
      title={who || undefined}
      onClick={() => {
        setPopped(!on);
        start(async () => {
          setOn(!on);
          onError(null);
          try {
            const r = await heartMessage(m.id, !on);
            if (r.error) onError(r.error);
          } catch {
            onError("That didn’t save. Check your connection and try again.");
          }
        });
      }}
      className={`press -mb-2 -ml-2.5 flex h-11 max-w-full cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[15px] hover:bg-ink/6 ${on ? "text-heart" : "text-muted"}`}
    >
      <span className={`relative flex shrink-0 ${popped && on ? "heart-pop" : ""}`}>
        <HeartIcon size={21} fill={on ? "currentColor" : "none"} />
      </span>
      {count > 0 && <span className="truncate text-ink-2">{who}</span>}
    </button>
  );
}

function Menu({ label, choices, busy }: { label: string; choices: { label: string; danger?: boolean; run: () => void }[]; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "Tab") setOpen(false);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = [...box.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
      const i = items.indexOf(document.activeElement as HTMLElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    }
  };
  return (
    <div ref={box} className="relative -mt-2 -mr-2 shrink-0" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(!open)}
        className="press flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-ink/6 disabled:opacity-50"
      >
        <MoreIcon size={20} />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="glass absolute top-11 right-0 z-10 flex w-44 origin-top-right flex-col rounded-2xl p-1.5 [animation:rise_260ms_var(--ease-out)]">
          {choices.map((c) => (
            <button
              key={c.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                c.run();
              }}
              className={`flex h-11 cursor-pointer items-center rounded-xl px-3 text-left text-[15px] font-medium hover:bg-ink/8 ${c.danger ? "text-danger" : ""}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
