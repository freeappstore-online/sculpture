// Holds the piece being worked on and turns pointer, pen and touch input into sculpting.
import { useSyncExternalStore } from 'react';
import { type Brush, copies, type Grain, overall, Stroke, type Tool } from '../engine/brush';
import { Camera } from '../engine/camera';
import type { Report } from '../engine/check';
import { PERSON, type Person } from '../engine/human';
import type { Done, Job } from '../engine/jobs';
import { type Delta, type Hit, Mesh, type V3 } from '../engine/mesh';
import { LOOK, type Look, Renderer } from '../engine/render';
import { type FormId, mergeAll, type Part, part } from '../engine/shapes';
import type { Op, Raw } from '../engine/voxel';
import * as store from './store';

export interface Placing { part: Part; op: Op; size: number; wide: number; tall: number; deep: number; turn: number; tilt: number; lean: number; sink: number; p: V3; n: V3 }
export interface Cut { kind: 'line' | 'lasso'; pts: [number, number][]; swap: boolean; done: boolean }
const small = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const LIMIT = small ? 900000 : 2500000, CAP = small ? 12e6 : 24e6, MEMORY = small ? 160e6 : 500e6;
export const DETAIL = [60000, 120000, 250000, 500000, 1000000, 2000000].filter((n) => n <= LIMIT);
type Past = Delta | { other: { pos: Float32Array; idx: Uint32Array; mask: Float32Array; unit: number }; bytes: number };
const weigh = (p: Past) => 'other' in p ? p.bytes : (p.vi.length * 9 + p.ti.length * 7) * 4;
const SIZES: Partial<Record<Tool, number>> = { move: 90, pull: 45, twist: 80, crease: 26, pinch: 34, detail: 60, mask: 50, texture: 70 }, FORCE: Partial<Record<Tool, number>> = { smooth: 0.5, move: 1, texture: 0.5, mask: 1, detail: 0.6 };

class Studio {
  mesh = new Mesh(new Float32Array(), new Uint32Array()); cam = new Camera(); gl: Renderer | null = null; box: HTMLElement | null = null;
  v = {
    id: '', name: '', unit: 100, look: { ...LOOK } as Look, tool: 'clay' as Tool, tuning: {} as Partial<Record<Tool, { size: number; strength: number }>>, mirror: true, turns: 1, detail: 0, steady: 0.25, invert: false, pressure: true, fingers: true, grain: 'hammered' as Grain, grainSize: 0.05,
    busy: '', undo: 0, redo: 0, tris: 0, size: [0, 0, 0] as number[], ready: false, trouble: '' as '' | 'webgl' | 'lost', saved: true, saving: false, unsaved: '', placing: null as Placing | null, cut: null as Cut | null, report: null as Report | null, person: { ...PERSON } as Person, photo: '' as string, photoAlpha: 0.4, masked: false, tip: '', figure: false, viewing: false,
  };
  /** Called when the on-screen ring should move. */
  ring: (r: { x: number; y: number; r: number; n: V3; on: boolean } | null) => void = () => {};
  say: (text: string, bad?: boolean) => void = () => {};
  private subs = new Set<() => void>(); private past: Past[] = []; private next: Past[] = []; private worker: Worker | null = null; private stop: ((e: Error) => void) | null = null;
  private frame = 0; private full = 0; private slow = 0; private timer = 0; private rev = 0; private kept = 0; private stroke: Stroke | null = null; private began = 0; private queue: [number, number, number][] = []; private held = new Map<number, { x: number; y: number; type: string }>(); private act: 'view' | 'pan' | 'sculpt' | 'wait' | 'place' | 'cut' | null = null; private pen = false; private keys = { shift: false, alt: false }; private tap: { n: number; t: number; far: number } | null = null; private lastTap = 0; private hover: [number, number] | null = null;

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  set(p: Partial<Studio['v']>) { this.v = { ...this.v, ...p }; this.subs.forEach((f) => f()); }
  get brush(): Brush { const { tool, tuning, steady, detail, grain, grainSize, pressure, invert } = this.v, t = tuning[tool]; return { tool, size: t?.size ?? SIZES[tool] ?? 46, strength: t?.strength ?? FORCE[tool] ?? 0.45, invert, steady: tool === 'move' || tool === 'twist' ? 0 : steady, detail, grain, grainSize: grainSize * this.high, pressure, limit: LIMIT }; }
  tune(p: Partial<{ size: number; strength: number }>) { const b = this.brush; this.set({ tuning: { ...this.v.tuning, [this.v.tool]: { size: b.size, strength: b.strength, ...p } } }); if (this.box && p.size) { const r = this.box.getBoundingClientRect(); this.ring({ x: r.width * (1 + this.cam.shiftX) / 2, y: r.height * (1 - this.cam.shiftY) / 2, r: p.size, n: [0, 0, 1], on: true }); } }
  look(p: Partial<Look>) { this.set({ look: { ...this.v.look, ...p } }); this.touch(); this.draw(); }
  get high() { const { min, max } = this.mesh.bounds(); return max[1] - min[1] || 1; }

