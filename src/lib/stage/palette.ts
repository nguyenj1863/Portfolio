/**
 * The colour system. Everything is a neutral, from near black to a warm off
 * white, and one green marks what has just happened or where the visitor is: a
 * passage that was found, a right answer, a sent message. What has a colour of
 * its own keeps it (the matcha, the caramel, album covers, screenshots).
 *
 * Every value is sRGB hex. Shaders receive them converted to linear.
 */
export const PALETTE = {
  nearBlack: '#0B0D0C',
  ink: '#151715',
  offWhite: '#F4F3EF',
  white: '#F7F7F3',
  /** the green: a light one on dark ground, a deep one on light ground */
  green: '#65D994',
  greenDeep: '#16834C',
  matcha: '#A9C981',
  matchaDeep: '#7E9F56',
  caramel: '#BF8239',
} as const;

export type ThemeName = 'dark' | 'light';

/**
 * What each environment is made of. `paper` fills a dotted object behind its
 * dots (so nothing shows through it), `ink` is the colour of the dots and the
 * outlines, `bg` the room's walls and `grid` its lines.
 */
export interface Env {
  bg: string;
  grid: string;
  paper: string;
  ink: string;
  letter: string;
  letterSide: string;
  plinth: string;
  plinthEdge: string;
  accent: string;
  /** the drink and its powder */
  matcha: string;
}

export const ENV: Record<ThemeName, Env> = {
  dark: {
    bg: PALETTE.nearBlack,
    grid: '#232725',
    paper: '#0A0C0B',
    ink: PALETTE.white,
    letter: '#F7F7F3',
    letterSide: '#A6A8A3',
    plinth: '#151716',
    plinthEdge: '#303331',
    accent: PALETTE.green,
    matcha: PALETTE.matcha,
  },
  light: {
    bg: PALETTE.offWhite,
    grid: '#E0E0DA',
    paper: '#FAF9F6',
    ink: '#1B1D1B',
    letter: PALETTE.ink,
    letterSide: '#9C9E99',
    plinth: '#E7E6E1',
    plinthEdge: '#CFCFC9',
    accent: PALETTE.greenDeep,
    matcha: '#8DB05F',
  },
};
