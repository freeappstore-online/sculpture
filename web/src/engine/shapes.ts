// Plain solids used as starting forms, as parts to add or carve with, and as plinths.
import type { Raw } from './voxel';
import type { V3 } from './mesh';
type P2 = [number, number];
/** A grid of points that wraps around in u, and is capped (or wraps) in v. */
export function sheet(nu: number, nv: number, f: (u: number, v: number) => V3, loop = false): Raw {
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) pos.push(...f(i / nu, j / (loop ? nv : nv - 1)));
  const at = (i: number, j: number) => (j % nv) * nu + (i % nu);
  for (let j = 0; j < (loop ? nv : nv - 1); j++) for (let i = 0; i < nu; i++) idx.push(at(i, j), at(i + 1, j + 1), at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1));
  if (!loop) for (const j of [0, nv - 1]) {
    const c = pos.length / 3, m = [0, 0, 0];
    for (let i = 0; i < nu; i++) for (let k = 0; k < 3; k++) m[k] += pos[at(i, j) * 3 + k] / nu;
    pos.push(...m);
    for (let i = 0; i < nu; i++) if (j) idx.push(c, at(i + 1, j), at(i, j)); else idx.push(c, at(i, j), at(i + 1, j));
  }
  const m = { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
  return out(m) ? m : flip(m);
}
const flip = (m: Raw) => { for (let i = 0; i < m.idx.length; i += 3) { const q = m.idx[i]; m.idx[i] = m.idx[i + 1]; m.idx[i + 1] = q; } return m; };
function out({ pos, idx }: Raw) { let s = 0; for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3; s += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]); } return s > 0; }
const TAU = Math.PI * 2;
export const move = (m: Raw, x: number, y: number, z: number, s: number | V3 = 1): Raw => { const k = typeof s === 'number' ? [s, s, s] : s; return { pos: m.pos.map((p, i) => p * k[i % 3] + [x, y, z][i % 3]), idx: m.idx }; };

/** Turned on a lathe: [radius, height] pairs, smoothed into a curve unless sharp. `form` reshapes each ring. */
export function lathe(profile: P2[], sharp = false, form: (a: number, r: number, y: number) => V3 = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r]): Raw {
  const pts: P2[] = sharp ? profile.flatMap((p, i) => i ? [0.001, 0.25, 0.5, 0.75, 0.999].map((t): P2 => [profile[i - 1][0] + (p[0] - profile[i - 1][0]) * t, profile[i - 1][1] + (p[1] - profile[i - 1][1]) * t]) : []) : Array.from({ length: (profile.length - 1) * 14 + 1 }, (_, k): P2 => {
    const i = Math.min(profile.length - 2, Math.floor(k / 14)), t = k / 14 - i, q = (j: number) => profile[Math.max(0, Math.min(profile.length - 1, j))], c = (d: 0 | 1) => { const a = q(i - 1)[d], b = q(i)[d], e = q(i + 1)[d], f = q(i + 2)[d]; return b + 0.5 * t * (e - a + t * (2 * a - 5 * b + 4 * e - f + t * (3 * (b - e) + f - a))); };
    return [Math.max(1e-4, c(0)), c(1)];
  });
  return sheet(128, pts.length, (u, v) => { const p = pts[Math.round(v * (pts.length - 1))]; return form(u * TAU, p[0], p[1]); });
}
export const ball = (rx = 1, ry = rx, rz = rx): Raw => sheet(128, 65, (u, v) => { const t = v * Math.PI, r = Math.sin(t) + 1e-5; return [rx * r * Math.cos(u * TAU), -ry * Math.cos(t), rz * r * Math.sin(u * TAU)]; });
/** A block with softly rounded edges. */
export function block(x: number, y: number, z: number, round = 0.06): Raw {
  const r = Math.min(round, x, y, z);
  return sheet(256, 129, (u, v) => { const t = v * Math.PI, a = u * TAU, d: V3 = [Math.sin(t) * Math.cos(a), -Math.cos(t), Math.sin(t) * Math.sin(a)], h = [x - r, y - r, z - r], s = Math.min(...d.map((q, k) => h[k] / Math.max(1e-6, Math.abs(q)))), p = d.map((q) => q * s), n = p.map((q, k) => Math.abs(q) > h[k] - 1e-6 ? Math.sign(q) : 0), l = Math.hypot(...n) || 1; return p.map((q, k) => q + n[k] / l * r) as V3; });
}
/** A box with sharp edges. */
export const crate = (x: number, y: number, z: number): Raw => ({ pos: Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x : -x, i & 2 ? y : -y, i & 4 ? z : -z])), idx: Uint32Array.from([0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5]) });
export const drum = (r: number, h: number, top = r): Raw => lathe([[1e-4, -h], [r, -h], [top, h], [1e-4, h]], true);
export const ring = (R: number, r: number): Raw => sheet(64, 160, (u, v) => { const a = v * TAU, b = u * TAU; return [(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)]; }, true);
/** A tube along a closed curve. */
export function loop(f: (t: number) => V3, r: (t: number) => number, n = 500): Raw {
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cr = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return sheet(48, n, (u, v) => { const p = f(v), t = nm(sub(f(v + 1e-3), f(v - 1e-3))), c = nm(sub(p, [0, 0, 0])), s = nm(cr(t, c)), q = cr(s, t), a = u * TAU, k = r(v); return [0, 1, 2].map((j) => p[j] + k * (Math.cos(a) * s[j] + Math.sin(a) * q[j])) as V3; }, true);
}