  // ── Screen ──
  attach(canvas: HTMLCanvasElement, box: HTMLElement) {
    this.box = box;
    try { this.gl = new Renderer(canvas); } catch (e) { this.set({ trouble: 'webgl' }); if ((e as Error).message !== 'webgl') console.error(e); return () => {}; }
    if (this.v.report) this.set({ report: null }); if (this.mesh.nt) { this.mesh.allDirty = true; this.gl.upload(this.mesh); this.gl.bounds = this.mesh.bounds(); }
    const lost = () => this.set({ trouble: 'lost' }), back = () => { try { this.gl = new Renderer(canvas); this.mesh.allDirty = true; this.set({ trouble: '' }); this.refresh(); } catch { this.set({ trouble: 'webgl' }); } };
    canvas.addEventListener('webglcontextlost', lost); canvas.addEventListener('webglcontextrestored', back); const seen = new ResizeObserver(() => this.resize()); seen.observe(box); this.resize();
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => { box.addEventListener(k, f, { passive: false }); return () => box.removeEventListener(k, f); };
    const off = [on('pointerdown', (e) => this.down(e)), on('pointermove', (e) => this.move(e)), on('pointerup', (e) => this.up(e)), on('pointercancel', (e) => this.up(e)), on('pointerleave', () => { this.hover = null; if (!this.stroke) this.ring(null); }), on('contextmenu', (e) => e.preventDefault()), on('wheel', (e) => { e.preventDefault(); this.framed = false; const [x, y] = this.at(e); if (e.shiftKey) this.cam.pan(-e.deltaX || -e.deltaY, 0); else this.cam.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), x, y); this.draw(true); this.point(x, y); })];
    const key = (e: KeyboardEvent) => { this.keys = { shift: e.shiftKey, alt: e.altKey || e.ctrlKey }; }; addEventListener('keydown', key); addEventListener('keyup', key);
    return () => { off.forEach((f) => f()); removeEventListener('keydown', key); removeEventListener('keyup', key); canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', back); seen.disconnect(); cancelAnimationFrame(this.frame); this.frame = 0; };
  }
  /** True until the person moves or zooms the view, so the piece stays in frame when the screen changes. */
  private framed = true;
  private resize() { const b = this.box, g = this.gl; if (!b || !g || !b.clientWidth || !b.clientHeight) return; const d = Math.min(devicePixelRatio || 1, small ? 2 : 2); const first = this.cam.w === 1, was = Math.min(1, this.cam.w / this.cam.ht); this.cam.w = b.clientWidth; this.cam.ht = b.clientHeight; if (!first) this.cam.h *= was / Math.min(1, this.cam.w / this.cam.ht); g.canvas.width = Math.round(b.clientWidth * d); g.canvas.height = Math.round(b.clientHeight * d); if (first || this.framed) this.frameAll(); this.paint(false); }
  frameAll(yaw?: number, pitch?: number) { if (!this.mesh.nt) return; if (yaw !== undefined) this.cam.yaw = yaw; if (pitch !== undefined) this.cam.pitch = pitch; const { min, max } = this.mesh.bounds(); this.framed = true; this.cam.fit(min, max, 0.84, 0.86); this.draw(); }
  /** Moves the piece into the part of the view that a panel leaves free. */
  shade(e: Element | null) {
    const b = this.box, c = this.cam; if (!b) return; const r = b.getBoundingClientRect(), q = e?.getBoundingClientRect(), side = !!q && q.left > r.left + 40; let x = 0, y = 0;
    if (q && side) x = Math.min(0.7, Math.max(0, (r.right - q.left) / r.width)); else if (q) y = Math.min(0.7, Math.max(0, (r.bottom - q.top) / r.height));
    if (c.shiftX === -x && c.shiftY === y) return; c.shiftX = -x; c.shiftY = y; if (this.framed) this.frameAll(); else this.draw();
  }
  draw(moving = false) { if (moving && this.slow > 28) this.full = performance.now() + 140; if (!this.frame && this.gl) this.frame = requestAnimationFrame(() => { this.frame = 0; this.step(); }); }
  private step() {
    if (this.queue.length && this.stroke) { const t = performance.now(); for (const [x, y, p] of this.queue) this.stroke.move(x, y, p); this.queue = []; const s = this.stroke; this.gl!.upload(this.mesh); this.gl!.bounds = this.mesh.bounds(); if (s.hit) { const [x, y] = this.hover ?? [0, 0]; this.ring({ x, y, r: this.brush.size, n: this.lean(s.hit.n), on: true }); } this.slow = Math.max(this.slow * 0.9, performance.now() - t); if (this.slow > 28) this.full = performance.now() + 140; }
    const fast = performance.now() < this.full; this.paint(fast); if (fast) { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.draw(), 150); }
  }
  private paint(fast: boolean) { if (!this.gl) return; const t = performance.now(); this.gl.draw(this.cam, this.v.look, fast); if (!fast) { this.gl.gl.finish(); this.slow = this.slow * 0.7 + (performance.now() - t) * 0.3; } }
  private lean(n: V3): V3 { const { right, up, back } = this.cam.axes, d = (a: V3) => a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; return [d(right), d(up), d(back)]; }
  /** Shows the piece after a change to its mesh. */
  private refresh() { if (!this.gl) return; this.gl.upload(this.mesh); this.gl.bounds = this.mesh.bounds(); this.measure(); this.draw(); }
  private measure() { const { min, max } = this.mesh.bounds(); this.set({ tris: this.mesh.nt, size: max.map((x, k) => (x - min[k]) * this.v.unit), undo: this.past.length, redo: this.next.length }); }

  // ── Pointers ──
  private at(e: { clientX: number; clientY: number }): [number, number] { const r = this.box!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  private hit(x: number, y: number): Hit | null { const { o, d } = this.cam.ray(x, y); return this.mesh.ray(o, d); }
  private point(x: number, y: number) { this.hover = [x, y]; if (this.v.viewing) { this.ring(null); return; } if (this.v.placing || this.v.cut || this.v.busy) return; const h = this.hit(x, y); this.ring(h ? { x, y, r: this.brush.size, n: this.lean(h.n), on: true } : { x, y, r: 5, n: [0, 0, 1], on: false }); }
  private down(e: PointerEvent) {
    if (this.v.busy || !this.mesh.nt || (e.target as HTMLElement).closest('[data-panel]')) return; e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.();
    const [x, y] = this.at(e); if (e.pointerType === 'pen' && !this.pen) { this.pen = true; this.set({ fingers: false }); }
    if (e.pointerType === 'touch' && this.stroke && [...this.held.values()].some((h) => h.type === 'pen')) return; // a resting palm
    this.box!.setPointerCapture(e.pointerId); this.held.set(e.pointerId, { x, y, type: e.pointerType }); this.keys = { shift: e.shiftKey, alt: e.altKey || e.ctrlKey };
    if (this.held.size > 1) { if (e.pointerType === 'touch') this.tap = { n: this.held.size, t: this.held.size === 2 ? performance.now() : this.tap?.t ?? 0, far: this.tap?.far ?? 0 }; if (this.act === 'sculpt') this.end(performance.now() - this.began < 250); if (this.act === 'cut') this.set({ cut: { ...this.v.cut!, pts: [], done: false } }); this.act = 'view'; this.ring(null); return; }
    if (e.pointerType === 'mouse' && e.button) { this.act = e.button === 1 || e.shiftKey ? 'pan' : 'view'; return; }
    if (this.v.cut) { this.act = 'cut'; this.set({ cut: { ...this.v.cut, pts: [[x, y]], done: false } }); return; }
    if (this.v.placing) { this.act = this.over(x, y) ? 'place' : this.hit(x, y) ? 'place' : 'view'; if (this.act === 'place') this.drag(x, y); return; }
    if (this.v.viewing || (e.pointerType === 'touch' && !this.v.fingers)) { this.act = 'view'; return; }
    if (!this.hit(x, y)) { this.act = 'view'; const t = performance.now(); if (t - this.lastTap < 320) this.frameAll(); this.lastTap = t; this.ring(null); return; }
    this.hover = [x, y]; if (e.pointerType === 'touch') { this.act = 'wait'; this.began = performance.now(); window.setTimeout(() => { if (this.act === 'wait' && this.held.has(e.pointerId)) this.start(x, y, 0.5); }, 110); } else this.start(x, y, this.press(e));
  }
  private press(e: PointerEvent) { return this.v.pressure && e.pointerType === 'pen' ? Math.max(0.05, e.pressure) : 0.5; }
  private start(x: number, y: number, press: number) {
    const b = this.brush; if (this.keys.shift && b.tool !== 'mask') { b.tool = 'smooth'; b.strength = Math.max(0.4, b.strength); } if (this.keys.alt) b.invert = !b.invert;
    if (this.gl?.heat) { this.gl.heat = null; this.mesh.allDirty = true; this.set({ report: null }); }
    const s = new Stroke(this.mesh, b, copies(this.v.mirror, this.v.turns), this.cam.view()); if (!s.begin(x, y, press)) { this.act = 'view'; return; } this.stroke = s; this.act = 'sculpt'; this.began = performance.now(); this.queue = [[x, y, press]]; this.draw(true); if (this.v.tip) this.set({ tip: '' });
  }
  private move(e: PointerEvent) {
    const [x, y] = this.at(e), h = this.held.get(e.pointerId); if (!h) { if (e.pointerType !== 'touch' && !(e.target as HTMLElement).closest('[data-panel]')) this.point(x, y); else this.ring(null); return; } e.preventDefault();
    if (this.held.size > 1) {
      if (this.tap) this.tap.far += Math.hypot(x - h.x, y - h.y);
      const o = [...this.held.entries()].find(([k]) => k !== e.pointerId)![1], d0 = Math.hypot(h.x - o.x, h.y - o.y), d1 = Math.hypot(x - o.x, y - o.y); this.framed = false; this.cam.pan((x - h.x) / 2, (y - h.y) / 2); if (d0 > 12 && d1 > 12) this.cam.zoom(d1 / d0, (x + o.x) / 2, (y + o.y) / 2); h.x = x; h.y = y; this.draw(true); return;
    }
    const dx = x - h.x, dy = y - h.y;
    if (this.act === 'wait') { if (Math.hypot(dx, dy) < 5) return; this.start(h.x, h.y, 0.5); }
    if (this.act === 'sculpt') { this.hover = [x, y]; const l = e.getCoalescedEvents?.() ?? []; for (const q of l.length ? l : [e]) { const [a, b] = this.at(q); this.queue.push([a, b, this.press(q)]); } this.draw(true); return; }
    if (this.act === 'cut') { const c = this.v.cut!; const l = c.pts[c.pts.length - 1]; if (c.kind === 'line') this.set({ cut: { ...c, pts: [c.pts[0], [x, y]] } }); else if (!l || Math.hypot(l[0] - x, l[1] - y) > 5) this.set({ cut: { ...c, pts: [...c.pts, [x, y]] } }); return; }
    h.x = x; h.y = y; if (this.act === 'place') { this.drag(x, y); return; }
    if (this.act === 'view') this.cam.orbit(dx, dy); else if (this.act === 'pan') { this.framed = false; this.cam.pan(dx, dy); } this.draw(true);
  }
  private up(e: PointerEvent) {
    const h = this.held.get(e.pointerId); if (!h) return; this.held.delete(e.pointerId);
    if (this.act === 'wait') { this.start(h.x, h.y, 0.5); } if (this.act === 'sculpt') this.end(e.type === 'pointercancel' && performance.now() - this.began < 250);
    if (this.act === 'cut') { const c = this.v.cut!, ok = c.kind === 'line' ? c.pts.length > 1 && Math.hypot(c.pts[1][0] - c.pts[0][0], c.pts[1][1] - c.pts[0][1]) > 20 : c.pts.length > 7; this.set({ cut: { ...c, pts: ok ? c.pts : [], done: ok } }); }
    // Two fingers tapped together undo, three redo, as in other sculpting and drawing apps.
    if (!this.held.size && this.tap) { const { n, t, far } = this.tap; this.tap = null; if (e.type === 'pointerup' && far < 12 && performance.now() - t < 300 && !this.v.cut && !this.v.placing) { if (n === 2) this.undo(); else if (n === 3) this.redo(); } }
    if (!this.held.size) { this.act = null; if (e.pointerType === 'touch') this.ring(null); this.draw(); } else this.act = 'view';
  }
  private end(drop: boolean) {
    const s = this.stroke; if (!s) return; for (const [x, y, p] of this.queue) s.move(x, y, p); this.queue = []; if (!drop) s.settle(0.5); this.stroke = null; const d = this.mesh.end(); this.act = null;
    if (d) { if (drop) this.mesh.apply(d, true); else this.push(d); } this.refresh(); if (d && !drop) { this.touch(); if (this.v.tool === 'mask') this.set({ masked: true }); }
  }

  // ── History ──
  private push(p: Past) { this.past.push(p); this.next = []; let sum = 0; for (let i = this.past.length - 1; i >= 0; i--) { sum += weigh(this.past[i]); if (sum > MEMORY && i < this.past.length - 1) { this.past.splice(0, i + 1); break; } } }
  private snap() { const d = this.mesh.data(); return { ...d, mask: this.mesh.mask.slice(0, this.mesh.nv), unit: this.v.unit }; }
  private swap(p: Past, back: boolean) { if ('other' in p) { const now = this.snap(); this.load(p.other); p.other = now; } else this.mesh.apply(p, back); }
  private load(s: { pos: Float32Array; idx: Uint32Array; mask?: Float32Array; unit?: number }) { this.mesh = new Mesh(s.pos, s.idx, s.mask); this.mesh.allDirty = true; if (s.unit) this.set({ unit: s.unit }); }
  private clearHeat() { if (this.gl?.heat) { this.gl.heat = null; this.mesh.allDirty = true; } if (this.v.report) this.set({ report: null }); }
  undo() { if (this.stroke || this.v.busy) return; const p = this.past.pop(); if (!p) return; this.clearHeat(); this.swap(p, true); this.next.push(p); this.refresh(); this.touch(); }
  redo() { if (this.stroke || this.v.busy) return; const p = this.next.pop(); if (!p) return; this.clearHeat(); this.swap(p, false); this.past.push(p); this.refresh(); this.touch(); }
  /** Puts a new mesh in place of the old one, as one step that can be undone. */
  private replace(r: Raw, unit = this.v.unit) { const old = this.snap(); if (old.idx.length) this.push({ other: old, bytes: old.pos.byteLength * 1.4 + old.idx.byteLength }); this.clearHeat(); this.load({ ...r, unit }); this.set({ masked: false }); this.refresh(); this.touch(); }

  // ── Slow work ──
  private run(busy: string, j: Job): Promise<Done> {
    if (this.v.busy) return Promise.reject(new Error('Still working on the last change.')); this.set({ busy });
    return new Promise<Done>((ok, no) => {
      this.stop = no; try { this.worker ??= new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' }); } catch (e) { no(e); return; } const w = this.worker, send: Transferable[] = []; for (const k of ['a', 'b'] as const) { const m = (j as Record<string, unknown>)[k] as Raw | null | undefined; if (m) send.push(m.pos.buffer, m.idx.buffer); }
      w.onmessage = (e: MessageEvent<Done & { error?: string }>) => e.data.error ? no(new Error(e.data.error)) : ok(e.data); w.onerror = (e) => { e.preventDefault(); this.worker?.terminate(); this.worker = null; no(new Error('That change could not be finished on this device.')); }; w.postMessage(j, send);
    }).finally(() => { this.stop = null; this.set({ busy: '' }); });
  }
  cancel() { const s = this.stop; if (!s) return; this.worker?.terminate(); this.worker = null; s(new Error('')); }
  private async change(busy: string, j: Job) { try { const r = await this.run(busy, j); if (r.raw) this.replace(r.raw); return true; } catch (e) { if ((e as Error).message) this.say((e as Error).message, true); return false; } }
  private target(least = 0) { return Math.min(LIMIT * 0.8, Math.max(this.mesh.nt, least, 40000)); }

  async create(what: { person: Person } | { form: FormId }, name: string, target: number, tip = '') {
    try { const r = await this.run('person' in what ? 'Shaping the figure' : 'Preparing the form', 'person' in what ? { do: 'person', person: what.person, target, cap: CAP } : { do: 'form', id: what.form, target, cap: CAP }); if (!r.raw) return false; await this.flush(); const { max, min } = new Mesh(r.raw.pos, r.raw.idx).bounds(); this.fresh(name, { ...r.raw }, 150 / (max[1] - min[1])); if ('person' in what) this.set({ person: what.person, figure: true }); this.set({ mirror: true, turns: 1, tip }); return true; } catch (e) { if ((e as Error).message) this.say((e as Error).message, true); return false; }
  }
  /** Shapes the figure again with other settings, as a step in the same work. */
  async reshape(person: Person) { const unit = this.v.unit, h = this.high * unit; try { const r = await this.run('Shaping the figure', { do: 'person', person, target: this.target(), cap: CAP }); if (r.raw) { let lo = Infinity, hi = -Infinity; for (let i = 1; i < r.raw.pos.length; i += 3) { lo = Math.min(lo, r.raw.pos[i]); hi = Math.max(hi, r.raw.pos[i]); } this.replace(r.raw, h / (hi - lo)); this.set({ person }); this.frameAll(); } } catch (e) { if ((e as Error).message) this.say((e as Error).message, true); } }
  private fresh(name: string, s: { pos: Float32Array; idx: Uint32Array; mask?: Float32Array }, unit: number, look = this.v.look, id: string = crypto.randomUUID?.() ?? `w${Date.now()}`, dirty = true) { this.past = []; this.next = []; if (this.gl) this.gl.heat = null; this.load({ ...s, unit }); this.set({ id, name, look: { ...look, clip: null }, placing: null, cut: null, report: null, masked: !!s.mask?.some((m) => m > 0.01), photo: '', ready: true, tip: '', figure: false }); this.gl?.setGhost(null); this.refresh(); this.frameAll(-0.45, 0.08); if (dirty) this.touch(); else { this.rev = this.kept = 0; this.set({ saved: true }); } }
  async file(f: File) {
    if (/\.sculpture$/i.test(f.name)) { this.set({ busy: 'Opening the file' }); try { const w = await store.unpack(f); await this.flush(); this.fresh(w.name || f.name.replace(/\.\w+$/, ''), w.solid, w.unit, w.look); return true; } catch (e) { this.say((e as Error).message, true); return false; } finally { this.set({ busy: '' }); } }
    try { this.set({ busy: 'Reading the file' }); const { read } = await import('../engine/files'); await new Promise((r) => setTimeout(r, 30)); const { raw } = await read(f); this.set({ busy: '' }); const { min, max } = new Mesh(raw.pos, raw.idx).bounds(), h = max[1] - min[1], k = 2 / h; for (let i = 0; i < raw.pos.length; i++) raw.pos[i] = (raw.pos[i] - (i % 3 === 1 ? min[1] : (min[i % 3] + max[i % 3]) / 2)) * k; const r = await this.run('Sealing the model', { do: 'solid', a: raw, b: null, op: 'join', target: Math.min(LIMIT * 0.6, Math.max(120000, raw.idx.length / 3)), cap: CAP }); await this.flush(); this.fresh(f.name.replace(/\.\w+$/, ''), r.raw!, h / 2); return true; } catch (e) { if ((e as Error).message) this.say((e as Error).message, true); return false; } finally { this.set({ busy: '' }); }
  }
  whole(what: 'smooth' | 'inflate' | 'deflate' | 'texture', amount: number) { if (this.v.busy) return; this.clearHeat(); const d = overall(this.mesh, what, amount, this.v.grain, what === 'texture' ? this.brush.grainSize : this.high * 0.05); if (d) this.push(d); this.refresh(); this.touch(); }
  mask(how: 'clear' | 'swap' | 'soften') { const m = this.mesh; m.begin(); for (let v = 0; v < m.nv; v++) m.touch(v); const o = Float32Array.from({ length: m.nv }, (_, v) => how === 'clear' ? 0 : how === 'swap' ? 1 - m.mask[v] : m.maskRing(v)); m.mask.set(o); m.allDirty = true; const d = m.end(); if (d) this.push(d); this.set({ masked: o.some((x) => x > 0.01) }); this.refresh(); this.touch(); }
  remesh(target: number) { return this.change('Laying a fresh surface', { do: 'solid', a: this.mesh.data(), b: null, op: 'join', target, cap: CAP }); }
  mirrored(side: number) { return this.change('Mirroring', { do: 'mirror', a: this.mesh.data(), side, target: this.target(), cap: CAP }); }
  hollow(wall: number, hole: number) { const u = this.v.unit; return this.change('Hollowing', { do: 'hollow', a: this.mesh.data(), wall: wall / u, hole: hole / u, target: Math.min(LIMIT, this.mesh.nt * 1.6), cap: CAP }); }
  async flatBase(mm: number) { const { slab } = await import('../engine/jobs'), { min, max } = this.mesh.bounds(), y = min[1] + mm / this.v.unit, w = Math.max(max[0] - min[0], max[2] - min[2]) * 2, c = [(min[0] + max[0]) / 2, 0, (min[2] + max[2]) / 2]; return this.change('Cutting a flat base', { do: 'solid', a: this.mesh.data(), b: slab([c[0] - w, min[1] - w, c[2] - w], [c[0] + w, y, c[2] + w]), op: 'cut', target: this.target(), cap: CAP }); }
  async stand(kind: 'round' | 'square' | 'column' | 'socle') { const { plinth, move } = await import('../engine/shapes'), { min, max } = this.mesh.bounds(), low: number[] = []; const p = this.mesh.pos, top = min[1] + (max[1] - min[1]) * 0.06; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < this.mesh.nv * 3; i += 3) if (p[i + 1] < top) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]); } low.push(x0, x1, z0, z1); const w = Math.max(x1 - x0, z1 - z0, (max[1] - min[1]) * 0.16) * 1.15, b = plinth(kind, w); if (!b) return false; const unit = this.v.unit, ok = await this.change('Adding the base', { do: 'solid', a: this.mesh.data(), b: move(b, (x0 + x1) / 2, min[1] + (max[1] - min[1]) * 0.012, (z0 + z1) / 2), op: 'join', target: this.target(), cap: CAP }); if (ok) { this.set({ unit }); this.frameAll(); } return ok; }
  async check(wall: number) { try { const r = await this.run('Checking the piece', { do: 'check', a: this.mesh.data(), mm: this.v.unit, wall }); if (r.report) { if (this.gl) this.gl.heat = r.report.heat; this.mesh.allDirty = true; this.gl?.upload(this.mesh); this.set({ report: r.report }); this.draw(); } } catch (e) { if ((e as Error).message) this.say((e as Error).message, true); } }
  setHeight(mm: number) { if (!(mm > 0)) return; this.clearHeat(); this.set({ unit: mm / this.high }); this.measure(); this.draw(); this.touch(); }

  // ── Adding a form ──
  place(p: Part | null) { this.set({ cut: null }); if (!p) { this.set({ placing: null }); this.gl?.setGhost(null); this.draw(); return; } const old = this.v.placing, { min, max } = this.mesh.bounds(); let at = old?.p, n = old?.n; if (!at || !n) { const c = this.cam.project([(min[0] + max[0]) / 2, min[1] + (max[1] - min[1]) * 0.6, (min[2] + max[2]) / 2]), h = this.hit(...c); at = h?.p ?? [(min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2]; n = h?.n ?? [0, 1, 0]; } this.placed({ op: 'join', size: 0.22, wide: 1, tall: 1, deep: 1, turn: 0, tilt: 0, lean: 0, sink: 0, ...old, part: p, p: at, n }); this.ring(null); }
  placed(p: Partial<Placing>) { const q = { ...this.v.placing!, ...p }; this.set({ placing: q }); const g = this.ghost(q), m = new Mesh(g.pos, g.idx); this.gl?.setGhost({ pos: m.pos, nrm: m.nrm, idx: m.idx }); if (this.gl) this.gl.ghost.cut = q.op !== 'join'; this.draw(true); }
  private ghost(q: Placing): Raw {
    const a = part(q.part), s = q.size * this.high, l = (v: V3): V3 => { const k = Math.hypot(...v) || 1; return [v[0] / k, v[1] / k, v[2] / k]; }, X = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], up = l(q.n), side = l(X(Math.abs(up[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], up)), fwd = X(side, up), r = (d: number) => d * Math.PI / 180, [ct, st, cl, sl, cu, su] = [Math.cos(r(q.tilt)), Math.sin(r(q.tilt)), Math.cos(r(q.lean)), Math.sin(r(q.lean)), Math.cos(r(q.turn)), Math.sin(r(q.turn))];
    const o = new Float32Array(a.pos.length); for (let i = 0; i < o.length; i += 3) { let x = a.pos[i] * q.wide, y = a.pos[i + 1] * q.tall, z = a.pos[i + 2] * q.deep; [x, z] = [x * cu + z * su, z * cu - x * su]; [y, z] = [y * ct - z * st, z * ct + y * st]; [x, y] = [x * cl - y * sl, y * cl + x * sl]; y += q.sink * 0.5; for (let k = 0; k < 3; k++) o[i + k] = q.p[k] + (side[k] * x + up[k] * y + fwd[k] * z) * s; }
    const one = { pos: o, idx: a.idx }; return q.op === 'common' ? one : mergeAll(copies(this.v.mirror && Math.abs(q.p[0]) > 0.004 * this.high, this.v.turns).map((c) => ({ pos: one.pos.map((_, i) => { const b = i - (i % 3), x = one.pos[b] * c.m, z = one.pos[b + 2]; return i % 3 === 0 ? c.c * x - c.s * z : i % 3 === 1 ? one.pos[i] : c.s * x + c.c * z; }), idx: c.m > 0 ? one.idx : one.idx.map((_, i) => one.idx[i - (i % 3) + [0, 2, 1][i % 3]]) })));
  }
  private over(x: number, y: number) { const g = this.ghost(this.v.placing!), { o, d } = this.cam.ray(x, y); return !!new Mesh(g.pos, g.idx).ray(o, d); }
  private drag(x: number, y: number) { const h = this.hit(x, y); if (h) { this.placed({ p: h.p, n: h.n }); return; } const { o, d } = this.cam.ray(x, y), p = this.v.placing!.p, b = this.cam.axes.back, t = ((p[0] - o[0]) * b[0] + (p[1] - o[1]) * b[1] + (p[2] - o[2]) * b[2]) / (d[0] * b[0] + d[1] * b[1] + d[2] * b[2]); this.placed({ p: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] }); }
  async setInPlace() { const q = this.v.placing; if (!q) return; const ok = await this.change(q.op === 'join' ? 'Joining the form' : 'Carving', { do: 'solid', a: this.mesh.data(), b: this.ghost(q), op: q.op, target: this.target(), cap: CAP }); if (ok) this.place(null); }

  // ── Cutting ──
  cutting(kind: Cut['kind'] | null) { this.place(null); this.set({ cut: kind ? { kind, pts: [], swap: false, done: false } : null }); this.ring(null); }
  /** The part of the screen that will be cut away. */
  area(c: Cut): [number, number][] { if (c.kind === 'lasso' || c.pts.length < 2) return c.pts; const [[x0, y0], [x1, y1]] = c.pts, l = Math.hypot(x1 - x0, y1 - y0) || 1, far = 4000, s = c.swap ? -1 : 1, u = [(x1 - x0) / l, (y1 - y0) / l], n = [-u[1] * s, u[0] * s]; return [[x0 - u[0] * far, y0 - u[1] * far], [x1 + u[0] * far, y1 + u[1] * far], [x1 + u[0] * far + n[0] * far, y1 + u[1] * far + n[1] * far], [x0 - u[0] * far + n[0] * far, y0 - u[1] * far + n[1] * far]]; }
  async cutNow() {
    const c = this.v.cut; if (!c?.done) return; let p = this.area(c); let a = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }); if (a > 0) p = p.slice().reverse(); // anticlockwise as seen on screen
    const n = p.length, b = this.cam.axes.back, { min, max } = this.mesh.bounds(), mid = min.map((x, k) => (x + max[k]) / 2), size = Math.hypot(...min.map((x, k) => max[k] - x)), e = this.cam.eye, to = (e[0] - mid[0]) * b[0] + (e[1] - mid[1]) * b[1] + (e[2] - mid[2]) * b[2], near = this.cam.flat ? to - size : Math.max(to - size, to * 0.02), far = to + size, pos: number[] = [], idx: number[] = [];
    for (const t of [near, far]) { const m = [0, 0, 0]; for (const [x, y] of p) { const { o, d } = this.cam.ray(x, y), k = ((o[0] - e[0]) * b[0] + (o[1] - e[1]) * b[1] + (o[2] - e[2]) * b[2] + t) / -(d[0] * b[0] + d[1] * b[1] + d[2] * b[2]); for (let q = 0; q < 3; q++) { const v = o[q] + d[q] * k; pos.push(v); m[q] += v / n; } } pos.push(...m); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, B = n + 1; idx.push(i, j, n, B + j, B + i, B + n, i, B + i, B + j, i, B + j, j); }
    const ok = await this.change('Cutting', { do: 'solid', a: this.mesh.data(), b: { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }, op: c.kind === 'lasso' && c.swap ? 'common' : 'cut', target: this.target(), cap: CAP }); if (ok) this.cutting(null);
  }

  // ── Pictures and saving ──
  picture(w: number, h: number, look = this.v.look, fit = false) { if (!this.gl) return null; const c = Object.assign(new Camera(), this.cam, { at: [...this.cam.at], w, ht: h, shiftX: 0, shiftY: 0 }); if (fit) { const { min, max } = this.mesh.bounds(); c.fit(min, max, 0.84, 0.84); } const p = this.gl.shot(c, look, w, h); this.draw(); return p; }
  private touch() { this.rev++; this.set({ saved: false }); clearTimeout(this.full2); this.full2 = window.setTimeout(() => void this.flush(), 2500); }
  private full2 = 0; private flushing: Promise<void> | null = null;
  async flush(): Promise<void> {
    clearTimeout(this.full2); if (this.flushing) await this.flushing; if (!this.v.id || this.rev === this.kept || !this.mesh.nt) return; if (this.stroke) { this.touch(); return; } const rev = this.rev, id = this.v.id;
    this.flushing = (async () => { this.set({ saving: true }); try { const c = this.picture(320, 320, { ...this.v.look, clip: null }, true), thumb = c ? await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.86)) : null, d = this.snap(); await store.put(this.work(thumb), d); if (this.v.id === id) this.kept = rev; try { localStorage.setItem('sculpture:last', id); } catch { /* private mode */ } this.set({ unsaved: '', saved: this.v.id !== id || this.rev === rev }); } catch (e) { console.error(e); this.set({ unsaved: (e as Error)?.name === 'QuotaExceededError' ? 'There is no room left on this device, so this work is not being saved. Export a backup or delete an old work.' : 'This browser is not letting the app save, so export a backup before you leave.' }); } finally { this.set({ saving: false }); } })();
    await this.flushing; this.flushing = null;
  }
  work(thumb: Blob | null): store.Work { const { id, name, unit, look } = this.v; return { id, name, updated: Date.now(), unit, look, tris: this.mesh.nt, height: this.high * unit, thumb, person: this.v.figure ? this.v.person : null }; }
  solid() { return this.snap(); }
  async open(id: string) { await this.flush(); this.set({ busy: 'Opening' }); try { const w = await store.get(id); this.fresh(w.name, w.solid, w.unit, w.look, id, false); if (w.person) this.set({ person: w.person, figure: true }); try { localStorage.setItem('sculpture:last', id); } catch { /* private mode */ } return true; } catch (e) { this.say((e as Error).message, true); return false; } finally { this.set({ busy: '' }); } }
  async copy() { await this.flush(); this.set({ id: crypto.randomUUID?.() ?? `w${Date.now()}`, name: `${this.v.name} copy` }); this.rev++; await this.flush(); }
  rename(name: string) { this.set({ name }); this.touch(); }
  forget() { this.set({ id: '', ready: false }); this.rev = this.kept = 0; try { localStorage.removeItem('sculpture:last'); } catch { /* private mode */ } }
  private begun = false;
  async begin() {
    if (this.begun || this.v.ready) return; this.begun = true; try { await this.first(); } finally { this.begun = false; }
  }
  private async first() {
    let last = ''; try { last = localStorage.getItem('sculpture:last') ?? ''; const p = JSON.parse(localStorage.getItem('sculpture:tools') ?? 'null'); if (p) this.set(p); } catch { /* private mode */ }
    if (last) try { const w = await store.get(last); this.fresh(w.name, w.solid, w.unit, w.look, last, false); if (w.person) this.set({ person: w.person, figure: true }); return; } catch { /* gone: start afresh */ }
    if (this.v.ready) return; const ok = await this.create({ person: PERSON }, 'First bust', 250000, 'Draw on the bust to add clay. Drag beside it to turn it.'); if (!ok && !this.v.ready) await this.create({ form: 'ball' }, 'First piece', 120000, 'Draw on the ball to add clay. Drag beside it to turn it.');
  }
  keepTools() { const { tool, tuning, detail, steady, pressure, fingers, grain, grainSize } = this.v; try { localStorage.setItem('sculpture:tools', JSON.stringify({ tool, tuning, detail, steady, pressure, fingers, grain, grainSize })); } catch { /* private mode */ } }
}
export const studio = new Studio();
export const useStudio = () => useSyncExternalStore(studio.subscribe, () => studio.v);
