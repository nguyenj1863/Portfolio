/**
 * The measures of the room, and what of it is behind a point of the window.
 *
 * Pure and framework-free (tested in tests/space.test.mjs).
 */

/** the floor of the room, seen from the top of the plate, and the side of one of the squares on its walls (m) */
export const FLOOR = -0.125;
export const CELL = 0.76;
/** the room in squares: half its width, how far back it goes; its ceiling, and that of a portrait screen (m) */
export const ROOM = { half: CELL * 3, back: -CELL * 5, floor: FLOOR, ceil: FLOOR + CELL * 2.6, high: FLOOR + CELL * 5, front: 24 };

/** where the room is seen from; the view goes straight ahead */
export interface Eye {
  /** how far in front of the plate's axis, and above the plate (m) */
  distance: number;
  height: number;
  /** half of what the window shows a metre away, across and up (m) */
  wide: number;
  tall: number;
  /** how far the picture is moved in the window (NDC) */
  x: number;
  y: number;
  /** the room's ceiling (m) */
  ceil: number;
}

/**
 * How far round the plate's axis a place is, counted from its right-hand side:
 * 0 there, half a turn at the left, a quarter both in front of it and behind.
 */
export const round = (x: number, z: number) => Math.atan2(Math.abs(z), x);

/** where that far round, behind the plate, the wall is (m): x and z */
export function wallAt(fan: number): [x: number, z: number] {
  const x = Math.cos(fan);
  const z = -Math.abs(Math.sin(fan));
  const far = Math.min(ROOM.half / Math.max(1e-6, Math.abs(x)), ROOM.back / Math.min(-1e-6, z));
  return [x * far, z * far];
}

/** and how far round what the room shows at a point of the window is (NDC): a wall, the floor or the ceiling */
export function roundAt(e: Eye, x: number, y: number) {
  // the way there, for each metre into the picture
  const dx = (x - e.x) * e.wide;
  const dy = (y - e.y) * e.tall;
  let far = e.distance - ROOM.back;
  if (dx) far = Math.min(far, ROOM.half / Math.abs(dx));
  if (dy) far = Math.min(far, ((dy > 0 ? e.ceil : ROOM.floor) - e.height) / dy);
  return round(dx * far, e.distance - far);
}
