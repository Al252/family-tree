"use client";

import { useEffect, useRef } from "react";
import { Avatar } from "@/components/Avatar";
import { corners, roundPath } from "@/lib/tree-layout";

// Made-up people: x and y of their portrait, and how near they float.
const PEOPLE: [string, number, number, number][] = [
  ["Ada Moreau", 210, 90, 1.2],
  ["Jules Moreau", 350, 90, 0.8],
  ["Clara Moreau", 130, 270, 0.7],
  ["Ines Lindqvist", 280, 270, 1.3],
  ["Per Lindqvist", 420, 270, 1],
  ["Theo Moreau", 560, 270, 0.6],
  ["Mila Lindqvist", 280, 450, 1.1],
  ["Otto Lindqvist", 420, 450, 1.5],
];
const COUPLES = [
  [210, 350, 90],
  [280, 420, 270],
];
const CHILDREN: [number, number, number, number][] = [
  [280, 90, 130, 270],
  [280, 90, 280, 270],
  [280, 90, 560, 270],
  [350, 270, 280, 450],
  [350, 270, 420, 450],
];

/** A small family that draws itself in, and leans gently towards the pointer. Decoration only. */
export function AuthScene() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let [tx, ty, x, y] = [0, 0, 0, 0];
    const loop = () => {
      x += (tx - x) * 0.07;
      y += (ty - y) * 0.07;
      el.style.setProperty("--mx", x.toFixed(4));
      el.style.setProperty("--my", y.toFixed(4));
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.002 ? requestAnimationFrame(loop) : 0;
    };
    const aim = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tx = (e.clientX / window.innerWidth) * 2 - 1;
      ty = (e.clientY / window.innerHeight) * 2 - 1;
      frame ||= requestAnimationFrame(loop);
    };
    window.addEventListener("pointermove", aim);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", aim);
    };
  }, []);
  const wait = (y: number) => ({ "--wait": `${200 + (y - 90) * 4}ms` }) as React.CSSProperties;
  return (
    <div ref={ref} aria-hidden="true" className="world absolute top-[13vh] left-1/2 h-[540px] w-[690px] -translate-x-1/2 max-xl:scale-85" data-intro="">
      <svg width="690" height="540" className="absolute inset-0 overflow-visible [transform:translate(calc(var(--mx,0)*7px),calc(var(--my,0)*7px))]">
        {CHILDREN.map(([x, y, cx, cy]) => (
          <path key={`${x}${cx}${cy}`} d={roundPath(corners({ family: "", from: [x, y], to: [cx, cy] }, 26))} pathLength={1} className="line" style={wait(y + 60)} />
        ))}
        {COUPLES.map(([a, b, y]) => (
          <path key={y} d={`M${a} ${y}L${b} ${y}`} pathLength={1} className="line" style={wait(y)} />
        ))}
      </svg>
      {PEOPLE.map(([name, x, y, near]) => (
        <span
          key={name}
          className="node absolute"
          style={{ left: x - 42, top: y - 42, translate: `calc(var(--mx, 0) * ${near * 13}px) calc(var(--my, 0) * ${near * 13}px)`, transition: "none", ...wait(y) }}
        >
          <span className="pose block">
            <span className="face block rounded-full">
              <Avatar name={name} size={84} />
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}
