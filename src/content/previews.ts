import { ENTRIES, STOPS, type Entry, type Theme } from './stops.ts';

/**
 * What comes up beside a link before it is followed (components/site/Preview.tsx):
 * a project's own screens where there are any, a repository as it is, or the
 * scene the link leads to. A link asks for one by its key in `data-preview`:
 * `entry:<id>`, `stop:<id>`, one of the names below, or the path of a cover.
 */

export interface Shot {
  src: string;
  w: number;
  h: number;
  /** a short silent film of it */
  clip?: string;
  /** when several stand side by side */
  name?: string;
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
  shots?: Shot[];
  /** an album's sleeve: the picture and nothing else */
  cover?: true;
  repo?: Repo;
  /** the first one is the stronger */
  lines?: string[];
  /** the ground it stands on; without one, the opposite of what the link stands on */
  theme?: Theme;
}

const own = (name: string, h = 480): Shot => ({ src: `/images/previews/${name}.webp`, w: 640, h });
const still = (e: Entry): Shot => ({ src: `/images/stills/${e.scene}-700.webp`, w: 700, h: 521 });

/** projects that can be seen running */
const SCREENS: Record<string, Shot> = {
  'study-pet': own('study-pet', 576),
  aasha: own('aasha'),
  chromaticity: { src: '/images/studies/chromaticity-play.webp', w: 800, h: 532, clip: '/images/studies/chromaticity.mp4' },
  greenshift: own('greenshift'),
};

/** links that lead off the site */
const NAMED: Record<string, Preview> = {
  'aasha-devpost': { shots: [own('aasha-devpost')], lines: ['The dashboard we submitted', 'With sample patients'] },
  'aasha-video': { shots: [own('aasha-video')], lines: ['A check-in by text message', 'From the demo video'] },
  'chromaticity-devpost': { shots: [own('chromaticity-devpost', 427)], lines: ['The title screen'] },
  'greenshift-devpost': { shots: [own('greenshift')], lines: ['The map, with Regent Park open'] },
  'roblox-game': { shots: [{ src: '/images/stills/roblox-700.webp', w: 700, h: 521 }], lines: ['Gorillaz, a solo RPG', '4,500+ visits'], theme: 'light' },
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
        ['TypeScript', 75],
        ['Python', 17],
        ['CSS', 4],
      ],
    },
  },
};

const look = (e: Entry): Shot => SCREENS[e.id] ?? still(e);

export function previewOf(key: string): Preview | null {
  if (key.startsWith('/')) return { shots: [{ src: key, w: 640, h: 640 }], cover: true };
  const [kind, id] = key.split(':');
  if (kind === 'entry') {
    const e = ENTRIES.find((x) => x.id === id);
    const s = STOPS.find((x) => x.entries.some((y) => y.id === id));
    return e && s ? { shots: [look(e)], lines: e.brief, theme: s.theme } : null;
  }
  if (kind === 'stop') {
    const s = STOPS.find((x) => x.id === id);
    if (!s) return null;
    if (s.entries.length === 1) return previewOf(`entry:${s.entries[0].id}`);
    return { shots: s.entries.map((e) => ({ ...still(e), name: e.tab ?? e.title })), theme: s.theme };
  }
  return NAMED[key] ?? null;
}

/** every name a link may use */
export const PREVIEW_KEYS = [...Object.keys(NAMED), ...ENTRIES.map((e) => `entry:${e.id}`), ...STOPS.map((s) => `stop:${s.id}`)];
