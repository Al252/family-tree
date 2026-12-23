import type { Pattern } from "./look";

type Point = [number, number];
/** One cut-out shape of a pattern. Coordinates are measured from the middle. */
export type Sheet = {
  points: Point[];
  /** When it appears as the pattern grows: 0 first, 1 at the edge of the screen. */
  reach: number;
  /** Set on sheets that hide what they lie on: how much paler than the background, 0 to 1. */
  tone?: number;
  /** Decoration on another sheet: an outline alone, with no shadow. */
  trim?: boolean;
};

const TURN = Math.PI * 2;
const circle = (cx: number, cy: number, r: number): Point[] =>
  Array.from({ length: 48 }, (_, s) => [cx + r * Math.cos((s / 48) * TURN), cy + r * Math.sin((s / 48) * TURN)]);

/** Growth rings, like those inside a trunk: uneven spacing, and a shape that carries from each ring to the next. */
export function ringRadii(count = 30): number[] {
  const out: number[] = [];
  let r = 70;
  for (let i = 0; i < count; i++) {
    out.push(r);
    r += 52 + 20 * Math.sin(i * 1.7) * Math.cos(i * 0.6) + i * 1.2;
  }
  return out;
}

export function ringPoint(r: number, i: number, angle: number): Point {
  const wobble = 0.05 * Math.sin(2 * angle + 0.6) + 0.032 * Math.sin(3 * angle + 2.1 + i * 0.09) + 0.012 * Math.sin(5 * angle + i * 0.2);
  const at = r * (1 + wobble);
  return [Math.cos(angle) * at * 1.12, Math.sin(angle) * at * 0.94];
}

function rings(w: number, h: number): Sheet[] {
  const edge = Math.min(w, h * 1.3) / 2;
  return ringRadii()
    .map((r, i) => ({ r, points: Array.from({ length: 160 }, (_, s) => ringPoint(r, i, (s / 160) * TURN)), reach: (r - 50) / (edge - 50) }))
    .filter((s) => s.r * 0.85 <= Math.hypot(w, h) / 2)
    .reverse();
}

/** Ridge behind ridge, the nearest at the bottom and first to appear. */
function hills(w: number, h: number): Sheet[] {
  const n = Math.max(7, Math.round(h / 125));
  return Array.from({ length: n }, (_, i) => {
    const near = i / (n - 1);
    const y0 = -h / 2 + h * (0.1 + 0.86 * near);
    const ridge = (x: number) =>
      y0 + (34 + 22 * near) * Math.sin(x / (250 + 90 * near) + i * 2.4) + 20 * Math.sin(x / 118 + i * 1.3) + 9 * Math.sin(x / 61 + i * 3.7);
    const points: Point[] = [];
    for (let x = -w / 2 - 40; x <= w / 2 + 60; x += 20) points.push([x, ridge(x)]);
    points.push([w / 2 + 60, h / 2 + 60], [-w / 2 - 40, h / 2 + 60]);
    return { points, reach: 1 - near, tone: 0.2 + 0.5 * near };
  });
}

/** Overlapping fans, each row lying on the one above. */
function fans(w: number, h: number): Sheet[] {
  const r = 118;
  const out: Sheet[] = [];
  const far = Math.hypot(w, h) / 2;
  const rows = Math.ceil(h / 2 / (r / 2)) + 2;
  const cols = Math.ceil(w / 2 / (2 * r)) + 1;
  for (let row = -rows; row <= rows; row++)
    for (let col = -cols; col <= cols; col++) {
      const x = col * 2 * r + (row % 2 ? r : 0);
      const y = (row * r) / 2;
      const reach = Math.hypot(x, y) / far;
      out.push({ points: circle(x, y, r), reach, tone: 0.42 });
      for (const inner of [0.7, 0.4]) out.push({ points: circle(x, y, r * inner), reach, trim: true });
    }
  return out;
}

/** Padded diamonds, two shades in turn, each with a line of stitching. */
function quilt(w: number, h: number): Sheet[] {
  const a = 104;
  const far = Math.hypot(w, h) / 2;
  const out: Sheet[] = [];
  // Slightly fuller than a true diamond, which rounds its corners off.
  const diamond = (cx: number, cy: number, size: number): Point[] =>
    Array.from({ length: 64 }, (_, s) => {
      const [c, d] = [Math.cos((s / 64) * TURN), Math.sin((s / 64) * TURN)];
      const at = size / (Math.abs(c) ** 1.16 + Math.abs(d) ** 1.16) ** (1 / 1.16);
      return [cx + at * c, cy + at * d];
    });
  const rows = Math.ceil(h / 2 / a) + 1;
  const cols = Math.ceil(w / 2 / (2 * a)) + 1;
  for (let row = -rows; row <= rows; row++)
    for (let col = -cols; col <= cols; col++) {
      const x = col * 2 * a + (row % 2 ? a : 0);
      const y = row * a;
      const reach = Math.hypot(x, y) / far;
      out.push({ points: diamond(x, y, a * 0.97), reach, tone: row % 2 ? 0.16 : 0.62 }, { points: diamond(x, y, a * 0.74), reach, trim: true });
    }
  return out;
}

export function sheets(pattern: Pattern, w: number, h: number): Sheet[] {
  const all = { rings, hills, fans, quilt, plain: () => [] }[pattern](w, h);
  // Tiles laid past the edge are never seen.
  return all.filter(({ points }) => {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return Math.max(...xs) > -w / 2 && Math.min(...xs) < w / 2 && Math.max(...ys) > -h / 2 && Math.min(...ys) < h / 2;
  });
}

export type Paper = { fill: string; tone: string; shade: string; rim: string };

export function paperFrom(el: Element): Paper {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return { fill: v("--ring"), tone: v("--sheet"), shade: v("--ring-shade"), rim: v("--ring-rim") };
}

export type Cut = { path: Path2D; sheet: Sheet };
export function cut(all: Sheet[]): Cut[] {
  return all.map((sheet) => {
    const path = new Path2D();
    for (const p of sheet.points) path.lineTo(...p);
    path.closePath();
    return { path, sheet };
  });
}

/** Lays the sheets down in order, each with a soft shadow, a lit edge and, where it has a tone, nothing showing through. */
export function paint(ctx: CanvasRenderingContext2D, cuts: Cut[], paper: Paper, grown = 1) {
  ctx.save();
  for (const { path, sheet } of cuts) {
    const there = grown >= 1 ? 1 : Math.min(1, Math.max(0, (grown * 1.08 - sheet.reach) / 0.08));
    if (there === 0) continue;
    ctx.strokeStyle = paper.rim;
    ctx.lineWidth = 1.25;
    if (sheet.trim) {
      ctx.globalAlpha = there * 0.55;
      ctx.stroke(path);
      continue;
    }
    ctx.globalAlpha = there;
    ctx.save();
    ctx.translate(0, sheet.tone === undefined ? 7 : -3);
    ctx.strokeStyle = paper.shade;
    for (const wide of sheet.tone === undefined ? [5, 13, 24] : [6, 15]) {
      ctx.lineWidth = wide;
      ctx.stroke(path);
    }
    ctx.restore();
    if (sheet.tone === undefined) {
      ctx.fillStyle = paper.fill;
      ctx.fill(path);
    } else {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fill(path);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = there * sheet.tone;
      ctx.fillStyle = paper.tone;
      ctx.fill(path);
      ctx.globalAlpha = there;
    }
    ctx.stroke(path);
  }
  ctx.restore();
}
