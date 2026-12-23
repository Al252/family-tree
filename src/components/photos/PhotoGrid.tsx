"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronIcon, CloseIcon } from "@/components/icons";

export interface Photo {
  id: string;
  thumb: string;
  full: string;
  alt: string;
  /** Null for a document, which opens in its own tab. */
  isImage: boolean;
  fileName: string | null;
  caption: string | null;
  /** Shown under the picture. */
  footer?: React.ReactNode;
}

/** Pictures that open to full size from where they are, to swipe through or flick away. */
export function PhotoGrid({ photos, className }: { photos: Photo[]; className: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const thumbs = useRef(new Map<number, HTMLElement>());
  const images = photos.filter((p) => p.isImage);

  /** Swap the thumbnail for the large picture (or back) as one moving object, where the browser can. */
  const morph = (i: number, next: number | null) => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const thumb = thumbs.current.get(i);
    if (!document.startViewTransition || calm || !thumb) return setOpen(next);
    if (next !== null) thumb.style.viewTransitionName = "photo";
    const t = document.startViewTransition(() => {
      flushSync(() => setOpen(next));
      thumb.style.viewTransitionName = next === null ? "photo" : "";
    });
    t.finished.finally(() => (thumb.style.viewTransitionName = ""));
  };

  return (
    <>
      <ul className={className}>
        {photos.map((m) => {
          const i = images.indexOf(m);
          return (
            <li key={m.id} className="min-w-0">
              <a
                href={m.full}
                target="_blank"
                rel="noreferrer"
                ref={(el) => {
                  if (el && i >= 0) thumbs.current.set(i, el);
                }}
                onClick={(e) => {
                  if (i < 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  morph(i, i);
                }}
                className="press group block overflow-hidden rounded-2xl bg-fill"
              >
                {m.isImage ? (
                  <img src={m.thumb} alt={m.alt} className="aspect-square w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105" />
                ) : (
                  <span className="flex aspect-square items-center justify-center p-3 text-center text-sm text-ink-2">{m.fileName ?? "Document"}</span>
                )}
              </a>
              {m.caption && <p className="mt-2 text-[15px] font-medium">{m.caption}</p>}
              {m.footer}
            </li>
          );
        })}
      </ul>
      {open !== null && images[open] && <Lightbox photos={images} at={open} onMove={setOpen} onClose={() => morph(open, null)} />}
    </>
  );
}

function Lightbox({ photos, at, onMove, onClose }: { photos: Photo[]; at: number; onMove: (i: number) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const grab = useRef<{ x: number; y: number; t: number; axis: "x" | "y" | null } | null>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  });
  const m = photos[at];
  const step = (d: number) => at + d >= 0 && at + d < photos.length && onMove(at + d);
  const pose = (x: number, y: number, live: boolean) => {
    const el = img.current;
    if (!el || !dialog.current) return;
    el.style.transition = live ? "none" : "transform 420ms var(--ease-out)";
    el.style.transform = `translate(${x}px, ${y}px) scale(${1 - Math.min(0.25, Math.abs(y) / 900)})`;
    dialog.current.style.setProperty("--shade", String(1 - Math.min(0.7, Math.abs(y) / 420)));
  };
  const arrow = "press absolute top-1/2 -mt-6 flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-white/14 text-white backdrop-blur-xl hover:bg-white/24 max-md:hidden";
  return (
    <dialog
      ref={dialog}
      aria-label={m.alt || "Photo"}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") step(1);
        if (e.key === "ArrowLeft") step(-1);
      }}
      className="h-dvh max-h-none w-screen max-w-none overflow-hidden bg-transparent text-white backdrop:bg-transparent"
    >
      <div aria-hidden="true" className="absolute inset-0 bg-black" style={{ opacity: "calc(var(--shade, 1) * 0.94)" }} />
      <div
        className="absolute inset-0 flex touch-none items-center justify-center p-4 pb-24 select-none md:p-16 md:pb-24"
        onClick={(e) => e.target === e.currentTarget && onClose()}
        onPointerDown={(e) => (grab.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, axis: null })}
        onPointerMove={(e) => {
          const g = grab.current;
          if (!g) return;
          const [dx, dy] = [e.clientX - g.x, e.clientY - g.y];
          if (!g.axis && Math.hypot(dx, dy) > 8) {
            g.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (g.axis === "x") pose((dx > 0 && at === 0) || (dx < 0 && at === photos.length - 1) ? dx * 0.3 : dx, 0, true);
          if (g.axis === "y") pose(dx * 0.4, dy, true);
        }}
        onPointerUp={(e) => {
          const g = grab.current;
          grab.current = null;
          if (!g?.axis) return;
          const [dx, dy] = [e.clientX - g.x, e.clientY - g.y];
          const quick = e.timeStamp - g.t < 260;
          if (g.axis === "y" && Math.abs(dy) > (quick ? 40 : 130)) return onClose();
          pose(0, 0, false);
          if (g.axis === "x" && Math.abs(dx) > (quick ? 30 : 90)) step(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => {
          grab.current = null;
          pose(0, 0, false);
        }}
      >
        <img
          key={m.id}
          ref={img}
          src={m.full}
          alt={m.alt}
          draggable={false}
          className="max-h-full max-w-full rounded-lg object-contain [animation:fade_260ms]"
          style={{ viewTransitionName: "photo", background: `center / contain no-repeat url("${m.thumb}")` }}
        />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 p-6 text-center [&_a]:pointer-events-auto [&_a]:text-white">
        {m.caption && <p className="text-[17px] font-medium">{m.caption}</p>}
        <p className="text-[15px] text-white/75">
          {!m.caption && m.alt} {photos.length > 1 && `${at + 1} of ${photos.length}`}
        </p>
      </div>
      {at > 0 && (
        <button type="button" aria-label="Previous photo" onClick={() => step(-1)} className={`${arrow} left-5`}>
          <ChevronIcon size={24} className="rotate-180" />
        </button>
      )}
      {at < photos.length - 1 && (
        <button type="button" aria-label="Next photo" onClick={() => step(1)} className={`${arrow} right-5`}>
          <ChevronIcon size={24} />
        </button>
      )}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="press absolute top-4 right-4 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/14 backdrop-blur-xl hover:bg-white/24"
      >
        <CloseIcon size={20} />
      </button>
    </dialog>
  );
}
