/**
 * How each title is set. Long words get narrower letters rather than smaller
 * ones: the lettering comes in three cuts of the same typeface
 * (assets-src/blender/stage/build_letters.py), and every word has the one that
 * lets it stand on the platform with air at both ends. Pure data, read by the
 * stage and by scripts/optimize-models.mjs, which ships only the letters that
 * are used here.
 */
export type Cut = 'narrow' | 'mid' | 'wide';

export interface Title {
  cut: Cut;
  /** height of the letters at most (m) */
  cap: number;
  /** room between two letters whose sides are straight, and between two words (cap heights) */
  track: number;
  space?: number;
}

const TITLES: Record<string, Title> = {
  'JOHN NGUYEN': { cut: 'mid', cap: 0.3, track: 0.105, space: 0.36 },
  KARBON: { cut: 'wide', cap: 0.33, track: 0.115 },
  'KAL-POLYMERS': { cut: 'narrow', cap: 0.29, track: 0.105 },
  GUELPH: { cut: 'wide', cap: 0.33, track: 0.115 },
  'CODE NINJAS': { cut: 'mid', cap: 0.3, track: 0.105, space: 0.36 },
  ROBLOX: { cut: 'wide', cap: 0.33, track: 0.11 },
  'STUDY PET': { cut: 'mid', cap: 0.32, track: 0.11, space: 0.38 },
  AASHA: { cut: 'wide', cap: 0.34, track: 0.12 },
  CHROMATICITY: { cut: 'narrow', cap: 0.29, track: 0.105 },
  GREENSHIFT: { cut: 'mid', cap: 0.3, track: 0.105 },
  'THIS SITE': { cut: 'mid', cap: 0.32, track: 0.11, space: 0.38 },
  MUSIC: { cut: 'wide', cap: 0.34, track: 0.13 },
  CONTACT: { cut: 'wide', cap: 0.32, track: 0.11 },
};

export const titleOf = (word: string): Title => TITLES[word.toUpperCase()] ?? { cut: word.length > 9 ? 'narrow' : 'mid', cap: 0.3, track: 0.11, space: 0.36 };