export type Part = 'ball' | 'block' | 'drum' | 'cone' | 'ring' | 'pill' | 'egg' | 'tube' | 'wedge';
export function part(p: Part): Raw {
  switch (p) {
    case 'ball': return ball(0.5);
    case 'egg': return sheet(128, 65, (u, v) => { const t = v * Math.PI, y = -Math.cos(t), r = (Math.sin(t) + 1e-5) * (1 - y * 0.18) * 0.38; return [r * Math.cos(u * TAU), y * 0.5, r * Math.sin(u * TAU)]; });
    case 'block': return crate(0.45, 0.45, 0.45);
    case 'drum': return drum(0.4, 0.5);
    case 'cone': return drum(0.45, 0.5, 0.002);
    case 'ring': return ring(0.38, 0.12);
    case 'pill': return sheet(96, 81, (u, v) => { const t = v * Math.PI, y = -Math.cos(t), r = (Math.sin(t) + 1e-5) * 0.22; return [r * Math.cos(u * TAU), y * 0.22 + Math.sign(y) * 0.28, r * Math.sin(u * TAU)]; });
    case 'tube': return sheet(96, 4, (u, v) => { const k = Math.round(v * 3), r = k === 0 || k === 3 ? 0.28 : 0.4; return [r * Math.cos(u * TAU), [-0.5, -0.5, 0.5, 0.5][k], r * Math.sin(u * TAU)]; }, true);
    case 'wedge': { const pos = [-0.4, -0.4, -0.5, 0.5, -0.4, -0.5, -0.4, 0.5, -0.5, -0.4, -0.4, 0.5, 0.5, -0.4, 0.5, -0.4, 0.5, 0.5], idx = [0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 2, 0, 3, 2, 3, 5]; return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }; }
  }
}
export type Plinth = 'none' | 'round' | 'square' | 'column' | 'socle';
/** A base whose top sits at y = 0, for a piece about w wide. */
export function plinth(p: Plinth, w: number): Raw | null {
  const r = w / 2;
  if (p === 'round') return lathe([[1e-4, -0.34], [1.02, -0.34], [1.02, -0.27], [0.95, -0.22], [0.95, -0.06], [0.9, 0.02], [1e-4, 0.02]].map(([a, b]): P2 => [a * r, b * r]), true);
  if (p === 'square') return move(crate(r, 0.17 * r, r), 0, -0.15 * r, 0);
  if (p === 'column') return lathe([[1e-4, -1.7], [1, -1.7], [1, -1.52], [0.9, -1.46], [0.88, -1.4], [0.7, -1.3], [0.68, -0.4], [0.72, -0.3], [0.9, -0.2], [0.95, -0.14], [0.95, 0.02], [1e-4, 0.02]].map(([a, b]): P2 => [a * r, b * r]), true, (a, q, y) => { const f = y > -1.3 * r && y < -0.3 * r ? 1 - 0.035 * Math.abs(Math.cos(a * 10)) : 1; return [Math.cos(a) * q * f, y, Math.sin(a) * q * f]; });
  if (p === 'socle') return lathe([[1e-4, -1.3], [0.92, -1.3], [0.92, -1.12], [0.78, -1.02], [0.52, -0.72], [0.46, -0.5], [0.56, -0.34], [0.6, -0.24], [0.52, -0.16], [0.5, 0.25], [1e-4, 0.25]].map(([a, b]): P2 => [a * r, b * r]), true);
  return null;
}

