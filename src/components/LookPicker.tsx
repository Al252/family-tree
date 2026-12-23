"use client";

import { useEffect, useRef, useState } from "react";
import { saveLook } from "@/app/actions/look";
import { COLOURS, PATTERNS, glowVars, glows, ownHue, writeLook, type Colour, type Look, type Pattern } from "@/lib/look";
import { lookStore, useLook } from "@/lib/look-store";
import { cut, paint, paperFrom, sheets } from "@/lib/patterns";

/** A small piece of a pattern, cut the same way as the real one. */
function Swatch({ pattern }: { pattern: Pattern }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const ctx = el.getContext("2d")!;
    const draw = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const scale = 0.3;
      el.width = w * dpr;
      el.height = h * dpr;
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, (w * dpr) / 2, (h * dpr) / 2);
      paint(ctx, cut(sheets(pattern, w / scale, h / scale)), paperFrom(el));
    };
    const watch = new ResizeObserver(draw);
    watch.observe(el);
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    dark.addEventListener("change", draw);
    return () => {
      watch.disconnect();
      dark.removeEventListener("change", draw);
    };
  }, [pattern]);
  return <canvas ref={ref} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
}

const ring = "outline-offset-2 has-checked:outline-[2.5px] has-checked:outline-accent has-focus-visible:outline-[4px] has-focus-visible:outline-accent";

/** Pattern and colour. What is picked shows behind the page at once, and is saved a moment later. */
export function LookPicker() {
  const live = useLook();
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");
  const waiting = useRef<{ timer: number; look: Look } | null>(null);

  const save = async (look: Look) => {
    waiting.current = null;
    const ok = await saveLook(writeLook(look)).then(
      (r) => !r.error,
      () => false,
    );
    if (!waiting.current) setStatus(ok ? "saved" : "failed");
  };
  const pick = (look: Look) => {
    lookStore.set(look);
    window.clearTimeout(waiting.current?.timer);
    waiting.current = { look, timer: window.setTimeout(() => void save(look), 450) };
  };
  useEffect(
    () => () => {
      if (!waiting.current) return;
      window.clearTimeout(waiting.current.timer);
      void saveLook(writeLook(waiting.current.look)).catch(() => {});
    },
    [],
  );

  if (!live) return <div className="h-64" />;
  const { look } = live;
  const own = ownHue(look.colour);
  const dot = (c: Colour) => {
    const { light, darkDot } = glows(c);
    return { "--dot": `linear-gradient(140deg, ${light.join(", ")})`, "--dot-dark": `linear-gradient(140deg, ${darkDot.join(", ")})` } as React.CSSProperties;
  };
  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-2.5 text-sm font-medium">Pattern</legend>
        <div className="grid grid-cols-5 gap-2 sm:gap-3" style={glowVars(look.colour) as React.CSSProperties}>
          {PATTERNS.map((p) => (
            <label key={p.id} className="press flex cursor-pointer flex-col items-center gap-1.5 text-[13px] font-medium">
              <span className={`look-swatch relative block aspect-[4/3] w-full overflow-hidden rounded-2xl ${ring}`}>
                <input type="radio" name="pattern" checked={look.pattern === p.id} onChange={() => pick({ ...look, pattern: p.id })} className="sr-only" />
                <Swatch pattern={p.id} />
              </span>
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2.5 text-sm font-medium">
          Colour: <span className="font-normal text-muted">{COLOURS.find((c) => c.id === look.colour)?.label ?? "Your own"}</span>
        </legend>
        <div className="flex max-w-md justify-between gap-1">
          {COLOURS.map((c) => (
            <label key={c.id} title={c.label} style={dot(c.id)} className={`look-dot press relative block h-10 w-10 cursor-pointer rounded-full ${ring}`}>
              <input type="radio" name="colour" aria-label={c.label} checked={look.colour === c.id} onChange={() => pick({ ...look, colour: c.id })} className="sr-only" />
            </label>
          ))}
          <label title="Your own" className={`press relative block h-10 w-10 cursor-pointer rounded-full bg-[conic-gradient(#f3a3a3,#f0cf8c,#b5dc9a,#93dccb,#9cc4f2,#c9aef0,#f3a3a3)] ${ring}`}>
            <input type="radio" name="colour" aria-label="Your own" checked={own !== null} onChange={() => pick({ ...look, colour: "h200" })} className="sr-only" />
          </label>
        </div>
        {own !== null && (
          <input
            type="range"
            min={0}
            max={359}
            value={own}
            aria-label="Your own colour"
            onChange={(e) => pick({ ...look, colour: `h${Number(e.target.value)}` })}
            className="hue rise mt-4 w-full max-w-md"
          />
        )}
      </fieldset>
      <p role="status" className={`text-sm ${status === "failed" ? "text-danger" : "text-muted"}`}>
        {status === "failed"
          ? "That didn’t save. Check your connection and pick again."
          : status === "saved"
            ? "Saved. Only you see this, on every device you sign in on."
            : "Only you see this. Your relatives pick their own."}
      </p>
    </div>
  );
}
