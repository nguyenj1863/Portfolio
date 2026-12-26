/**
 * How each title is set. There is one alphabet (Barlow Condensed Black, turned
 * into meshes by assets-src/blender/stage/build_letters.py), and every word has
 * its own size and spacing in it: a short word stands taller, a long one closer
 * together, and the longest is cut narrower, so that it doesn't have to be
 * small. Pure data, read by the stage and by
 * scripts/optimize-models.mjs, which ships only the letters that are used here.
 */
export interface Title {
  /** height of the letters at most (m) */
  cap: number;
  /** room between two letters whose sides are straight, and between two words (cap heights) */
  track: number;
  space?: number;
  /**
   * how wide its letters are cut (1: as they are drawn). The alphabet's upright strokes are a third thicker than
   * those that lie, so down to 0.78 a letter only becomes more even, and none of its strokes is too thin for it
   */
  wide?: number;
  /** and how deep (1: as they are drawn): where they stand close together, their sides would hide the next one */
  deep?: number;
}

const TITLES: Record<string, Title> = {
  'JOHN NGUYEN': { cap: 0.305, track: 0.115, space: 0.34 },
  'KARBON DIGITAL': { cap: 0.275, track: 0.1, space: 0.32 },
  'KAL-POLYMERS': { cap: 0.29, track: 0.105 },
  'UNIVERSITY OF GUELPH': { cap: 0.27, track: 0.082, space: 0.235, wide: 0.81, deep: 0.78 },
  'CODE NINJAS': { cap: 0.31, track: 0.115, space: 0.34 },
  ROBLOX: { cap: 0.35, track: 0.13 },
  'STUDY PET': { cap: 0.33, track: 0.12, space: 0.36 },
  AASHA: { cap: 0.36, track: 0.13 },
  CHROMATICITY: { cap: 0.29, track: 0.11 },
  GREENSHIFT: { cap: 0.315, track: 0.115 },
  PROCESS: { cap: 0.345, track: 0.13 },
  'OFF THE CLOCK': { cap: 0.29, track: 0.105, space: 0.32 },
  CONTACT: { cap: 0.345, track: 0.13 },
};

export const titleOf = (word: string): Title => TITLES[word.toUpperCase()] ?? { cap: 0.3, track: 0.115, space: 0.34 };
