import type { SceneKey } from '@/content/stops';

/**
 * Where moving parts of a sculpture come by that are not there yet when it has
 * just been made: the question the study pet asks, the ninja once it has
 * unfolded, the clouds round the island. outline.ts takes its picture once, so
 * these places are added to it, and the technology pieces keep out of them.
 *
 * Measured over a minute of each sculpture, by itself and while it was used, on
 * the plane through the middle of the plate and from the front (m).
 */
export type Box = readonly [x0: number, x1: number, y0: number, y1: number];

export const SWEEPS: Partial<Record<SceneKey | 'empty', readonly Box[]>> = {
  // the key fob, the cable and the window on their way into the monitor and back, and the padlock
  guelph: [
    [-1.36, 1.32, 0.8, 1.24],
    [-1.24, -0.84, 0.68, 1.56],
    [-1.04, -0.64, 1.48, 1.84],
    [-1.4, -0.96, 0.44, 0.8],
    [1.08, 1.4, 1.16, 1.32],
  ],
  // in its stance
  codeninjas: [
    [-0.8, 0.6, -0.04, 0.9],
    [-0.68, 0.2, 0.9, 1.52],
  ],
  // both islands with their clouds, and the sails all the way round
  roblox: [
    [-0.92, 0.72, 0.16, 1.32],
    [-0.08, 0.68, 1.32, 1.64],
    [-0.04, 0.48, 1.64, 1.8],
    [-0.56, -0.32, 1.4, 1.64],
    [-1, 0.92, 0.8, 1.16],
    [-1.16, 0.92, 0.44, 0.64],
    [-0.92, 1.16, 0.28, 0.44],
  ],
  // its question, and how far that swings when it comes up
  studypet: [[-0.04, 1.4, 0.72, 1.68]],
  // the scanner while it fires
  chromaticity: [
    [0.4, 0.76, -0.04, 1.04],
    [0.88, 1.32, 0.6, 1.28],
  ],
  // the arch, from one side to the other
  process: [[-0.92, 1.12, -0.12, 1.36]],
};
