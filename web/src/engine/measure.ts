// Sizes and weights in words.
const n2 = (x: number) => String(Math.round(x * 100) / 100);
export const length = (mm: number) => mm >= 1000 ? `${n2(mm / 1000)} m` : mm >= 100 ? `${n2(Math.round(mm) / 10)} cm` : `${Math.round(mm * 10) / 10} mm`;
export const weight = (mm3: number, density: number) => { const g = mm3 / 1000 * density; return g >= 1000 ? `${g >= 1e5 ? Math.round(g / 1000) : Math.round(g / 100) / 10} kg` : `${Math.round(g)} g`; };
