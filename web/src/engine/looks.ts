// Materials and lighting set-ups. Colours are linear-light RGB.
type C = [number, number, number];
export interface Material { name: string; base: C; deep: C; high: C; rough: number; metal: number; soft: number; grain: number; kind: number; swatch: string; density: number }
/** kind: 0 plain, 1 veined, 2 wood, 3 stone, 4 patina. soft: how far light sinks in. density: g/cm3. */
export const MATERIALS: Record<string, Material> = {
  clay: { name: 'Clay', base: [0.42, 0.33, 0.27], deep: [0.2, 0.13, 0.1], high: [0.52, 0.43, 0.36], rough: 0.62, metal: 0, soft: 0.15, grain: 0.25, kind: 0, swatch: '#ac9c8f', density: 1.8 },
  wax: { name: 'Sculpting wax', base: [0.4, 0.13, 0.075], deep: [0.13, 0.025, 0.015], high: [0.56, 0.24, 0.15], rough: 0.38, metal: 0, soft: 0.4, grain: 0, kind: 0, swatch: '#a9654d', density: 0.95 },
  terracotta: { name: 'Terracotta', base: [0.5, 0.19, 0.09], deep: [0.22, 0.065, 0.03], high: [0.62, 0.3, 0.17], rough: 0.82, metal: 0, soft: 0.05, grain: 0.7, kind: 3, swatch: '#bd7953', density: 1.9 },
  plaster: { name: 'Plaster', base: [0.72, 0.7, 0.66], deep: [0.42, 0.38, 0.33], high: [0.8, 0.79, 0.76], rough: 0.88, metal: 0, soft: 0.22, grain: 0.18, kind: 0, swatch: '#dddad4', density: 1.2 },
  marble: { name: 'White marble', base: [0.76, 0.74, 0.7], deep: [0.4, 0.36, 0.33], high: [0.86, 0.85, 0.83], rough: 0.3, metal: 0, soft: 0.5, grain: 0.05, kind: 1, swatch: '#e6e4df', density: 2.7 },
  black: { name: 'Black marble', base: [0.018, 0.019, 0.022], deep: [0.004, 0.004, 0.005], high: [0.05, 0.05, 0.055], rough: 0.16, metal: 0, soft: 0, grain: 0, kind: 1, swatch: '#26272b', density: 2.7 },
  limestone: { name: 'Limestone', base: [0.56, 0.47, 0.34], deep: [0.27, 0.2, 0.13], high: [0.67, 0.59, 0.46], rough: 0.9, metal: 0, soft: 0.08, grain: 1, kind: 3, swatch: '#c5b89d', density: 2.4 },
  granite: { name: 'Granite', base: [0.23, 0.225, 0.22], deep: [0.07, 0.07, 0.07], high: [0.42, 0.41, 0.4], rough: 0.5, metal: 0, soft: 0, grain: 0.5, kind: 5, swatch: '#84827f', density: 2.7 },
  bronze: { name: 'Bronze', base: [0.44, 0.225, 0.085], deep: [0.045, 0.024, 0.013], high: [0.78, 0.47, 0.2], rough: 0.34, metal: 1, soft: 0, grain: 0.1, kind: 0, swatch: '#8d5f36', density: 8.7 },
  verdigris: { name: 'Aged bronze', base: [0.26, 0.15, 0.075], deep: [0.055, 0.14, 0.105], high: [0.6, 0.36, 0.16], rough: 0.45, metal: 0.8, soft: 0, grain: 0.3, kind: 4, swatch: '#5d8274', density: 8.7 },
  steel: { name: 'Steel', base: [0.5, 0.51, 0.53], deep: [0.1, 0.1, 0.11], high: [0.75, 0.76, 0.78], rough: 0.24, metal: 1, soft: 0, grain: 0, kind: 0, swatch: '#a9adb3', density: 7.8 },
  gold: { name: 'Gold', base: [0.95, 0.58, 0.18], deep: [0.28, 0.11, 0.02], high: [1, 0.74, 0.34], rough: 0.24, metal: 1, soft: 0, grain: 0, kind: 0, swatch: '#dcb055', density: 19.3 },
  porcelain: { name: 'Porcelain', base: [0.8, 0.81, 0.82], deep: [0.5, 0.52, 0.56], high: [0.88, 0.88, 0.89], rough: 0.1, metal: 0, soft: 0.45, grain: 0, kind: 0, swatch: '#eceef0', density: 2.4 },
  wood: { name: 'Walnut', base: [0.15, 0.062, 0.026], deep: [0.045, 0.017, 0.008], high: [0.4, 0.21, 0.1], rough: 0.5, metal: 0, soft: 0, grain: 0.2, kind: 2, swatch: '#7f5a3f', density: 0.65 },
};
export interface Light { name: string; key: C; keyDir: [number, number]; fill: C; fillDir: [number, number]; rim: C; rimDir: [number, number]; sky: C; floor: C; back: [C, C]; hard: number }
/** Directions are [degrees round from the front, degrees up]. */
export const LIGHTS: Record<string, Light> = {
  studio: { name: 'Studio', key: [2.5, 2.4, 2.25], keyDir: [-42, 42], fill: [0.42, 0.48, 0.58], fillDir: [55, 12], rim: [1.3, 1.35, 1.5], rimDir: [155, 38], sky: [0.34, 0.36, 0.4], floor: [0.16, 0.14, 0.13], back: [[0.115, 0.115, 0.122], [0.032, 0.032, 0.036]], hard: 0.5 },
  gallery: { name: 'Gallery', key: [2.3, 2.2, 2.05], keyDir: [-28, 62], fill: [0.7, 0.7, 0.7], fillDir: [50, 40], rim: [0.6, 0.6, 0.62], rimDir: [180, 50], sky: [0.62, 0.62, 0.62], floor: [0.4, 0.38, 0.36], back: [[0.8, 0.79, 0.77], [0.55, 0.54, 0.52]], hard: 0.9 },
  raking: { name: 'Raking', key: [3.4, 3.2, 2.9], keyDir: [-88, 14], fill: [0.12, 0.14, 0.18], fillDir: [70, 5], rim: [0.3, 0.32, 0.36], rimDir: [150, 30], sky: [0.13, 0.14, 0.16], floor: [0.06, 0.055, 0.05], back: [[0.05, 0.05, 0.054], [0.014, 0.014, 0.016]], hard: 0.3 },
  dramatic: { name: 'Museum night', key: [3.8, 3.2, 2.4], keyDir: [-52, 58], fill: [0.08, 0.13, 0.24], fillDir: [80, 0], rim: [1.1, 1.5, 2.2], rimDir: [140, 25], sky: [0.07, 0.085, 0.12], floor: [0.04, 0.03, 0.025], back: [[0.028, 0.032, 0.044], [0.005, 0.005, 0.007]], hard: 0.35 },
  daylight: { name: 'Daylight', key: [3, 2.75, 2.3], keyDir: [38, 48], fill: [0.4, 0.55, 0.8], fillDir: [-60, 30], rim: [0.7, 0.75, 0.85], rimDir: [-160, 35], sky: [0.5, 0.62, 0.8], floor: [0.3, 0.27, 0.22], back: [[0.52, 0.61, 0.7], [0.36, 0.37, 0.36]], hard: 0.25 },
  even: { name: 'Even', key: [1.1, 1.1, 1.1], keyDir: [0, 35], fill: [0.7, 0.7, 0.7], fillDir: [70, 20], rim: [0.7, 0.7, 0.7], rimDir: [-70, 20], sky: [0.75, 0.75, 0.75], floor: [0.45, 0.45, 0.45], back: [[1, 1, 1], [1, 1, 1]], hard: 1 },
};
