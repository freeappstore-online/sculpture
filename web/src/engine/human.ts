// Builds a person to start from: shapes, face, expression, pose, hair and drapery, as closed solids.
// Base mesh and shapes: MakeHuman core assets, CC0 1.0.
import type { V3 } from './mesh';
import { box, merge, pick, type Raw, solid } from './voxel';
import { ball, crate, lathe, mergeAll, move, plinth, type Plinth, sheet } from './shapes';

export type Subject = 'figure' | 'bust' | 'head' | 'torso' | 'hand' | 'foot';
export type Dress = 'suit' | 'drape' | 'plain';
export type Hair = 'none' | 'short' | 'waves' | 'long' | 'bun';
export interface Person {
  subject: Subject; sex: number; age: number; muscle: number; weight: number; build: 'african' | 'asian' | 'caucasian' | 'mixed';
  pose: string; face: string; faceAmount: number; hair: Hair; dress: Dress; heroic: number; plinth: Plinth; look: Record<string, number>;
}
export const PERSON: Person = { subject: 'bust', sex: 0.15, age: 0.1, muscle: 0.55, weight: 0.45, build: 'mixed', pose: 'contrapposto', face: 'calm', faceAmount: 0.7, hair: 'none', dress: 'suit', heroic: 0.3, plinth: 'none', look: {} };
export const LOOKS: [string, string][] = [['oval', 'Oval face'], ['square', 'Square face'], ['round', 'Round face'], ['lines', 'Age lines'], ['forehead', 'Forehead height'], ['temple', 'Temples'], ['brow', 'Brow'], ['eyes', 'Eye size'], ['lids', 'Eye opening'], ['tilt', 'Eye tilt'], ['noseWide', 'Nose width'], ['noseLong', 'Nose length'], ['noseDeep', 'Nose depth'], ['hump', 'Nose bridge'], ['tip', 'Nose tip'], ['mouth', 'Mouth width'], ['lipUp', 'Upper lip'], ['lipLow', 'Lower lip'], ['cheekbones', 'Cheekbones'], ['cheeks', 'Cheeks'], ['jaw', 'Jaw width'], ['chin', 'Chin'], ['ears', 'Ears'], ['neck', 'Neck']];
export const FACES: Record<string, Record<string, number>> = { calm: {}, smile: { smile: 1 }, laugh: { smile: 1, open: 0.45, shut: 0.35 }, sorrow: { sad: 1, shut: 0.4 }, anger: { frown: 1, sad: 0.4 }, wonder: { raise: 1, open: 0.5 }, asleep: { shut: 1 }, song: { open: 0.8, raise: 0.5, shut: 0.5 }, sideways: { left: 0.8 } };

