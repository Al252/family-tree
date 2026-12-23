/**
 * The tree's camera: a pan and zoom that behaves like a physical thing. It follows the finger exactly, keeps its
 * momentum when let go, gives a little past the edge and springs back, and can be caught mid-flight at any moment.
 * No React and no DOM, so a drag never re-renders anything; `draw` gets each frame's transform.
 */

export interface View {
  x: number;
  y: number;
  k: number;
}

/** One step of a critically damped spring: quick, and never overshoots on its own. */
export function spring(at: number, speed: number, target: number, stiffness: number, dt: number): [number, number] {
  const d = at - target;
  const push = (speed + stiffness * d) * dt;
  const decay = Math.exp(-stiffness * dt);
  return [target + (d + push) * decay, (speed - stiffness * push) * decay];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const FRICTION = 3.4;
const GIVE = 0.35;

interface Flight {
  /** The screen point the flight is measured at, and the world point and zoom that should end up there. */
  ax: number;
  ay: number;
  wx: number;
  wy: number;
  z: number;
  /** Speeds of the world point and of the zoom. */
  vx: number;
  vy: number;
  vz: number;
  stiffness: number;
}

export class Camera {
  view: View = { x: 0, y: 0, k: 1 };
  minK = 0.15;
  maxK = 2;
  /** Jump instead of moving, for people who ask for less motion. */
  still = false;
  private size = { w: 1, h: 1 };
  private world = { w: 1, h: 1 };
  private vx = 0;
  private vy = 0;
  private held = false;
  private flight: Flight | null = null;

  constructor(
    private draw: (v: View) => void,
    /** Called when there is movement to run; the owner then calls `tick` each frame until it returns false. */
    private wake: () => void = () => {},
  ) {}

  setSize(w: number, h: number) {
    this.size = { w, h };
  }

  setWorld(w: number, h: number) {
    this.world = { w, h };
  }

  /** The furthest the tree may rest in each direction: its edge at the middle of the screen, so anyone can be centred. */
  private bounds(k = this.view.k) {
    const { w, h } = this.size;
    return { x0: w / 2 - this.world.w * k, x1: w / 2, y0: h / 2 - this.world.h * k, y1: h / 2 };
  }

  private set(v: View) {
    this.view = v;
    this.draw(v);
  }

  grab() {
    this.held = true;
    this.flight = null;
    this.vx = this.vy = 0;
  }

  /** Move by a finger's travel, with some give past the edges. */
  pan(dx: number, dy: number) {
    this.flight = null;
    const b = this.bounds();
    const { x, y, k } = this.view;
    const past = (at: number, d: number, lo: number, hi: number) => ((at > hi && d > 0) || (at < lo && d < 0) ? d * GIVE : d);
    this.set({ x: x + past(x, dx, b.x0, b.x1), y: y + past(y, dy, b.y0, b.y1), k });
  }

  /** Zoom keeping the world point under (cx, cy) where it is. */
  zoom(factor: number, cx: number, cy: number) {
    this.flight = null;
    const { x, y, k } = this.view;
    const beyond = (k >= this.maxK && factor > 1) || (k <= this.minK && factor < 1);
    const next = clamp(k * (beyond ? factor ** GIVE : factor), this.minK * 0.7, this.maxK * 1.3);
    const f = next / k;
    this.set({ k: next, x: cx - (cx - x) * f, y: cy - (cy - y) * f });
  }

  /** Let go, at this speed in pixels per second. */
  release(vx = 0, vy = 0) {
    this.held = false;
    this.vx = this.still ? 0 : vx;
    this.vy = this.still ? 0 : vy;
    this.settle();
  }

  /** Come back inside the limits if anything is past them. */
  settle() {
    const { x, y, k } = this.view;
    const kk = clamp(k, this.minK, this.maxK);
    if (kk !== k) {
      const { w, h } = this.size;
      this.fly((w / 2 - x) / k, (h / 2 - y) / k, kk, w / 2, h / 2);
      return;
    }
    this.wake();
  }

  /** Put world point (wx, wy) at screen point (ax, ay) with zoom k. Keeps whatever speed the camera already has. */
  fly(wx: number, wy: number, k: number, ax: number, ay: number, stiffness = 7.5) {
    const z = Math.log(k);
    const cur = this.view;
    if (this.still) {
      this.flight = null;
      this.set({ k, x: ax - wx * k, y: ay - wy * k });
      return;
    }
    const old = this.flight;
    this.flight = { ax, ay, wx, wy, z, stiffness, vx: old ? old.vx : -this.vx / cur.k, vy: old ? old.vy : -this.vy / cur.k, vz: old?.vz ?? 0 };
    this.vx = this.vy = 0;
    this.wake();
  }

  jump(wx: number, wy: number, k: number, ax: number, ay: number) {
    this.flight = null;
    this.vx = this.vy = 0;
    this.set({ k, x: ax - wx * k, y: ay - wy * k });
  }

  /** Advance by dt seconds. False once everything has come to rest. */
  tick(dt: number): boolean {
    if (this.held) return false;
    const step = Math.min(dt, 0.05);
    const { x, y, k } = this.view;
    const f = this.flight;
    if (f) {
      const [z, vz] = spring(Math.log(k), f.vz, f.z, f.stiffness, step);
      const [wx, vx] = spring((f.ax - x) / k, f.vx, f.wx, f.stiffness, step);
      const [wy, vy] = spring((f.ay - y) / k, f.vy, f.wy, f.stiffness, step);
      Object.assign(f, { vx, vy, vz });
      const kk = Math.exp(z);
      const done = Math.abs(wx - f.wx) * kk < 0.3 && Math.abs(wy - f.wy) * kk < 0.3 && Math.abs(z - f.z) < 0.0008 && Math.hypot(vx, vy) * kk < 4;
      if (done) {
        this.jump(f.wx, f.wy, Math.exp(f.z), f.ax, f.ay);
        return false;
      }
      this.set({ k: kk, x: f.ax - wx * kk, y: f.ay - wy * kk });
      return true;
    }
    const b = this.bounds();
    const axis = (at: number, v: number, lo: number, hi: number): [number, number] => {
      if (at < lo || at > hi) return spring(at, v, clamp(at, lo, hi), 11, step);
      const slowed = v * Math.exp(-FRICTION * step);
      return [at + ((v + slowed) / 2) * step, slowed];
    };
    const [nx, vx] = axis(x, this.vx, b.x0, b.x1);
    const [ny, vy] = axis(y, this.vy, b.y0, b.y1);
    this.vx = vx;
    this.vy = vy;
    const out = (at: number, lo: number, hi: number) => at < lo - 0.4 || at > hi + 0.4;
    if (Math.hypot(vx, vy) < 6 && !out(nx, b.x0, b.x1) && !out(ny, b.y0, b.y1)) {
      this.vx = this.vy = 0;
      return false;
    }
    this.set({ x: nx, y: ny, k });
    return true;
  }
}
