"use client";

import { useEffect, useRef } from "react";
import { spring } from "@/lib/camera";

const WIDE = 1024;

/**
 * Below the desktop width, turns the element into a sheet that follows the finger, keeps its momentum and springs to
 * half open, fully open or away. On wide screens it leaves the element alone.
 */
export function useSheet(onClose: () => void) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || window.innerWidth >= WIDE) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scroller = el.querySelector<HTMLElement>("[data-scroll]")!;
    const half = () => Math.max(0, el.offsetHeight - window.innerHeight * 0.5);
    let y = el.offsetHeight;
    let v = 0;
    let target = half();
    let frame = 0;
    let last = 0;
    const draw = () => {
      el.style.transform = `translateY(${Math.max(-10, y)}px)`;
      scroller.style.overflowY = target === 0 ? "auto" : "hidden";
      scroller.style.touchAction = target === 0 ? "pan-y" : "none";
    };
    const loop = (now: number) => {
      [y, v] = spring(y, v, target, 13, Math.min(0.05, last ? (now - last) / 1000 : 1 / 60));
      last = now;
      draw();
      if (Math.abs(y - target) > 0.5 || Math.abs(v) > 8) frame = requestAnimationFrame(loop);
      else {
        y = target;
        frame = 0;
        draw();
        if (target >= el.offsetHeight) close.current();
      }
    };
    const go = (to: number) => {
      target = to;
      if (calm) {
        y = to;
        v = 0;
        draw();
        if (to >= el.offsetHeight) close.current();
        return;
      }
      last = 0;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(loop);
    };
    draw();
    el.style.visibility = "visible";
    go(half());

    let grab: { id: number; from: number; y: number; moved: boolean; full: boolean } | null = null;
    let trail: { t: number; y: number }[] = [];
    const down = (e: PointerEvent) => {
      // Forget the last drag first: a tap after it must never be mistaken for its end.
      trail = [];
      const inside = scroller.contains(e.target as Node);
      // Fully open, the content scrolls; the sheet moves by its top.
      if (target === 0 && inside && !(e.target as HTMLElement).closest("[data-grab]")) return;
      cancelAnimationFrame(frame);
      frame = 0;
      grab = { id: e.pointerId, from: e.clientY, y, moved: false, full: target === 0 };
    };
    const move = (e: PointerEvent) => {
      if (grab?.id !== e.pointerId) return;
      const d = e.clientY - grab.from;
      if (!grab.moved && Math.abs(d) < 6) return;
      if (!grab.moved) el.setPointerCapture(e.pointerId);
      grab.moved = true;
      y = Math.max(-10, grab.y + d);
      trail.push({ t: e.timeStamp, y: e.clientY });
      draw();
    };
    const up = (e: PointerEvent) => {
      if (grab?.id !== e.pointerId) return;
      const { moved, full } = grab;
      grab = null;
      if (!moved) return go(target);
      const recent = trail.filter((p) => e.timeStamp - p.t < 90);
      const [a, b] = [recent[0], recent.at(-1)];
      v = a && b && b.t > a.t ? ((b.y - a.y) / (b.t - a.t)) * 1000 : 0;
      // Land where the throw would have carried it.
      const landing = y + v * 0.18;
      // One flick from fully open goes half way; closing takes a second, or a long pull.
      const stops = full && y < half() + 80 ? [0, half()] : [0, half(), el.offsetHeight];
      go(stops.reduce((best, s) => (Math.abs(s - landing) < Math.abs(best - landing) ? s : best)));
    };
    const resize = () => {
      if (window.innerWidth >= WIDE) {
        el.style.transform = "";
        scroller.style.overflowY = "";
      } else if (target !== 0) go(half());
    };
    // The click that ends a drag isn't a tap. Clicks from the keyboard (detail 0) always count.
    const swallow = (e: MouseEvent) => {
      if (trail.length && e.detail) e.preventDefault();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("click", swallow, true);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("click", swallow, true);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return ref;
}
