"use client";

import { memo, useSyncExternalStore } from "react";

export const SKIES = ["morning", "day", "sunset", "night"] as const;
export type SkyTime = (typeof SKIES)[number];

const LOOK: Record<SkyTime, { sky: [string, string, string]; hills: [string, string, string]; cloud: string; light: string }> = {
  morning: { sky: ["#ff9dbb", "#ffcfa6", "#fff1c9"], hills: ["#b9d99a", "#8cc47c", "#5fa865"], cloud: "#fff6ee", light: "#fff3b8" },
  day: { sky: ["#45b2f3", "#93d8ff", "#dff6ff"], hills: ["#a9e09a", "#76c873", "#46a85a"], cloud: "#ffffff", light: "#ffd94a" },
  sunset: { sky: ["#5a4aa3", "#f0738d", "#ffc07a"], hills: ["#a06a94", "#7a4f80", "#533a66"], cloud: "#ffc9c0", light: "#ffe08a" },
  night: { sky: ["#0c1a3d", "#213566", "#456397"], hills: ["#2c4f6b", "#1f3d55", "#152c40"], cloud: "#5c77a8", light: "#fdf6d8" },
};

const never = () => () => {};
function clockSky(): SkyTime {
  const h = new Date().getHours();
  return h < 5 || h >= 20 ? "night" : h < 9 ? "morning" : h < 17 ? "day" : "sunset";
}
/** The sky follows the visitor's own clock; the server paints daytime. */
export const useClockSky = () => useSyncExternalStore(never, clockSky, (): SkyTime => "day");

const STARS = Array.from({ length: 46 }, (_, i) => ({
  x: (i * 61.8 + 7) % 100,
  y: (i * 37.3 + 3) % 62,
  r: 1 + (i % 3) * 0.7,
  d: (i % 9) * 0.5,
}));
const FLIES = Array.from({ length: 14 }, (_, i) => ({ x: (i * 41.7 + 9) % 96, y: 58 + ((i * 23.1) % 34), d: (i % 7) * 0.9 }));
const CLOUDS = [
  { top: "12%", w: 250, s: 120, d: -20 },
  { top: "30%", w: 160, s: 90, d: -64 },
  { top: "46%", w: 210, s: 150, d: -110 },
  { top: "22%", w: 120, s: 104, d: -84 },
];

/**
 * The scene behind the tree: sky, sun or moon, clouds and hills. It reads --px and --py (how far the tree has
 * been dragged) from its parent, and moves a fraction of that, so the hills feel further away than the birds.
 */
export const Sky = memo(function Sky({ time }: { time: SkyTime }) {
  const c = LOOK[time];
  const night = time === "night";
  const low = time === "morning" || time === "sunset";
  return (
    <div
      aria-hidden="true"
      className="sky pointer-events-none absolute inset-0 overflow-hidden"
      style={{ "--sky-1": c.sky[0], "--sky-2": c.sky[1], "--sky-3": c.sky[2] } as React.CSSProperties}
    >
      {night &&
        STARS.map((s, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-white [animation:twinkle_3.4s_infinite]"
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.r * 2, height: s.r * 2, animationDelay: `${-s.d}s` }}
          />
        ))}
      <svg
        viewBox="0 0 200 200"
        className="absolute h-40 w-40 md:h-56 md:w-56"
        style={{ right: "8%", top: low ? "48%" : "5%", transform: "translate(clamp(-120px, calc(var(--px,0px) * 0.03), 60px), clamp(-60px, calc(var(--py,0px) * 0.03), 60px))" }}
      >
        <circle cx="100" cy="100" r="96" fill={c.light} opacity=".16" />
        <circle cx="100" cy="100" r="74" fill={c.light} opacity=".26" />
        <circle cx="100" cy="100" r="52" fill={c.light} />
        {night && (
          <g fill="#e4dbb2">
            <circle cx="82" cy="86" r="10" />
            <circle cx="117" cy="112" r="14" />
            <circle cx="112" cy="74" r="6" />
          </g>
        )}
      </svg>
      <div className="absolute inset-0" style={{ transform: "translate(clamp(-30%, calc(var(--px,0px) * 0.07), 30%), clamp(-10%, calc(var(--py,0px) * 0.05), 30%))" }}>
        {CLOUDS.map((k, i) => (
          <svg
            key={i}
            viewBox="0 0 200 80"
            className="absolute left-0"
            style={{ top: k.top, width: k.w, opacity: night ? 0.35 : 0.88, animation: `drift ${k.s}s linear ${k.d}s infinite` }}
          >
            <path
              d="M34 72C12 72 6 48 26 42C24 22 50 14 62 27C74 4 116 6 120 32C140 20 162 34 156 50C186 48 188 72 166 72Z"
              fill={c.cloud}
            />
          </svg>
        ))}
      </div>
      {[
        { d: "M0 190C180 60 330 70 520 150S900 40 1100 110S1360 170 1440 120V320H0Z", f: 0.05, h: "44%" },
        { d: "M0 150C160 210 340 90 560 130S960 220 1140 130S1360 90 1440 130V320H0Z", f: 0.1, h: "32%" },
        { d: "M0 140C240 60 420 180 700 150S1160 70 1440 150V320H0Z", f: 0.16, h: "20%" },
      ].map((hill, i) => (
        <svg
          key={i}
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
          className="absolute -left-[20%] w-[140%]"
          style={{
            height: hill.h,
            bottom: "-6%",
            transform: `translate(clamp(-14%, calc(var(--px,0px) * ${hill.f}), 14%), clamp(-6%, calc(var(--py,0px) * ${hill.f / 2}), 14%))`,
          }}
        >
          <path d={hill.d} fill={c.hills[i]} />
        </svg>
      ))}
      {night &&
        FLIES.map((s, i) => (
          <span
            key={i}
            className="absolute h-1.5 w-1.5 rounded-full bg-[#ffe97a] [animation:firefly_6s_ease-in-out_infinite]"
            style={{ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${-s.d}s` }}
          />
        ))}
    </div>
  );
});
