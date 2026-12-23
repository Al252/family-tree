"use client";

import { useLayoutEffect, useRef } from "react";

/** Keeps a `.thumb` element behind whichever child of the box is marked `data-active`, sliding when that changes. */
export function useThumb(active: string) {
  const box = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = box.current?.querySelector<HTMLElement>("[data-active]");
      const t = thumb.current;
      if (!t) return;
      t.style.opacity = el ? "1" : "0";
      if (!el) return;
      t.style.width = `${el.offsetWidth}px`;
      t.style.height = `${el.offsetHeight}px`;
      t.style.transform = `translate(${el.offsetLeft}px, ${el.offsetTop}px)`;
      // The first placing is not a move.
      if (!t.dataset.ready) requestAnimationFrame(() => (t.dataset.ready = "1"));
    };
    place();
    const watch = new ResizeObserver(place);
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, [active]);
  return { box, thumb };
}
