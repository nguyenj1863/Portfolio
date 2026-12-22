/**
 * The colour system. Scenes are monochrome (near black to warm off-white) with
 * one scarce accent, emerald, kept for whatever is being acted on. Chromaticity
 * may add its own cyan, magenta and yellow; album covers keep their colours.
 *
 * Every value is sRGB hex. Shaders receive them converted to linear.
 */
export const PALETTE = {
  nearBlack: '#0B0D0C',
  charcoal: '#1A1D1B',
  deepGrey: '#303532',
  midGrey: '#858A86',
  lightGrey: '#DADDD9',
  offWhite: '#F5F4EF',
  /** the drink, the powder, whatever is matcha */
  matcha: '#91C96A',
  matchaDeep: '#5E8F3E',
  /** interaction: vivid on dark, deep on light so it still reads */
  emerald: '#0B8F55',
  emeraldBright: '#26D980',
  emeraldDeep: '#176B45',
  cyan: '#19B5D8',
  magenta: '#E0378F',
  yellow: '#F2C230',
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
  /** text colours for the DOM */
  text: string;
  textMuted: string;
}

export const ENV: Record<ThemeName, Env> = {
  dark: {
    bg: PALETTE.nearBlack,
    grid: '#2A2F2C',
    paper: '#0A0D0B',
    ink: PALETTE.offWhite,
    letter: '#E4E6E1',
    letterSide: '#6E736F',
    plinth: '#161917',
    plinthEdge: '#2B302D',
    accent: PALETTE.emeraldBright,
    matcha: PALETTE.matcha,
    text: PALETTE.offWhite,
    textMuted: '#9A9F9B',
  },
  light: {
    bg: PALETTE.offWhite,
    grid: '#D9DCD6',
    paper: '#FAFAF7',
    ink: PALETTE.charcoal,
    letter: '#1E211F',
    letterSide: '#7C817D',
    plinth: '#E3E5E0',
    plinthEdge: '#C9CCC6',
    accent: PALETTE.emerald,
    matcha: '#77AE4F',
    text: PALETTE.nearBlack,
    textMuted: '#5C615D',
  },
};
