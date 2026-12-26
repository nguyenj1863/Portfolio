import type { Theme } from './stops.ts';

/**
 * What comes up beside a link before it is followed (components/site/Preview.tsx):
 * a picture of the page it leads to, the repository in a few lines, or one of
 * the three small cards that lead to John (Cards.tsx, Postcard.tsx). Only links
 * that lead off the site have one; `data-preview` holds its key.
 */

export interface Shot {
  src: string;
  w: number;
  h: number;
}

export interface Repo {
  owner: string;
  name: string;
  /** its main folders, and what is in them */
  parts: [string, string][];
  /** share of the source by size, in percent, the largest three */
  langs: [string, number][];
}

export interface Preview {
  shot?: Shot;
  /** a second picture of the same size, in turns with the first */
  then?: Shot;
  repo?: Repo;
  /** one of the cards that lead to John, and the picture on it */
  card?: 'linkedin' | 'github' | 'email';
  picture?: string;
  /** the first one is the stronger */
  lines?: string[];
  /** the ground it stands on; without one, the opposite of what the link stands on */
  theme?: Theme;
}

const own = (name: string, h = 480): Shot => ({ src: `/images/previews/${name}.webp`, w: 640, h });

/** John's photograph from LinkedIn. `npm run photo` puts it here; until then the card does without */
export const PHOTO = '/images/previews/linkedin.webp';

export const PREVIEWS: Record<string, Preview> = {
  linkedin: { card: 'linkedin' },
  github: { card: 'github', picture: '/images/previews/avatar.webp' },
  email: { card: 'email', theme: 'light' },
  'aasha-devpost': { shot: own('aasha-devpost'), lines: ['The dashboard we submitted', 'With sample patients'] },
  'aasha-video': { shot: own('aasha-video'), lines: ['A check-in by text message', 'From the demo video'] },
  'chromaticity-devpost': { shot: own('chromaticity-devpost', 427), lines: ['The title screen'] },
  'greenshift-devpost': { shot: own('greenshift'), lines: ['The map, with Regent Park open'] },
  // (frames of the game itself: its two islands)
  'roblox-game': { shot: own('roblox-windmill', 372), then: own('roblox-plastic', 372), lines: ['The original game', 'Gorillaz, a solo RPG with 4,500+ visits'] },
  'repo-aasha': {
    repo: {
      owner: 'arjunmenon17',
      name: 'Aasha',
      parts: [
        ['backend', 'Text check-ins, risk scoring, alerts'],
        ['frontend', 'The health workers’ dashboard'],
      ],
      langs: [
        ['TypeScript', 50],
        ['Python', 41],
        ['SQL', 7],
      ],
    },
  },
  'repo-chromaticity': {
    repo: {
      owner: 'nguyenj1863',
      name: 'Chromaticity',
      parts: [
        ['components', 'The level, the player and the menus'],
        ['lib', 'Physics and webcam tracking'],
        ['esp32', 'Code for the controller'],
      ],
      langs: [
        ['TypeScript', 94],
        ['C++', 4],
        ['CSS', 2],
      ],
    },
  },
  'repo-greenshift': {
    repo: {
      owner: 'ZainNizami',
      name: 'GreenShift',
      parts: [
        ['server', 'Flask, and the city’s open data'],
        ['client', 'The map, in React'],
      ],
      langs: [
        ['Python', 66],
        ['JavaScript', 28],
        ['HTML', 6],
      ],
    },
  },
  'repo-website': {
    repo: {
      owner: 'nguyenj1863',
      name: 'john-website',
      parts: [
        ['src', 'The pages, and the engine under them'],
        ['assets-src', 'Blender scripts for every model'],
        ['tests', 'Physics, motion and wording'],
      ],
      langs: [
        ['TypeScript', 64],
        ['Python', 20],
        ['JavaScript', 11],
      ],
    },
  },
};

export const previewOf = (key: string): Preview | null => PREVIEWS[key] ?? null;