export type FormId = 'ball' | 'egg' | 'block' | 'cylinder' | 'slab' | 'vase' | 'twist' | 'pierced' | 'knot' | 'ribbon' | 'flame' | 'stones' | 'waves';
/** A starting form as A, with an optional second solid carved out of it. */
export function form(id: FormId): { a: Raw; b?: Raw } {
  switch (id) {
    case 'ball': return { a: ball(1) };
    case 'egg': return { a: move(part('egg'), 0, 0, 0, 2) };
    case 'block': return { a: crate(0.7, 1, 0.7) };
    case 'cylinder': return { a: drum(0.62, 1) };
    case 'slab': return { a: crate(0.8, 1, 0.14), b: move(crate(0.68, 0.88, 0.1), 0, 0, 0.17) };
    case 'vase': return { a: lathe([[1e-4, -1], [0.34, -1], [0.4, -0.94], [0.62, -0.45], [0.66, -0.1], [0.46, 0.45], [0.27, 0.7], [0.3, 0.88], [0.42, 1], [0.36, 1], [0.24, 0.86], [0.21, 0.7], [0.4, 0.42], [0.58, -0.1], [0.54, -0.42], [0.32, -0.86], [1e-4, -0.88]]) };
    case 'twist': return { a: sheet(160, 160, (u, v) => { const y = v * 2 - 1, a = u * TAU, r = (0.42 + 0.1 * Math.cos(a * 3)) * (1 - 0.35 * y * y * 0.6 - 0.12 * y), t = a + y * 1.9; return [r * Math.cos(t), y, r * Math.sin(t)]; }) };
    case 'pierced': return { a: sheet(160, 100, (u, v) => { const t = v * Math.PI, y = -Math.cos(t), a = u * TAU, r = (Math.sin(t) + 1e-5) * (0.66 + 0.1 * Math.sin(y * 2 + a)); return [r * Math.cos(a) * 1.05 + y * 0.12, y, r * Math.sin(a) * 0.72]; }), b: move(sheet(96, 60, (u, v) => { const z = v * 2 - 1, a = u * TAU, r = 0.24 + z * z * 0.34; return [r * Math.cos(a) * 0.9 + z * 0.12, r * Math.sin(a) * 1.2, z * 1.1]; }), 0.1, 0.16, 0) };
    case 'knot': return { a: loop((t) => { const a = t * TAU * 2, b = t * TAU * 3, r = 0.62 + 0.26 * Math.cos(b); return [r * Math.cos(a), r * Math.sin(a), 0.3 * Math.sin(b)]; }, (t) => 0.13 + 0.03 * Math.sin(t * TAU * 6), 700) };
    case 'ribbon': return { a: sheet(64, 400, (u, v) => { const a = v * TAU, q = u * TAU, w = 0.42 * Math.cos(q), h = 0.055 * Math.sin(q), b = a * 0.5 * 2, x = w * Math.cos(b) - h * Math.sin(b), y = w * Math.sin(b) + h * Math.cos(b), R = 0.68 + x * 0.7; return [R * Math.cos(a), y + 0.24 * Math.sin(a), R * Math.sin(a)]; }, true) };
    case 'flame': return { a: sheet(128, 160, (u, v) => { const y = v * 2 - 1, a = u * TAU, r = 0.36 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(v, 0.62) + 1e-4)), 0.8) * (1 - v * 0.25) + 0.05 * (1 - v) + 0.004, s = Math.sin(y * 2.6) * 0.2 * (0.3 + v); return [r * Math.cos(a) * 1.15 + s, y, r * Math.sin(a) * 0.8 + Math.cos(y * 2) * 0.08 * v]; }) };
    case 'stones': { const list = [[0, -0.72, 0.62, 0.3, 0.5], [0.05, -0.28, 0.48, 0.22, 0.42], [-0.04, 0.08, 0.38, 0.19, 0.32], [0.03, 0.4, 0.27, 0.17, 0.24], [0, 0.72, 0.2, 0.19, 0.18]]; return { a: mergeAll(list.map(([x, y, a, b, c], i) => ({ ...sheet(96, 60, (u, v) => { const t = v * Math.PI, g = u * TAU, r = Math.pow(Math.sin(t) + 1e-5, 0.8), w = 1 + 0.07 * Math.sin(g * 2 + i * 2) + 0.05 * Math.sin(g * 3 + i); return [x + a * r * Math.cos(g) * w, y - b * Math.cos(t), c * r * Math.sin(g) * w]; }) }))) }; }
    case 'waves': return { a: sheet(200, 160, (u, v) => { const y = v * 2 - 1, a = u * TAU, r = 0.5 * (1 + 0.22 * Math.sin(y * 7 + a * 2) + 0.08 * Math.sin(a * 5 - y * 4)) * Math.pow(1 - Math.pow(Math.abs(y), 6), 0.35) + 0.01; return [r * Math.cos(a), y, r * Math.sin(a)]; }) };
  }
}
export const mergeAll = (l: Raw[]): Raw => { const pos: number[] = [], idx: number[] = []; for (const m of l) { const o = pos.length / 3; for (const p of m.pos) pos.push(p); for (const i of m.idx) idx.push(i + o); } return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }; };
