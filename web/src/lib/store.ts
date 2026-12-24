// Works kept on this device, in IndexedDB. A work is a small header followed by the mesh, compressed.
import { expand, squeeze } from '../engine/files';
import { PERSON, type Person } from '../engine/human';
import { LOOK, type Look } from '../engine/render';
export interface Work { id: string; name: string; updated: number; unit: number; look: Look; tris: number; height: number; thumb: Blob | null; person: Person | null }
export interface Solid { pos: Float32Array; idx: Uint32Array; mask: Float32Array }
let base: Promise<IDBDatabase> | null = null;
const open = () => base ??= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('sculpture', 1); r.onupgradeneeded = () => { r.result.createObjectStore('works', { keyPath: 'id' }); r.result.createObjectStore('solids'); }; r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); }; r.onerror = () => no(r.error); }).catch((e) => { base = null; throw e; });
const ask = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function change(f: (t: IDBTransaction) => void) { const t = (await open()).transaction(['works', 'solids'], 'readwrite'); f(t); await new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); }); }
export const list = async () => (await ask<Work[]>((await open()).transaction('works').objectStore('works').getAll())).sort((a, b) => b.updated - a.updated);
export const erase = (id: string) => change((t) => { t.objectStore('works').delete(id); t.objectStore('solids').delete(id); });
export const rename = async (w: Work) => change((t) => { t.objectStore('works').put(w); });
export async function put(w: Work, s: Solid) { const b = await pack(w, s); await change((t) => { t.objectStore('works').put(w); t.objectStore('solids').put(b, w.id); }); }
export async function get(id: string) { const b = await ask<Blob | undefined>((await open()).transaction('solids').objectStore('solids').get(id)); if (!b) throw new Error('That work is no longer on this device.'); return unpack(b); }

const MARK = 0x504c4353;
/** The same bytes serve the store and the .sculpture backup file. */
export async function pack(w: Work, s: Solid): Promise<Blob> {
  const head = new TextEncoder().encode(JSON.stringify({ name: w.name, unit: w.unit, look: w.look, person: w.person }).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)), pad = (4 - (head.length % 4)) % 4;
  const b = new Blob([Uint32Array.from([MARK, head.length + pad, s.pos.length, s.idx.length]), head, ' '.repeat(pad), s.pos as BlobPart, s.idx as BlobPart, Uint8Array.from(s.mask, (m) => Math.round(m * 255))]); return typeof CompressionStream === 'undefined' ? b : new Blob([await squeeze(b, 'gzip') as BlobPart]);
}
export async function unpack(b: Blob): Promise<{ name: string; unit: number; look: Look; person: Person | null; solid: Solid }> {
  const bad = new Error('That file is not a Sculpture work, or it is damaged.');
  try {
    let u = new Uint8Array(await b.arrayBuffer()); if (u[0] === 0x1f && u[1] === 0x8b) u = await expand(b) as Uint8Array<ArrayBuffer>;
    const [mark, h, p, i] = new Uint32Array(u.buffer, 0, 4), at = 16 + h; if (mark !== MARK || u.length !== at + p * 4 + i * 4 + p / 3) throw bad; const m = JSON.parse(new TextDecoder().decode(u.subarray(16, at)));
    const pos = new Float32Array(u.buffer.slice(at, at + p * 4)), idx = new Uint32Array(u.buffer.slice(at + p * 4, at + p * 4 + i * 4)); if (idx.some((x) => x >= p / 3) || pos.some((x) => !Number.isFinite(x)) || !(m.unit > 0)) throw bad;
    return { name: String(m.name ?? '').slice(0, 80), unit: m.unit, look: { ...LOOK, ...m.look, clip: null }, person: m.person ? { ...PERSON, ...m.person } : null, solid: { pos, idx, mask: Float32Array.from(u.subarray(at + p * 4 + i * 4), (x) => x / 255) } };
  } catch { throw bad; }
}