/** Directions limbs point to (the piece faces +z, its left side is +x), and turns in degrees for the trunk. */
interface Pose { hips?: V3; spine?: V3; neck?: V3; head?: V3; armL: V3; foreL: V3; armR: V3; foreR: V3; handL?: V3; handR?: V3; legL: V3; shinL: V3; legR: V3; shinR: V3; footL?: V3; footR?: V3; curl?: number; seat?: number }
const DOWN: V3 = [0.05, -1, 0], DOWNR: V3 = [-0.05, -1, 0];
export const POSES: Record<string, Pose> = {
  standing: { armL: [0.22, -1, 0], foreL: [0.12, -1, 0.14], armR: [-0.22, -1, 0], foreR: [-0.12, -1, 0.14], legL: DOWN, shinL: [0.03, -1, -0.04], legR: DOWNR, shinR: [-0.03, -1, -0.04] },
  contrapposto: { hips: [0, 6, -6], spine: [0, -8, 11], neck: [4, 14, -4], armL: [0.26, -1, -0.02], foreL: [0.05, -1, 0.22], armR: [-0.3, -1, -0.14], foreR: [-0.02, -0.75, 0.62], legL: [0.13, -1, 0.2], shinL: [0.06, -1, -0.32], legR: [-0.02, -1, 0], shinR: [0.02, -1, -0.03], curl: 0.25 },
  akimbo: { hips: [0, 0, 5], spine: [0, 4, -8], neck: [2, -14, 3], armL: [0.85, -0.85, -0.22], foreL: [-0.78, -0.5, 0.36], armR: [-0.85, -0.85, -0.22], foreR: [0.78, -0.5, 0.36], handL: [-0.75, -0.5, 0.3], handR: [0.75, -0.5, 0.3], legL: [0.03, -1, 0], shinL: [0.02, -1, -0.03], legR: [-0.24, -1, 0.1], shinR: [-0.12, -1, -0.12], curl: 0.35 },
  dancer: { hips: [0, 10, 5], spine: [-6, 8, -10], neck: [-10, 20, 6], armL: [0.75, 0.75, 0.15], foreL: [-0.35, 0.95, 0.2], armR: [-0.95, 0.1, 0.35], foreR: [-0.72, 0.36, 0.6], legL: [0.02, -1, 0.02], shinL: [0, -1, -0.02], legR: [-0.42, -0.72, -0.62], shinR: [-0.1, -0.62, -0.8], footR: [-0.1, -0.7, -0.65], curl: 0.1 },
  reaching: { hips: [0, -12, 0], spine: [-4, -12, 6], neck: [-18, -10, 0], armL: [0.28, 1, 0.24], foreL: [0.12, 1, 0.26], armR: [-0.42, -0.9, -0.3], foreR: [-0.34, -0.95, -0.05], legL: [0.1, -1, 0.32], shinL: [0.06, -1, -0.1], legR: [-0.12, -1, -0.24], shinR: [-0.08, -0.94, -0.45], curl: 0.08 },
  walking: { hips: [2, 8, 0], spine: [2, -14, 0], neck: [-2, 6, 0], armL: [0.2, -0.95, -0.36], foreL: [0.1, -0.98, -0.12], armR: [-0.2, -0.95, 0.38], foreR: [-0.02, -0.72, 0.7], legL: [0.04, -0.94, 0.42], shinL: [0.03, -0.99, 0.12], legR: [-0.03, -0.97, -0.24], shinR: [-0.03, -0.8, -0.62], footL: [0.05, -0.08, 1], footR: [-0.05, -0.75, 0.6], curl: 0.3 },
  seated: { spine: [10, 0, 0], neck: [6, 10, 0], armL: [0.24, -0.9, 0.36], foreL: [-0.12, -0.52, 0.86], armR: [-0.24, -0.9, 0.36], foreR: [0.12, -0.52, 0.86], legL: [0.2, -0.12, 1], shinL: [0.03, -1, 0.04], legR: [-0.2, -0.12, 1], shinR: [-0.03, -1, -0.08], curl: 0.2, seat: 1 },
  thinking: { hips: [8, 0, 0], spine: [30, 4, 0], neck: [14, 0, 0], armL: [0.1, -0.85, 0.5], foreL: [-0.88, -0.12, 0.42], armR: [-0.02, -0.86, 0.5], foreR: [0.4, 0.9, 0.2], handR: [0.55, 0.45, -0.3], legL: [0.22, -0.08, 1], shinL: [0, -1, -0.12], legR: [-0.2, -0.08, 1], shinR: [-0.02, -1, -0.16], curl: 0.7, seat: 1 },
  kneeling: { hips: [2, 0, 0], spine: [6, 0, 0], neck: [16, 6, 0], armL: [0.2, -0.95, 0.24], foreL: [-0.24, -0.3, 0.92], armR: [-0.2, -0.95, 0.24], foreR: [0.24, -0.3, 0.92], legL: [0.12, -1, 0.12], shinL: [0.02, -0.1, -1], legR: [-0.12, 0.14, 1], shinR: [-0.02, -1, -0.02], footL: [0, -0.35, -1], curl: 0.15 },
};

type M3 = number[];
const I3 = (): M3 => [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (a: M3, b: M3): M3 => { const o: M3 = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]); return o; };
const app = (m: M3, v: ArrayLike<number>): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const spin = (ax: V3, a: number): M3 => { const [x, y, z] = ax, c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
const euler = ([x, y, z]: V3, k = 1): M3 => { const d = Math.PI / 180 * k; return mul(spin([0, 1, 0], y * d), mul(spin([1, 0, 0], x * d), spin([0, 0, 1], z * d))); };
/** The shortest turn that takes direction a to direction b. */
const aim = (a: V3, b: V3): M3 => { const p = unit(a), q = unit(b), x = unit([p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]); return spin(x, Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])))); };
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

