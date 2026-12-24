// Turns the current piece into files. The writers load only when they are needed.
import { MATERIALS } from '../engine/looks';
import { slug } from './words';
import { studio } from './studio';
export type Kind = 'stl' | '3mf' | 'obj' | 'glb' | 'png' | 'backup' | 'plan' | 'cuts';
export async function deliver(kind: Kind, share: boolean, plan: { paper: 'A4' | 'Letter'; views: boolean; layers: boolean; sheet: number }) {
  if (studio.v.busy) return; studio.set({ busy: kind === 'plan' ? 'Drawing the plans' : 'Preparing the file' });
  try {
    await new Promise((r) => setTimeout(r, 40)); const { name, unit, look } = studio.v, f = await import('../engine/files'), raw = studio.mesh.data(), m = MATERIALS[look.material], base = slug(name); let blob: Blob, ext: string = kind, note = '';
    if (kind === 'png') { const box = studio.box!, k = 2400 / Math.max(box.clientWidth, box.clientHeight), c = studio.picture(Math.round(box.clientWidth * k), Math.round(box.clientHeight * k)); if (!c) throw new Error('The picture could not be made.'); blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('The picture could not be made.')), 'image/png')); }
    else if (kind === 'backup') { blob = await (await import('./store')).pack(studio.work(null), studio.solid()); ext = 'sculpture'; }
    else if (kind === 'plan' || kind === 'cuts') { const p = await import('../engine/plan'), o = { name, mm: unit, ...plan }; blob = kind === 'plan' ? await p.drawings(studio.gl!, raw, o) : await p.cutfiles(raw, o); ext = kind === 'plan' ? 'pdf' : 'zip'; }
    else if (kind === 'glb') blob = f.glb(raw, unit, studio.mesh.nrm.slice(0, raw.pos.length), m.base, m.rough, m.metal);
    else { const { openEdges } = await import('../engine/check'), open = openEdges(raw.idx, raw.pos.length / 3); note = open ? ` It has ${open} open edges, so lay a fresh surface first.` : ` Closed solid, ${studio.v.size.map((x) => Math.round(x * 10) / 10).map((x, i, a) => a[[0, 2, 1][i]]).join(' × ')} mm.`; blob = kind === 'stl' ? f.stl(raw, unit) : kind === 'obj' ? f.obj(raw, unit) : await f.threemf(raw, unit, name); }
    studio.set({ busy: '' }); await f.save(blob, `${base}.${ext}`, share); studio.say(`${base}.${ext} is ready.${note}`);
  } catch (e) { console.error(e); studio.say((e as Error).message || 'The file could not be made.', true); } finally { studio.set({ busy: '' }); studio.draw(); }
}
