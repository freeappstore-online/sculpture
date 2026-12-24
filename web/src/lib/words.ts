// Names and one-line explanations for everything on screen.
import type { Grain, Tool } from '../engine/brush';
import type { FormId, Part, Plinth } from '../engine/shapes';
import type { Subject } from '../engine/human';
export const TOOLS: Record<Tool, { name: string; key: string; tip: string; back?: string }> = {
  clay: { name: 'Clay', key: 'c', tip: 'Builds up soft layers of clay.', back: 'carves away' }, strips: { name: 'Strips', key: 'b', tip: 'Lays flat strips, good for planes and muscle.', back: 'cuts strips out' }, draw: { name: 'Draw', key: 'd', tip: 'Raises a smooth ridge along your stroke.', back: 'presses a groove' }, inflate: { name: 'Inflate', key: 'i', tip: 'Swells the form outward.', back: 'shrinks it' }, crease: { name: 'Crease', key: 'r', tip: 'Cuts a sharp line, for eyelids, lips and folds.', back: 'raises a sharp edge' }, pinch: { name: 'Pinch', key: 'p', tip: 'Draws edges together so they sharpen.', back: 'spreads them' },
  smooth: { name: 'Smooth', key: 's', tip: 'Softens the surface. Hold Shift to smooth with any tool.' }, flatten: { name: 'Flatten', key: 't', tip: 'Presses bumps and hollows to one plane.' }, scrape: { name: 'Scrape', key: 'e', tip: 'Shaves high spots, like a loop tool.' }, fill: { name: 'Fill', key: 'f', tip: 'Fills hollows up to the surface around them.' }, move: { name: 'Move', key: 'g', tip: 'Shifts the form itself, for proportions and gesture.' }, pull: { name: 'Pull', key: 'k', tip: 'Draws out horns, fingers, hair and folds.' }, twist: { name: 'Twist', key: 'w', tip: 'Turns the area under the tool. Drag round it.' },
  rake: { name: 'Rake', key: 'a', tip: 'Drags a toothed rake over the clay.', back: 'raises the lines' }, texture: { name: 'Texture', key: 'x', tip: 'Presses a surface pattern into the clay.', back: 'raises it' }, mask: { name: 'Mask', key: 'm', tip: 'Covers an area so no tool can change it.', back: 'uncovers' }, detail: { name: 'Refine', key: 'l', tip: 'Adds finer mesh where you need small detail.' },
};
export const ORDER = Object.keys(TOOLS) as Tool[];
export const GRAINS: [Grain, string][] = [['hammered', 'Hammered'], ['chiselled', 'Chiselled'], ['pores', 'Skin pores'], ['rock', 'Rock'], ['scales', 'Scales'], ['weave', 'Weave']];
export const PARTS: [Part, string][] = [['ball', 'Ball'], ['egg', 'Egg'], ['pill', 'Capsule'], ['block', 'Block'], ['drum', 'Cylinder'], ['cone', 'Cone'], ['ring', 'Ring'], ['tube', 'Tube'], ['wedge', 'Wedge']];
export const SUBJECTS: [Subject, string][] = [['bust', 'Bust'], ['figure', 'Full figure'], ['head', 'Head'], ['torso', 'Torso'], ['hand', 'Hand'], ['foot', 'Foot']];
export const FORMS: [FormId, string][] = [['ball', 'Ball'], ['egg', 'Egg'], ['block', 'Block'], ['cylinder', 'Cylinder'], ['slab', 'Relief slab'], ['vase', 'Vase'], ['twist', 'Twisted column'], ['pierced', 'Pierced form'], ['knot', 'Knot'], ['ribbon', 'Ribbon'], ['flame', 'Flame'], ['stones', 'Balanced stones'], ['waves', 'Waves']];
export const POSE_NAMES: Record<string, string> = { contrapposto: 'Contrapposto', standing: 'Standing', akimbo: 'Hands on hips', dancer: 'Dancer', reaching: 'Reaching', walking: 'Walking', seated: 'Seated', thinking: 'Thinking', kneeling: 'Kneeling' };
export const FACE_NAMES: Record<string, string> = { calm: 'Calm', smile: 'Smile', laugh: 'Laugh', sorrow: 'Sorrow', anger: 'Anger', wonder: 'Wonder', asleep: 'Asleep', song: 'Singing', sideways: 'Glancing' };
export const PLINTHS: [Plinth, string][] = [['none', 'None'], ['round', 'Round'], ['square', 'Square'], ['socle', 'Socle'], ['column', 'Column']];
/** Common build volumes, in millimetres: width, depth, height. */
export const PRINTERS: [string, [number, number, number]][] = [['Small filament', [180, 180, 180]], ['Medium filament', [220, 220, 250]], ['Large filament', [256, 256, 256]], ['Extra large', [420, 420, 480]], ['Small resin', [143, 89, 165]], ['Large resin', [218, 122, 220]]];
export const count = (n: number) => n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : `${Math.round(n / 1000)}k`;
export const slug = (s: string) => s.trim().replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, '-').slice(0, 60) || 'sculpture';
