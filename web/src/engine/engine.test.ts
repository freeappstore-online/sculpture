import { expect, it } from 'vitest';
import { crate, form, move } from './shapes';
import { type Raw, solid, volume } from './voxel';

/** Every edge must be used once in each direction, or a printer sees a hole. */
function open({ idx }: Raw) {
  const seen = new Set<string>();
  for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) seen.add(`${idx[i + k]}>${idx[i + ((k + 1) % 3)]}`);
  return [...seen].filter((e) => !seen.has(e.split('>').reverse().join('>'))).length;
}

it('makes starting forms that are closed solids', () => {
  for (const id of ['ball', 'vase'] as const) { const { a, b } = form(id), m = solid(a, b ?? null, b ? 'cut' : 'join', 20000, 1e6); expect(open(m)).toBe(0); expect(volume(m)).toBeGreaterThan(0); }
});

it('takes the right amount away in a cut and stays closed', () => {
  const block = crate(1, 1, 1), whole = volume(solid(block, null, 'join', 20000, 1e6)), half = solid(block, move(crate(2, 2, 2), 2, 0, 0), 'cut', 20000, 1e6);
  expect(open(half)).toBe(0); expect(volume(half) / whole).toBeCloseTo(0.5, 1);
});
