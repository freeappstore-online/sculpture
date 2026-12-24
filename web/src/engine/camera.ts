import type { V3 } from './mesh';
import type { View } from './brush';
export type M4 = Float32Array;
export const mul4 = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
export const ortho = (w: number, h: number, n: number, f: number): M4 => new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
export const look = (r: V3, u: V3, b: V3, e: V3): M4 => new Float32Array([r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), -(b[0] * e[0] + b[1] * e[1] + b[2] * e[2]), 1]);
export const FOV = 0.27; // tangent of half the view angle: a long, portrait-like lens

/** An orbiting view. `h` is half the height, in model units, that fits on screen at the target. */
export class Camera {
  yaw = 0; pitch = 0.08; at: V3 = [0, 0, 0]; h = 1; flat = false; w = 1; ht = 1; shiftX = 0; shiftY = 0; size = 2;
  get axes(): { right: V3; up: V3; back: V3 } {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    return { right: [cy, 0, -sy], up: [-sy * sp, cp, -cy * sp], back: [sy * cp, sp, cy * cp] };
  }
  get dist() { return this.flat ? this.size * 4 + this.h * 4 : this.h / FOV; }
  get eye(): V3 { const b = this.axes.back, d = this.dist; return [this.at[0] + b[0] * d, this.at[1] + b[1] * d, this.at[2] + b[2] * d]; }
  get near() { return this.flat ? 0 : Math.max(this.dist - this.size * 3, this.dist * 0.02); }
  get far() { return this.dist + this.size * 4; }
  matrices() {
    const { right, up, back } = this.axes, V = look(right, up, back, this.eye), a = this.w / this.ht, n = this.near, f = this.far;
    const P = this.flat ? ortho(this.h * a, this.h, n, f) : new Float32Array([1 / (FOV * a), 0, 0, 0, 0, 1 / FOV, 0, 0, 0, 0, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]);
    // Moves the picture's centre away from panels that cover part of the canvas.
    if (this.flat) { P[12] = this.shiftX; P[13] = this.shiftY; } else { P[8] = -this.shiftX; P[9] = -this.shiftY; }
    return { V, P, VP: mul4(P, V) };
  }
  ray(x: number, y: number): { o: V3; d: V3 } {
    const { right, up, back } = this.axes, e = this.eye, a = this.w / this.ht, u = ((x / this.w) * 2 - 1 - this.shiftX) * a, v = 1 - (y / this.ht) * 2 - this.shiftY;
    if (this.flat) return { o: [0, 1, 2].map((k) => e[k] + right[k] * u * this.h + up[k] * v * this.h) as V3, d: [-back[0], -back[1], -back[2]] };
    const d = [0, 1, 2].map((k) => right[k] * u * FOV + up[k] * v * FOV - back[k]) as V3, l = Math.hypot(...d);
    return { o: e, d: [d[0] / l, d[1] / l, d[2] / l] };
  }
  /** How long one screen pixel is at point p. */
  px(p: V3) { const h = this.h * 2 / this.ht; if (this.flat) return h; const b = this.axes.back, e = this.eye; return ((e[0] - p[0]) * b[0] + (e[1] - p[1]) * b[1] + (e[2] - p[2]) * b[2]) * FOV * 2 / this.ht; }
  project(p: V3): [number, number] { const { VP } = this.matrices(), q = [0, 1, 3].map((r) => VP[r] * p[0] + VP[4 + r] * p[1] + VP[8 + r] * p[2] + VP[12 + r]); return [(q[0] / q[2] + 1) / 2 * this.w, (1 - q[1] / q[2]) / 2 * this.ht]; }
  view(): View { const { right, up, back } = this.axes; return { ray: (x, y) => this.ray(x, y), px: (p) => this.px(p), right, up, back }; }
  orbit(dx: number, dy: number) { this.yaw -= dx * 0.008; this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch + dy * 0.008)); }
  pan(dx: number, dy: number) { const { right, up } = this.axes, k = this.h * 2 / this.ht; for (let i = 0; i < 3; i++) this.at[i] += (-right[i] * dx + up[i] * dy) * k; }
  zoom(f: number, x = this.w / 2, y = this.ht / 2) { const old = this.h; this.h = Math.min(this.size * 6, Math.max(this.size * 0.01, this.h / f)); const { right, up } = this.axes, k = (old - this.h) * 2 / this.ht, dx = x - this.w * (1 + this.shiftX) / 2, dy = y - this.ht * (1 - this.shiftY) / 2; for (let i = 0; i < 3; i++) this.at[i] += (right[i] * dx - up[i] * dy) * k; }
  /** Fits a box in view. `fill` is how much of the free part of the screen it may use. */
  fit(min: V3, max: V3, fx = 0.8, fy = 0.8) {
    this.at = [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as V3; this.size = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
    const { right, up } = this.axes, ext = (d: V3) => [0, 1, 2].reduce((s, k) => s + Math.abs(d[k]) * (max[k] - min[k]) / 2, 0), deep = this.flat ? 1 : 1.12;
    this.h = Math.max(ext(up) / fy / (1 - Math.abs(this.shiftY)), ext(right) / fx / (1 - Math.abs(this.shiftX)) * this.ht / this.w) * deep;
  }
}
