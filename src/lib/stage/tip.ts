/**
 * What a technology piece does when it is clicked: it tips back about its long
 * axis until its upper contacts point at the viewer and a little of its back
 * can be seen. Meanwhile it leans, and comes nearer. Then it goes back the
 * same way. It never goes all the way round.
 *
 * Pure and framework-free (tested in tests/tip.test.mjs).
 */

/** how far back, and how far to the side (rad) */
export const BACK = (103 * Math.PI) / 180;
export const LEANS = (24 * Math.PI) / 180;
/** how much larger it looks there */
export const LARGER = 0.26;
/** how long it takes to get there, and to come back (s) */
const GOES = 0.3;
const COMES = 0.55;
export const TIPPED = GOES + COMES;

/** how far it is on the way there (0..1), so long after the click */
export function tip(t: number) {
  if (t <= 0 || t >= TIPPED) return 0;
  if (t < GOES) return Math.sin((Math.PI / 2) * (t / GOES));
  return ((1 + Math.cos(Math.PI * ((t - GOES) / COMES))) / 2) ** 1.25;
}

/** clicked so long after the last time: where in its course it begins again, so that it doesn't jump */
export function again(t: number) {
  if (t < GOES) return t;
  return (GOES * 2 * Math.asin(tip(t))) / Math.PI;
}
