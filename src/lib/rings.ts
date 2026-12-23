import type { View } from "./camera";

/** How far the rings travel for each pixel the tree does. Less than 1 puts them further away. */
const DEPTH = 0.3;
/** The furthest they ever travel, so that one drawing always covers the screen. */
const REACH = 170;
const SMALLEST = 0.9;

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

export function ringPoint(r: number, i: number, angle: number): [number, number] {
  const wobble = 0.05 * Math.sin(2 * angle + 0.6) + 0.032 * Math.sin(3 * angle + 2.1 + i * 0.09) + 0.012 * Math.sin(5 * angle + i * 0.2);
  const at = r * (1 + wobble);
  return [Math.cos(angle) * at * 1.12, Math.sin(angle) * at * 0.94];
}

/** Moves in step at first, then less and less, and never further than `most`. */
export const ease = (d: number, most: number) => most * Math.tanh(d / most);

/**
 * The rings behind the tree, layered like cut paper. They are drawn once and then only moved, so following the camera
 * costs next to nothing; moving through time draws them again as they grow. A soft light trails the pointer.
 */
export class Rings {
  private ctx: CanvasRenderingContext2D;
  private radii = ringRadii();
  private paths: Path2D[];
  private width = 0;
  private height = 0;
  private middle = [0, 0];
  private light = { x: 0, y: 0, tx: 0, ty: 0 };
  private grown = { now: 1, to: 1 };
  private fill = "";
  private rim = "";
  private shade = "";
  private frame = 0;
  private resting = 0;
  still = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private lamp: HTMLElement,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.paths = this.radii.map((r, i) => {
      const p = new Path2D();
      for (let s = 0; s < 160; s++) p.lineTo(...ringPoint(r, i, (s / 160) * Math.PI * 2));
      p.closePath();
      return p;
    });
  }

  resize(width: number, height: number) {
    // Shapes this soft gain nothing from more pixels, and phones have little memory to spare.
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.width = Math.ceil(width / SMALLEST + REACH * 2);
    this.height = Math.ceil(height / SMALLEST + REACH * 2);
    Object.assign(this.canvas.style, {
      width: `${this.width}px`,
      height: `${this.height}px`,
      left: `${(width - this.width) / 2}px`,
      top: `${(height - this.height) / 2}px`,
    });
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.light = { x: width / 2, y: height * 0.4, tx: width / 2, ty: height * 0.4 };
    this.aim();
    this.recolour();
  }

  recolour() {
    const css = getComputedStyle(this.canvas);
    this.fill = css.getPropertyValue("--ring").trim();
    this.rim = css.getPropertyValue("--ring-rim").trim();
    this.shade = css.getPropertyValue("--ring-shade").trim();
    this.draw();
  }

  setWorld(width: number, height: number) {
    this.middle = [width / 2, height / 2];
  }

  follow({ x, y, k }: View, width: number, height: number) {
    if (this.still) return;
    this.hush();
    const dx = ease((x + this.middle[0] * k - width / 2) * DEPTH, REACH * 0.95);
    const dy = ease((y + this.middle[1] * k - height / 2) * DEPTH, REACH * 0.95);
    const scale = Math.min(1.2, Math.max(SMALLEST, k ** 0.22));
    this.canvas.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
  }

  shine(x: number, y: number) {
    if (this.still) return;
    this.light.tx = x;
    this.light.ty = y;
    this.wake();
  }

  /** 0 for the first year of the family, 1 for today. */
  grow(to: number) {
    this.grown.to = to;
    this.wake();
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    window.clearTimeout(this.resting);
    this.resting = 0;
    delete document.body.dataset.gliding;
  }

  /** The wandering light behind waits while the tree moves: nobody sees it then, and slower devices need the time. */
  private hush() {
    if (!this.resting) document.body.dataset.gliding = "";
    window.clearTimeout(this.resting);
    this.resting = window.setTimeout(() => {
      this.resting = 0;
      delete document.body.dataset.gliding;
    }, 400);
  }

  private wake() {
    this.frame ||= requestAnimationFrame(this.step);
  }

  private aim() {
    this.lamp.style.transform = `translate3d(${this.light.x}px, ${this.light.y}px, 0)`;
  }

  private step = () => {
    const { light: l, grown: g } = this;
    if (g.now !== g.to) {
      this.hush();
      g.now = this.still || Math.abs(g.to - g.now) < 0.002 ? g.to : g.now + (g.to - g.now) * 0.14;
      this.draw();
    }
    l.x += (l.tx - l.x) * 0.1;
    l.y += (l.ty - l.y) * 0.1;
    this.aim();
    const more = g.now !== g.to || Math.abs(l.tx - l.x) + Math.abs(l.ty - l.y) > 0.5;
    this.frame = more ? requestAnimationFrame(this.step) : 0;
  };

  private draw() {
    const { ctx, width: w, height: h } = this;
    if (!w) return;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h * 0.48);
    ctx.fillStyle = this.fill;
    ctx.strokeStyle = this.rim;
    ctx.lineWidth = 1.25;
    const growing = this.grown.now < 1;
    // Measured to the nearest edge, so that the newest ring stays in sight.
    const edge = 90 + this.grown.now * (Math.min(w, h * 1.3) / 2 - 90);
    for (let i = this.paths.length - 1; i >= 0; i--) {
      const r = this.radii[i];
      const there = growing ? Math.min(1, Math.max(0, (edge - r) / 40)) : 1;
      if (there === 0 || r * 0.85 > Math.hypot(w, h) / 2) continue;
      ctx.globalAlpha = there;
      ctx.save();
      ctx.translate(0, 7);
      ctx.strokeStyle = this.shade;
      for (const wide of [5, 13, 24]) {
        ctx.lineWidth = wide;
        ctx.stroke(this.paths[i]);
      }
      ctx.restore();
      ctx.fill(this.paths[i]);
      ctx.stroke(this.paths[i]);
    }
    ctx.restore();
  }
}
