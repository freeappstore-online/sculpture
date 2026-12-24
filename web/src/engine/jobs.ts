// Slow work, done away from the screen so that the app never freezes.
import { inspect, type Report, openEdges } from './check';
import type { Person } from './human';
import { Human } from './human';
import { form, type FormId, move, drum } from './shapes';
import { box, inner, merge, pick, type Op, type Raw, solid } from './voxel';
export type Job =
  | { do: 'person'; person: Person; target: number; cap: number }
  | { do: 'form'; id: FormId; target: number; cap: number }
  | { do: 'solid'; a: Raw; b: Raw | null; op: Op; target: number; cap: number }
  | { do: 'mirror'; a: Raw; side: number; target: number; cap: number }
  | { do: 'hollow'; a: Raw; wall: number; hole: number; target: number; cap: number }
  | { do: 'check'; a: Raw; mm: number; wall: number };
export type Done = { raw?: Raw; report?: Report };
let human: Promise<Human> | null = null;
const people = () => human ??= (async () => {
  const r = await fetch('/human.bin'); if (!r.ok) throw new Error('The figures could not be loaded. Check your connection and try again.');
  let b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  return new Human(b);
})().catch((e) => { human = null; throw e; });
export async function run(j: Job): Promise<Done> {
  switch (j.do) {
    case 'person': return { raw: fit((await people()).build(j.person, j.target, j.cap)) };
    case 'form': { const { a, b } = form(j.id); return { raw: fit(solid(a, b ?? null, b ? 'cut' : 'join', j.target, j.cap, 0, null, true)) }; }
    case 'solid': return { raw: solid(j.a, j.b, j.op, j.target, j.cap) };
    case 'mirror': {
      const { min, max } = box([j.a]), w = Math.max(Math.abs(min[0]), Math.abs(max[0])) * 1.1, eps = (max[1] - min[1]) * 1e-4, h = (max[1] - min[1]) * 0.6, d = (max[2] - min[2]) * 0.6, c = [0, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      const half = solid(j.a, slab([-eps, c[1] - h, c[2] - d], [w, c[1] + h, c[2] + d], j.side), 'common', j.target, j.cap), other = { pos: half.pos.map((x, i) => i % 3 ? x : -x), idx: half.idx.map((_, i) => half.idx[i - (i % 3) + [0, 2, 1][i % 3]]) };
      return { raw: solid(half, other, 'join', j.target, j.cap) };
    }
    case 'hollow': {
      // An older hollow or a sealed bubble is filled first. With a drain hole only the one space it opens is kept, so nothing stays trapped.
      const whole = pick(j.a, (v) => v > 0), { min, max } = box([whole]), all = inner(whole, j.wall, j.cap), inside = all && j.hole ? pick(all, (v, big) => v >= big) : all; if (!inside) throw new Error('This piece is too thin to hollow at that wall thickness.');
      if (!j.hole) return { raw: solid(whole, inside, 'cut', j.target, j.cap) };
      const i = box([inside]), at = centre(inside), drill = move(drum(j.hole / 2, (max[1] - min[1]) * 0.5), at[0], (i.min[1] + min[1]) / 2 - (max[1] - min[1]) * 0.5 + (i.min[1] - min[1]) * 0.8 + j.wall, at[2]);
      return { raw: solid(whole, merge([inside, drill]), 'cut', j.target, j.cap) };
    }
    case 'check': return { report: inspect(j.a, j.mm, j.wall) };
  }
}
/** The middle of the lowest part of a hollow, where a drain hole should meet it. */
function centre(m: Raw) { const { min, max } = box([m]), cut = min[1] + (max[1] - min[1]) * 0.03; let x = 0, z = 0, n = 0; for (let i = 0; i < m.pos.length; i += 3) if (m.pos[i + 1] < cut) { x += m.pos[i]; z += m.pos[i + 2]; n++; } return [x / n, 0, z / n]; }
export function slab(a: number[], b: number[], side = 1): Raw { const x0 = side > 0 ? a[0] : -b[0], x1 = side > 0 ? b[0] : -a[0]; return { pos: Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x1 : x0, i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]])), idx: Uint32Array.from([0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5]) }; }
/** Stands a new piece on the ground, centred, two units high. */
export function fit(m: Raw): Raw { const { min, max } = box([m]), k = 2 / (max[1] - min[1]), c = [(min[0] + max[0]) / 2 * k, min[1] * k, (min[2] + max[2]) / 2 * k], keep = Math.abs(min[0] + max[0]) < (max[0] - min[0]) * 0.25; if (keep) c[0] = 0; return { pos: m.pos.map((x, i) => x * k - c[i % 3]), idx: m.idx }; }
export { openEdges };
