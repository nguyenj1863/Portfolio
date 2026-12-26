/**
 * The colour system. Everything is a neutral, from near black to a warm off
 * white, and one green marks what has just happened or where the visitor is: a
 * passage that was found, a right answer, a sent message. What has a colour of
 * its own keeps it (felt, painted wood, album covers, screenshots).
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
  leaf: '#A9C981',
} as const;

/** a technology piece in the visitor's hand, on its way home, or turning after a click: this green and no other, on dark and on light */
export const TECH_ACTIVE = '#16794B';
/** its contacts, which keep their colour */
export const TECH_METAL = '#9DA09C';

/**
 * What each environment is made of: `bg` the room's walls, `grid` its lines,
 * `ink` what is drawn on them (outlines, shadows, the marks on the plate).
 */
export interface Env {
  bg: string;
  grid: string;
  ink: string;
  letter: string;
  letterSide: string;
  plinth: string;
  plinthEdge: string;
}

export const ENV: Record<'dark' | 'light', Env> = {
  dark: {
    bg: PALETTE.nearBlack,
    grid: '#343a37',
    ink: PALETTE.white,
    letter: '#F7F7F3',
    letterSide: '#A6A8A3',
    plinth: '#1a1c1b',
    plinthEdge: '#6b706d',
  },
  light: {
    bg: PALETTE.offWhite,
    grid: '#d3d3cc',
    ink: '#1B1D1B',
    letter: PALETTE.ink,
    letterSide: '#9C9E99',
    plinth: '#EFEEE9',
    plinthEdge: '#F4F3EE',
  },
};