type Ref = [number, number];
interface Head { n: number; pos: Ref; groups: Record<string, Ref>; bones: [string, number, number[], number[]][]; skin: [Ref, Ref]; shapes: [string, Ref, Ref][] }
export class Human {
  private h: Head; private base: Float32Array; private id: Record<string, number> = {};
  constructor(private raw: Uint8Array) {
    const n = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
    this.h = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))); this.raw = raw.subarray(4 + n);
    this.base = Float32Array.from(this.get(this.h.pos, 2, true), (x) => x / 2000);
    this.h.bones.forEach((b, i) => { this.id[b[0]] = i; });
  }
  private get([at, n]: Ref, size: number, signed = false) { const o = signed ? new Int16Array(n) : new Uint16Array(n), r = this.raw; for (let i = 0; i < n; i++) o[i] = size === 1 ? r[at + i] : r[at + i] | (r[at + n + i] << 8); return o; }

  /** Vertex positions in decimetres for this person, before posing. */
  private body(p: Person) {
    const P = this.base.slice(), w: Record<string, number> = {}, put = (k: string, v: number) => { if (v) w[k] = (w[k] ?? 0) + v; };
    const mix = p.build === 'mixed' ? ['african', 'asian', 'caucasian'].map((e) => [e, 1 / 3] as const) : [[p.build, 1] as const];
    const three = (v: number) => v < 0.5 ? [['min', 1 - v * 2], ['average', v * 2]] as const : [['average', 2 - v * 2], ['max', v * 2 - 1]] as const;
    for (const [s, sw] of [['female', 1 - p.sex], ['male', p.sex]] as const) {
      for (const [e, ew] of mix) { put(`${e}-${s}-young`, sw * ew * (1 - p.age)); put(`${e}-${s}-old`, sw * ew * p.age); }
      for (const [m, mw] of three(p.muscle)) for (const [f, fw] of three(p.weight)) put(`${s}-${m}-${f}`, sw * mw * fw);
    }
    for (const [k] of LOOKS) { const v = p.look[k] ?? 0; if (k === 'oval' || k === 'square' || k === 'round') put(k, Math.max(0, v)); else put(v < 0 ? `${k}-` : `${k}+`, Math.abs(v)); }
    for (const [k, v] of Object.entries(FACES[p.face] ?? {})) put(k, v * p.faceAmount);
    for (const [name, at, d] of this.h.shapes) {
      const f = w[name]; if (!f) continue;
      const idx = this.get(at, 2), q = this.get(d, 2, true), n = idx.length;
      for (let i = 0, v = 0; i < n; i++) { v += idx[i]; for (let k = 0; k < 3; k++) P[v * 3 + k] += q[k * n + i] / 1000 * f; }
    }
    return P;
  }
  private pose(P: Float32Array, pose: Pose, heroic: number) {
    const { bones, skin } = this.h, mean = (js: number[]): V3 => [0, 1, 2].map((k) => js.reduce((s, v) => s + P[v * 3 + k], 0) / js.length) as V3;
    const H = bones.map((b) => mean(b[2])), T = bones.map((b) => mean(b[3])), G: M3[] = [], O: V3[] = [];
    const goal: Record<string, V3 | undefined> = {}, turn: Record<string, M3> = {};
    for (const s of ['L', 'R'] as const) {
      const q = <K extends string>(k: K) => (pose as unknown as Record<string, V3 | undefined>)[k + s];
      goal[`upperarm01.${s}`] = q('arm'); goal[`lowerarm01.${s}`] = q('fore'); goal[`wrist.${s}`] = q('hand'); goal[`upperleg01.${s}`] = q('leg'); goal[`lowerleg01.${s}`] = q('shin'); goal[`foot.${s}`] = q('foot') ?? [s === 'L' ? 0.16 : -0.16, -0.42, 1];
      const up = q('arm') ? Math.max(0, unit(q('arm')!)[1] + 0.3) : 0; if (up) turn[`clavicle.${s}`] = spin([0, 0, 1], (s === 'L' ? 1 : -1) * up * 0.42);
      const c = pose.curl ?? 0.2, sg = s === 'L' ? 1 : -1;
      for (let f = 2; f <= 5; f++) for (let j = 1; j <= 3; j++) { const b = this.id[`finger${f}-${j}.${s}`], along = unit([0, 1, 2].map((k) => T[b][k] - H[b][k]) as V3), side = unit([along[1] * 0 - along[2] * 0 + 0.0001, 0, 1]); void along; turn[`finger${f}-${j}.${s}`] = spin(side, -sg * c * (j === 1 ? 0.7 : 1.1) * (0.85 + f * 0.06)); }
    }
    for (let i = 1; i <= 5; i++) turn[`spine0${i}`] = euler(pose.spine ?? [0, 0, 0], 0.2);
    for (let i = 1; i <= 3; i++) turn[`neck0${i}`] = euler(pose.neck ?? [0, 0, 0], 0.22);
    turn.head = euler(pose.neck ?? [0, 0, 0], 0.34); turn.root = euler(pose.hips ?? [0, 0, 0]);
    bones.forEach(([name, p], i) => {
      let R = turn[name] ?? I3(); const g = goal[name];
      if (g) { const e = name.startsWith('foot') ? this.id[`toe2-1.${name.slice(-1)}`] : name.startsWith('wrist') ? this.id[`finger3-1.${name.slice(-1)}`] : -1, d = [0, 1, 2].map((k) => (e >= 0 ? H[e] : T[i])[k] - H[i][k]) as V3, inv = p < 0 ? I3() : G[p], q: V3 = [0, 1, 2].map((c) => inv[c] * g[0] + inv[3 + c] * g[1] + inv[6 + c] * g[2]) as V3; R = aim(d, q); }
      if (p < 0) { G[i] = R; O[i] = H[i]; return; }
      G[i] = mul(G[p], R); const d = app(G[p], H[i].map((x, k) => x - H[p][k]) as V3); O[i] = O[p].map((x, k) => x + d[k]) as V3;
    });
    const si = this.get(skin[0], 1), sw = this.get(skin[1], 1), out = new Float32Array(P.length), head = this.id.head, hs = 1 - heroic * 0.12;
    for (let v = 0; v < P.length / 3; v++) for (let j = 0; j < 4; j++) {
      const w = sw[v * 4 + j] / 255; if (!w) continue;
      const b = si[v * 4 + j], z = b === head ? hs : 1, q = app(G[b], [0, 1, 2].map((k) => (P[v * 3 + k] - H[b][k]) * z) as V3);
      for (let k = 0; k < 3; k++) out[v * 3 + k] += w * (q[k] + O[b][k]);
    }
    return { P: out, H: O, G };
  }

  /** Smooths the trunk like an artist's mannequin; a bodysuit or cloth then sits just above it with a clean hem. */
  private clothe(P: Float32Array, dress: Dress) {
    const quads = this.get(this.h.groups.body, 2), at = (n: string) => { const js = this.h.bones[this.id[n]][2]; return [0, 1, 2].map((k) => js.reduce((s, v) => s + P[v * 3 + k], 0) / js.length); };
    const arm = at('upperarm01.L'), hip = at('upperleg01.L'), top = arm[1], w = new Float32Array(P.length / 3), near = new Float32Array(P.length / 3);
    for (let v = 0; v < w.length; v++) { const x = Math.abs(P[v * 3]), y = P[v * 3 + 1], z = P[v * 3 + 2]; const neck = top + 0.18 - 0.62 * ease(1.1, 0.1, x) * (z > 0 ? 1 : 0.6), leg = hip[1] - 0.95 + 1.15 * ease(0.35, 1.5, x), side = arm[0] - 0.28; w[v] = Math.min(neck - y, y - leg, side - x + 0.25 * ease(top, top - 1.2, y)); near[v] = ease(-0.1, 0.35, w[v]); }
    const ring: Set<number>[] = Array.from({ length: w.length }, () => new Set()); for (let f = 0; f < quads.length; f += 4) for (let k = 0; k < 4; k++) if (near[quads[f + k]]) { ring[quads[f + k]].add(quads[f + ((k + 1) & 3)]); ring[quads[f + k]].add(quads[f + ((k + 3) & 3)]); }
    const step = (times: number, s: (v: number) => number) => { for (let t = 0; t < times; t++) { const q = P.slice(); for (let v = 0; v < w.length; v++) { const k = near[v] * s(v); if (!k || !ring[v].size) continue; for (let c = 0; c < 3; c++) { let m = 0; for (const u of ring[v]) m += q[u * 3 + c]; P[v * 3 + c] += (m / ring[v].size - q[v * 3 + c]) * k; } } } };
    // The tips of the chest: the furthest forward point on each side, softened more than the rest.
    const tip = [0, 0].map((_, s) => { let b = 0; for (let v = 0; v < w.length; v++) { const x = P[v * 3] * (s ? -1 : 1), y = P[v * 3 + 1]; if (near[v] > 0.9 && x > 0.35 && y > top - 2.4 && y < top - 0.6 && P[v * 3 + 2] > P[b * 3 + 2]) b = v; } return [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]]; });
    step(26, (v) => ease(0.5, 0.2, Math.min(...tip.map((t) => Math.hypot(P[v * 3] - t[0], P[v * 3 + 1] - t[1], P[v * 3 + 2] - t[2])))) * 0.8); step(dress === 'suit' ? 5 : 2, () => 0.5);
    if (dress !== 'suit') return;
    const n = new Float32Array(P.length); for (let f = 0; f < quads.length; f += 4) { const [a, b, c, d] = [0, 1, 2, 3].map((k) => quads[f + k] * 3), u = [0, 1, 2].map((k) => P[c + k] - P[a + k]), e = [0, 1, 2].map((k) => P[d + k] - P[b + k]), x = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]]; for (const q of [a, b, c, d]) for (let k = 0; k < 3; k++) n[q + k] += x[k]; }
    for (let v = 0; v < w.length; v++) { const h = ease(-0.02, 0.05, w[v]) * (0.045 + 0.03 * ease(0.16, 0.06, w[v])), l = Math.hypot(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]) || 1; if (h && ring[v].size) for (let k = 0; k < 3; k++) P[v * 3 + k] += n[v * 3 + k] / l * h; }
  }
  /** Closes off the inside of the mouth: the bag behind the lips is pulled up into a smooth wall between them. */
  private mouth(P: Float32Array, R: M3) {
    const bag = this.get(this.h.groups.mouth, 2), q = this.get(this.h.groups.body, 2), ring = new Map<number, number[]>(); for (const v of bag) ring.set(v, []);
    for (let f = 0; f < q.length; f += 4) for (let k = 0; k < 4; k++) { ring.get(q[f + k])?.push(q[f + ((k + 1) & 3)], q[f + ((k + 3) & 3)]); }
    // Start from the middle of the rim, then let every point settle halfway between its neighbours, a little further back the wider the mouth is open.
    const rim = [...new Set([...ring.values()].flat())].filter((v) => !ring.has(v)); for (let k = 0; k < 3; k++) { const m = rim.reduce((s, v) => s + P[v * 3 + k], 0) / rim.length; for (const v of bag) P[v * 3 + k] = m; }
    const sink = new Map<number, number>(); let most = 0;
    for (let t = 0; t < 600; t++) for (const [v, near] of ring) { for (let k = 0; k < 3; k++) { let m = 0; for (const u of near) m += P[u * 3 + k]; P[v * 3 + k] = m / near.length; } let m = 0; for (const u of near) m += sink.get(u) ?? 0; sink.set(v, m = m / near.length + 1); if (m > most) most = m; }
    const up = app(R, [0, 1, 0]), back = app(R, [0, 0, -1]), high = rim.map((v) => up[0] * P[v * 3] + up[1] * P[v * 3 + 1] + up[2] * P[v * 3 + 2]), deep = 0.05 + 1.1 * Math.max(0, Math.max(...high) - Math.min(...high) - 0.1);
    for (const [v, d] of sink) for (let k = 0; k < 3; k++) P[v * 3 + k] += back[k] * deep * Math.sqrt(d / most);
  }

  build(p: Person, target: number, cap: number): Raw {
    const P0 = this.body(p), full = p.subject === 'figure' || p.subject === 'torso';
    const own = POSES[p.pose] ?? POSES.standing, still = POSES.standing, out: V3 = [1, -0.55, 0], outR: V3 = [-1, -0.55, 0];
    const pose: Pose = p.subject === 'figure' ? own : p.subject === 'torso' ? { ...still, hips: own.hips, spine: own.spine, neck: own.neck, armL: out, foreL: out, armR: outR, foreR: outR } : p.subject === 'hand' ? { ...still, armL: [1, 0, 0], foreL: [1, 0, 0], curl: 0.22 } : p.subject === 'foot' ? { ...still, legL: [0.4, -1, 0], shinL: [0, -1, 0], legR: [-0.4, -1, 0] } : { ...still, neck: p.subject === 'bust' ? own.neck : [0, 0, 0], curl: 0.18 };
    this.clothe(P0, p.dress);
    const { P, H, G } = this.pose(P0, pose, full ? p.heroic : 0), j = (n: string) => H[this.id[n]];
    const detail = full ? 1 : 2, grp = (n: string) => this.get(this.h.groups[n], 2);
    this.mouth(P, G[this.id.head]); let skinned = round(P, grp('body'), detail);
    const look = p.face === 'sideways' ? 0.3 * p.faceAmount : 0, eyes = [grp('l-eye'), grp('r-eye')].map((q) => eyeball(P, q, G[this.id.head], look));
    const hd = G[this.id.head], hc = j('head'), top = P0.reduce((m, y, i) => i % 3 === 1 && y > m ? y : m, -9), size = (top - meanY(P0, this.h.bones[this.id.head][2])) * (full ? 1 - p.heroic * 0.12 : 1);
    const add: Raw[] = [...eyes];
    if (p.hair !== 'none' && p.subject !== 'hand' && p.subject !== 'foot' && p.subject !== 'torso') { const r = coiffure(skinned, p.hair, hd, hc, size); skinned = r.skin; add.push(...r.more); }
    let a = skinned, keep: Raw | null = null, sy = 0, sh = 0; const more: Raw[] = [];
    if (p.subject === 'head') { const u = size / 2.2; keep = merge([move(ball(1), hc[0], hc[1] + 1.35 * u, hc[2] + 1.1, [3.2, 2.62 * u, 2.7]), move(ball(1), hc[0], hc[1] + 1.4 * u, hc[2], [3, 2 * u, 2.7]), move(lathe([[1e-4, -1], [1, -1], [1, 1], [1e-4, 1]], true), hc[0], hc[1], hc[2] - 0.15 * u, [0.76 * u, 1.75 * u, 0.78 * u])]); }
    if (p.subject === 'bust') { const s = j('spine01'); sh = Math.abs(j('upperarm01.L')[0]); sy = j('upperarm01.L')[1]; keep = merge([move(ball(1), 0, sy + 0.05, s[2] + 0.1, [sh * 1.38, 1.62, 1.9]), move(ball(1), hc[0], hc[1] + 1, hc[2], [2.6, 2.7, 2.6])]); }
    if (p.subject === 'torso') { const n = j('neck02'), k = j('upperleg02.L'), kr = j('upperleg02.R'), y0 = Math.min(k[1], kr[1]) + 0.5, x = Math.abs(j('upperarm02.L')[0]) + 0.1, xr = Math.abs(j('upperarm02.R')[0]) + 0.1; keep = move(crate((x + xr) / 2, (n[1] - y0) / 2, 4), (x - xr) / 2, (n[1] + y0) / 2, 0); }
    if (p.subject === 'hand' || p.subject === 'foot') {
      const hand = p.subject === 'hand', w = j(hand ? 'wrist.L' : 'foot.L'), f = j(hand ? 'finger3-1.L' : 'lowerleg01.L'), e = j(hand ? 'lowerarm01.L' : 'foot.L');
      const R = hand ? mul(spin([0, 1, 0], -1.9), aim([f[0] - e[0], f[1] - e[1], f[2] - e[2]], [0, 1, 0])) : I3(), at = (q: Raw): Raw => { const o = new Float32Array(q.pos.length); for (let i = 0; i < o.length; i += 3) o.set(app(R, [q.pos[i] - w[0], q.pos[i + 1] - w[1], q.pos[i + 2] - w[2]]), i); return { pos: o, idx: q.idx }; };
      a = at(skinned); add.length = 0; keep = hand ? move(crate(2, 2.2, 2), 0, 1.35, 0) : move(crate(1.1, 1.5, 3), 0, 0.45, 0.8);
    }
    if (p.dress === 'drape' && full) more.push(...skirt(P, grp('skirt')));
    const all = merge([a, ...add]); let bb = box([all]);
    if (p.subject === 'figure') {
      if (pose.seat) { const hip = Math.min(j('upperleg01.L')[1], j('upperleg01.R')[1]) - 0.86 - p.weight * 0.3, z = j('root')[2]; bb = box([a]); const h = (hip - bb.min[1]) / 2 + 0.1; more.push(move(crate(2.1, h, 1.7), 0, bb.min[1] + h - 0.06, z - 0.35), move(crate(2.6, 0.17, (bb.max[2] - z + 2.4) / 2), 0, bb.min[1] - 0.12, (bb.max[2] + z - 2.4) / 2)); }
      else more.push(foot(a));
    }
    if (p.subject === 'bust' || p.subject === 'head') { bb = box([{ pos: a.pos, idx: a.idx }]); const y = p.subject === 'bust' ? sy - 1.4 : hc[1] - 1.6 * size / 2.2, w = p.subject === 'bust' ? 3.3 : 2.2; const s = plinth(p.plinth === 'none' ? 'socle' : p.plinth, w); if (s) more.push(move(s, 0, y, p.subject === 'bust' ? 0.15 : hc[2] - 0.1)); }
    if (p.subject === 'foot' && p.plinth !== 'none') { const s = plinth(p.plinth, 3.6); if (s) more.push(move(s, 0, -0.6, 0.7)); }
    if ((p.subject === 'figure') && p.plinth !== 'none') { const b = box([a, ...more]), s = plinth(p.plinth, Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2], 4.6) * (p.plinth === 'round' || p.plinth === 'square' ? 1.02 : 0.9)); if (s) more.push(move(s, (b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2)); }
    if ((p.subject === 'torso' || p.subject === 'hand') && p.plinth !== 'none') { const y = p.subject === 'hand' ? -1 : box([keep!]).min[1], s = plinth(p.plinth, p.subject === 'hand' ? 1.9 : 3.8); if (s) more.push(move(s, 0, y + 0.03, p.subject === 'hand' ? 0 : j('root')[2])); }
    return pick(keep ? solid(all, keep, 'common', target, cap, 0, more.length ? mergeAll(more) : null) : solid(all, more.length ? merge(more) : null, 'join', target, cap), (v) => v > 0);
  }
}
const meanY = (P: Float32Array, js: number[]) => js.reduce((s, v) => s + P[v * 3 + 1], 0) / js.length;
/** A low, rounded ground under the feet, so a standing figure holds together. */
function foot(a: Raw): Raw {
  const { min } = box([a]); let x0 = 9, x1 = -9, z0 = 9, z1 = -9;
  for (let i = 0; i < a.pos.length; i += 3) if (a.pos[i + 1] < min[1] + 0.95) { x0 = Math.min(x0, a.pos[i]); x1 = Math.max(x1, a.pos[i]); z0 = Math.min(z0, a.pos[i + 2]); z1 = Math.max(z1, a.pos[i + 2]); }
  const rx = Math.max(1.5, (x1 - x0) / 2 * 1.25), rz = Math.max(1.5, (z1 - z0) / 2 * 1.2);
  return sheet(160, 7, (u, v) => { const k = Math.round(v * 6), r = [0.001, 1, 1.02, 1.02, 1, 0.97, 0.001][k], y = [-0.32, -0.32, -0.28, -0.02, 0.03, 0.05, 0.05][k], t = u * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = Math.pow(Math.abs(c) ** 2.6 + Math.abs(s) ** 2.6, -1 / 2.6); return [(x0 + x1) / 2 + rx * r * c * e, min[1] + y, (z0 + z1) / 2 + rz * r * s * e]; });
}
/** Rounds a four-sided mesh (Catmull-Clark), then cuts it into triangles. */
function round(P: Float32Array, quads: ArrayLike<number>, times: number): Raw {
  const ren = new Map<number, number>(); let q = Uint32Array.from(quads, (v) => { let i = ren.get(v); if (i === undefined) ren.set(v, i = ren.size); return i; }), p = new Float32Array(ren.size * 3);
  for (const [v, i] of ren) p.set(P.subarray(v * 3, v * 3 + 3), i * 3);
  for (let t = 0; t < times; t++) {
    const nv = p.length / 3, nf = q.length / 4, edge = new Map<number, number>(), ev: number[] = [], fe = new Uint32Array(q.length);
    for (let f = 0; f < nf; f++) for (let k = 0; k < 4; k++) { const a = q[f * 4 + k], b = q[f * 4 + ((k + 1) & 3)], key = Math.min(a, b) * 4194304 + Math.max(a, b); let e = edge.get(key); if (e === undefined) { edge.set(key, e = ev.length / 2); ev.push(a, b); } fe[f * 4 + k] = e; }
    const ne = ev.length / 2, N = new Float32Array((nv + ne + nf) * 3), eo = nv * 3, fo = (nv + ne) * 3, sum = new Float32Array(nv * 3), val = new Uint8Array(nv);
    for (let f = 0; f < nf; f++) for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) N[fo + f * 3 + c] += p[q[f * 4 + k] * 3 + c] / 4;
    for (let f = 0; f < nf; f++) for (let k = 0; k < 4; k++) { const v = q[f * 4 + k]; val[v]++; for (let c = 0; c < 3; c++) { N[eo + fe[f * 4 + k] * 3 + c] += N[fo + f * 3 + c] / 4; sum[v * 3 + c] += N[fo + f * 3 + c]; } }
    for (let e = 0; e < ne; e++) for (let c = 0; c < 3; c++) { const a = ev[e * 2], b = ev[e * 2 + 1]; N[eo + e * 3 + c] += (p[a * 3 + c] + p[b * 3 + c]) / 4; sum[a * 3 + c] += p[b * 3 + c]; sum[b * 3 + c] += p[a * 3 + c]; }
    for (let v = 0; v < nv; v++) { const n = val[v]; for (let c = 0; c < 3; c++) N[v * 3 + c] = (sum[v * 3 + c] / n + (n - 2) * p[v * 3 + c]) / n; }
    const Q = new Uint32Array(nf * 16);
    for (let f = 0; f < nf; f++) for (let k = 0; k < 4; k++) Q.set([q[f * 4 + k], nv + fe[f * 4 + k], nv + ne + f, nv + fe[f * 4 + ((k + 3) & 3)]], f * 16 + k * 4);
    p = N; q = Q;
  }
  const idx = new Uint32Array(q.length / 4 * 6); for (let f = 0; f < q.length / 4; f++) { const [a, b, c, d] = [q[f * 4], q[f * 4 + 1], q[f * 4 + 2], q[f * 4 + 3]]; idx.set([a, b, c, a, c, d], f * 6); }
  return { pos: p, idx };
}
/** Raises carved hair from the scalp. Everything is measured in the head's own frame, so it follows the pose. */
function coiffure(m: Raw, hair: Hair, R: M3, c: V3, size: number) {
  const u = size / 2.2, pos = m.pos.slice(), inv = (v: V3): V3 => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
  const lift = hair === 'short' ? 0.085 : hair === 'waves' ? 0.2 : 0.14, seam = hair === 'short' ? 0.22 : 0.14, wob = (x: number, y: number) => Math.sin(x * 3.1 + y * 1.7) + Math.sin(x * 5.3 - y * 4.1 + 2) * 0.6;
  for (let i = 0; i < pos.length; i += 3) {
    const l = inv([pos[i] - c[0], pos[i + 1] - c[1], pos[i + 2] - c[2]]).map((x) => x / u) as V3; if (l[1] < -0.3 || l[1] > 3) continue;
    const q: V3 = [l[0], l[1] - 1.25, l[2] - 0.1], r = Math.hypot(...q), d = unit(q), az = Math.abs(Math.atan2(d[0], d[2])); if (r > 1.8) continue;
    const line = az < 1.25 ? 0.38 - 0.14 * ease(0.3, 1.25, az) : 0.24 - 1.05 * ease(1.5, 2.25, az), on = ease(line - 0.03, line + seam, d[1]); if (!on) continue;
    let lock: number;
    if (hair === 'short') { const g = Math.atan2(d[0], -d[2] - 0.55), f = Math.acos(Math.max(-1, Math.min(1, d[1] * 0.85 - d[2] * 0.5))); lock = Math.sin(g * 24 + wob(g * 2, f * 3) * 1.6) * Math.sin(f * 10 + wob(f * 2, g * 5) * 1.2) * 0.75; }
    else { // waves run back from a centre parting
      const back = Math.atan2(d[1] - 0.15, d[2]), side = Math.asin(Math.max(-1, Math.min(1, Math.abs(d[0])))), k = hair === 'waves' ? 1 : 0.45, sway = Math.sin(side * 13 + back * 2.5) * 0.17 * k; lock = Math.sin((back + sway) * 12) * 0.5 + Math.sin((back + sway) * 29 + side * 3) * 0.16 + Math.sin(side * 13 + back * 2.5) * 0.35 * k - 1.3 * ease(0.09, 0, side) * ease(-0.2, 0.3, d[1]);
    }
    const h = on * lift * (1 + lock * 0.45) * u, o = app(R, d); for (let k = 0; k < 3; k++) pos[i + k] += o[k] * h;
  }
  const more: Raw[] = [], put = (q: Raw): Raw => { const o = new Float32Array(q.pos.length); for (let i = 0; i < o.length; i += 3) { const v = app(R, [q.pos[i] * u, q.pos[i + 1] * u, q.pos[i + 2] * u]); o[i] = v[0] + c[0]; o[i + 1] = v[1] + c[1]; o[i + 2] = v[2] + c[2]; } return { pos: o, idx: q.idx }; };
  if (hair === 'bun') more.push(put(sheet(160, 81, (a, b) => { const t = b * Math.PI, g = a * Math.PI * 2, r = 0.5 * (1 + 0.05 * Math.sin(g * 5 + t * 6) + 0.02 * Math.sin(g * 17 + t * 14)); return [r * Math.sin(t) * Math.cos(g) + 1e-5 * a, 1.55 + r * Math.sin(t) * Math.sin(g) * 0.95, -1.28 - r * 0.8 * Math.cos(t)]; })));
  if (hair === 'long') more.push(put(sheet(320, 90, (a, b) => { // a mantle of hair that starts inside the skull and falls behind the ears
    const y = 1.9 - b * 3.3, half = 1.3 + 0.1 * Math.sin(b * 5), out = 0.92 + 0.34 * ease(0, 0.45, b) + 0.1 * ease(0.5, 1, b), back = a < 0.8, g = back ? Math.PI + (a / 0.8 - 0.5) * 2 * half : 0, w = back ? out * (1 + 0.035 * Math.sin(g * 14 + b * 9 + Math.sin(b * 11)) + 0.014 * Math.sin(g * 43 + b * 15)) : 0;
    const e = (s: number): V3 => [Math.sin(Math.PI + s * half) * out * 0.86, y, Math.cos(Math.PI + s * half) * out + 0.02]; if (back) return [Math.sin(g) * w * 0.86, y - 0.12 * Math.cos(g * 7) * ease(0.85, 1, b), Math.cos(g) * w + 0.02];
    const t = (a - 0.8) / 0.2, p = e(1), q = e(-1); return [p[0] + (q[0] - p[0]) * t, y, p[2] + (q[2] - p[2]) * t - 0.25 * Math.sin(t * Math.PI)]; })));
  return { skin: { pos, idx: m.idx }, more };
}
/** Turns the open skirt shape into a solid length of cloth with folds. */
function skirt(P: Float32Array, quads: ArrayLike<number>): Raw[] {
  const m = round(P, Array.from(quads), 0), count = new Map<number, number>(), N = 4194304; for (let i = 0; i < m.idx.length; i += 3) for (let k = 0; k < 3; k++) count.set(m.idx[i + k] * N + m.idx[i + ((k + 1) % 3)], 1);
  const next = new Map<number, number>(); for (const e of count.keys()) { const a = Math.floor(e / N), b = e % N; if (!count.has(b * N + a)) next.set(b, a); }
  const pos = Array.from(m.pos), idx = Array.from(m.idx);
  while (next.size) { const s = next.keys().next().value as number, ring = [s]; for (let v = next.get(s)!; v !== s; v = next.get(v)!) ring.push(v); const c = pos.length / 3, mid = [0, 0, 0]; for (const v of ring) for (let k = 0; k < 3; k++) mid[k] += pos[v * 3 + k] / ring.length; pos.push(...mid); ring.forEach((v, i) => { idx.push(c, v, ring[(i + 1) % ring.length]); next.delete(v); }); }
  return [{ pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }];
}
/** An eye with a carved iris and pupil, the way portrait sculptors cut them. */
function eyeball(P: Float32Array, quads: ArrayLike<number>, R: M3, side: number): Raw {
  const v = [...new Set(Array.from(quads))], lo = [9, 9, 9], hi = [-9, -9, -9]; for (const i of v) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i * 3 + k]); hi[k] = Math.max(hi[k], P[i * 3 + k]); }
  const c = lo.map((x, k) => (x + hi[k]) / 2), r = Math.min(...lo.map((x, k) => hi[k] - x)) / 2, turn = mul(R, spin([0, 1, 0], side));
  return sheet(96, 97, (u, t) => { const a = t * Math.PI, g = u * Math.PI * 2, s = Math.sin(a) + 1e-5, iris = Math.abs(a - 0.46), dip = 0.05 * ease(0.07, 0, iris) + 0.24 * ease(0.24, 0.14, a), q = r * 0.985 * (1 - dip), w = app(turn, [Math.cos(g) * s * q, Math.sin(g) * s * q, Math.cos(a) * q]); return [w[0] + c[0], w[1] + c[1], w[2] + c[2]]; });
}
