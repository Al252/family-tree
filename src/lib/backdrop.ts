import type { View } from "./camera";
import type { Pattern } from "./look";
import { cut, paint, paperFrom, sheets, type Cut, type Paper } from "./patterns";

/** How far the pattern travels for each pixel the tree does. Less than 1 puts them further away. */
const DEPTH = 0.3;
/** The furthest they ever travel, so that one drawing always covers the screen. */
const REACH = 170;
const SMALLEST = 0.9;

/** Moves in step at first, then less and less, and never further than `most`. */
export const ease = (d: number, most: number) => most * Math.tanh(d / most);

/**
 * The pattern behind the tree, layered like cut paper. It is drawn once and then only moved, so following the camera
 * costs next to nothing; moving through time draws it again as it grows. A soft light trails the pointer.
 */
export class Backdrop {
  private ctx: CanvasRenderingContext2D;
  private pattern: Pattern = "plain";
  private cuts: Cut[] = [];
  private paper: Paper | null = null;
  private width = 0;
  private height = 0;
  private middle = [0, 0];
  private light = { x: 0, y: 0, tx: 0, ty: 0 };
  private grown = { now: 1, to: 1 };
  private frame = 0;
  private resting = 0;
  still = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private lamp: HTMLElement,
  ) {
    this.ctx = canvas.getContext("2d")!;
  }

  /** A newly picked pattern grows out from the middle. */
  use(pattern: Pattern) {
    if (pattern === this.pattern) return;
    this.pattern = pattern;
    this.cuts = cut(sheets(pattern, this.width, this.height));
    if (!this.still) this.grown.now = 0;
    this.draw();
    this.wake();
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
    this.cuts = cut(sheets(this.pattern, this.width, this.height));
    this.recolour();
  }

  recolour() {
    this.paper = paperFrom(this.canvas);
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
    if (!w || !this.paper) return;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    paint(ctx, this.cuts, this.paper, this.grown.now);
    ctx.restore();
  }
}
