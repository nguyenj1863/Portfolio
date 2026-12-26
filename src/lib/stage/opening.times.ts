/**
 * The opening on its own clock (s): a silver dome stands on a white plate, a
 * hand of steel comes down, takes it by its knob and lifts it off the
 * homepage's dessert. Then the lights go down, and the plate is the one the
 * whole site stands on.
 *
 * Only numbers, so the stage can have them before the dome itself is there,
 * and a test can look at them.
 */
export const WHEN = {
  /** the hand comes into the picture, and has the knob between its fingers */
  comes: 0.3,
  holds: 0.7,
  /** it goes up with the dome, and both are out of the picture */
  lifts: 0.72,
  gone: 1.34,
  /** the seal opens its eyes, and the arm beside it unfolds */
  wakes: 1.22,
  unfolds: 1.06,
  /** the lights go down, and the room gets its lines */
  dims: 1.46,
  dark: 2.1,
  /** the title comes round to the front, and stands there */
  turns: 1.6,
  stands: 2.5,
  /** the words may be read, and the visitor has the site */
  words: 2.1,
  done: 2.5,
} as const;

/** the dome: its radius on the plate, how high it is, and where the middle of its knob is; how thick its silver is (m) */
export const DOME = { r: 1.3, h: 1.5, knob: 1.652, wall: 0.03 } as const;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => x * x * (3 - 2 * x);

/** how high the dome is over the plate; `far`: where nothing of it is left in the picture (m) */
export function lifted(t: number, far: number) {
  return far * Math.pow(clamp01((t - WHEN.lifts) / (WHEN.gone - WHEN.lifts)), 2.3);
}

/** the light in the room: 1 a white studio, 0 the site's dark (an eye takes half the light for more than half as bright) */
export const lights = (t: number) => Math.pow(1 - smooth(clamp01((t - WHEN.dims) / (WHEN.dark - WHEN.dims))), 1.7);

/** how much of the room's lines is there */
export const lines = (t: number) => smooth(clamp01((t - WHEN.dims - 0.16) / (WHEN.stands - WHEN.dims - 0.16)));

/** how far the picture is on its way from the opening's place on the window to the site's own */
export const settles = (t: number) => smooth(clamp01((t - WHEN.gone + 0.12) / (WHEN.stands - WHEN.gone - 0.02)));

/** how far the title still is from the front (rad): all of it is inside the plate to begin with */
export const coming = (t: number) => 2.62 * Math.pow(1 - clamp01((t - WHEN.turns) / (WHEN.stands - WHEN.turns)), 3);

/** how wide the inside of the dome is so high over its rim (m) */
export const inside = (y: number) => {
  const h = DOME.h - DOME.wall;
  return y >= h ? 0 : (DOME.r - DOME.wall) * Math.sqrt(1 - (Math.max(0, y) / h) ** 2);
};
