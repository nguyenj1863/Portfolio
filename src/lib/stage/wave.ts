/**
 * The halftone wave that turns the stage from one theme to the other: a band
 * of growing dots that crosses the window from one corner to the opposite one.
 * The stage draws it; the page asks when it arrives, so that whatever stands
 * on the stage's ground can change its colours at that moment.
 *
 * Distances run along the wave's direction, in pixels: 0 at the corner where
 * it starts, `span` at the last one. Its progress p goes from 0 to 1, or back.
 */

/** seconds from corner to corner */
export const WAVE = 0.68;
/** how wide the band is, as a share of the way */
const BAND = 0.34;

export const bandOf = (span: number) => span * BAND;

/** how far the front of the band has come: slow at both ends, quick in between */
export function frontAt(p: number, span: number) {
  const e = p < 0.5 ? 4 * p ** 3 : 1 - 4 * (1 - p) ** 3;
  return e * (span + bandOf(span));
}

/**
 * Seconds until the band is half over the point `along` the way, for a wave at
 * progress p that is moving on (speed 1) or running back (-1). 0 when that has
 * happened already, or won't.
 */
export function secondsTo(along: number, span: number, p: number, speed: number) {
  const e = (along + bandOf(span) / 2) / (span + bandOf(span));
  const at = e < 0.5 ? Math.cbrt(e / 4) : 1 - Math.cbrt((1 - e) / 4);
  return Math.max(0, (at - p) * speed) * WAVE;
}
