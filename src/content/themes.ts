/**
 * Light and dark chapters alternate. One source of truth for the DOM (text
 * colours, solid backgrounds without WebGL) and the studio (room colour).
 */
export const THEMES = {
  home: 'dark',
  karbon: 'light',
  kal: 'dark',
  guelph: 'light',
  codeninjas: 'dark',
  studypet: 'light',
  aasha: 'dark',
  chromaticity: 'light',
  greenshift: 'dark',
  website: 'light',
  about: 'dark',
  contact: 'light',
} as const;

export type ThemeName = 'dark' | 'light';
