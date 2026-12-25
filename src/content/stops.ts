import type { TechId } from './tech';
import type { LabelSpot } from '@/lib/stage/labels';

/**
 * The site is a row of stops, one platform each. A stop holds one entry, or a
 * few (Earlier Work, GreenShift) that the visitor picks between; scrolling
 * always moves to the next stop.
 *
 * Every figure here comes from John's résumé, his brief or the project's own
 * repository. Prototypes are called prototypes, projections are called
 * projections, and a number that is not in those sources does not belong
 * here. No em dashes.
 */

export type Theme = 'dark' | 'light';

/** which 3D scene draws an entry */
export type SceneKey =
  | 'dessert'
  | 'karbon'
  | 'kal'
  | 'guelph'
  | 'codeninjas'
  | 'roblox'
  | 'studypet'
  | 'aasha'
  | 'chromaticity'
  | 'greenshift'
  | 'website'
  | 'music'
  | 'contact';

export interface Link {
  label: string;
  href: string;
  /** what comes up beside it before it is followed (content/previews.ts) */
  preview?: string;
}

/** what opens over an entry, as far as its first few lines: a case study (the rest of it: studies.ts), or the album gallery */
export interface Study {
  /** its headline; nothing: the title of its entry */
  title?: string;
  /** one sentence that says what it is */
  lead: string;
  /** who, when and where (or on what) */
  by?: [who: string, when: string, where: string];
  /** the strongest thing that is known to be true: a figure (and what it was before), and what it counts */
  best?: { from?: string; value: string; says: string };
  /** its address, after the entry's own; nothing: it is a case study (STUDY) */
  at?: string;
}

export interface Entry {
  id: string;
  /** URL path */
  path: string;
  /** the letters on the platform */
  word: string;
  scene: SceneKey;
  title: string;
  role?: string;
  /** where or in what setting */
  context?: string;
  /** dates as written on the page */
  period?: string;
  /** recognition, shown first */
  award?: string;
  /** one strong sentence */
  lead?: string;
  /** ways of looking at the artwork: it changes with the one that is chosen (the first, to begin with) */
  choices?: { id: string; name: string }[];
  /** two or three short lines */
  points?: string[];
  /** the technologies that float round the sculpture (icon and name, nothing else), and where */
  tech?: TechId[];
  spots?: LabelSpot[];
  links?: Link[];
  /** something opens over it: a case study at <path>/case-study (its pages: content/studies), or the album gallery */
  study?: Study;
  /** two short lines for the navigation: what and when, and what it was about */
  brief: [string, string];
  /** in the selector of a stop with several entries: its name, what John was or it is, and when */
  tab?: { name: string; what: string; when: string };
  /** one line describing the artwork, for people who can't see it */
  art: string;
}

export interface Stop {
  n: string;
  id: string;
  /** its name in the navigation */
  label: string;
  theme: Theme;
  entries: Entry[];
}

export const STOPS: Stop[] = [
  {
    n: '01',
    id: 'home',
    label: 'Home',
    theme: 'dark',
    entries: [
      {
        id: 'home',
        path: '/',
        word: 'JOHN NGUYEN',
        scene: 'dessert',
        title: 'John Nguyen',
        role: 'Software Engineer.',
        lead: 'Building software since 2017, from Roblox games to AI document processing and production systems used by 200+ workers.',
        points: ['Computer Science at the University of Guelph.'],
        brief: ['Software Engineer', 'Computer Science at the University of Guelph'],
        art: 'A crème brûlée with a tiny whipped-cream seal lying on the caramel. A strawberry leans beside it, with a spoon and a small iced matcha behind the ramekin.',
      },
    ],
  },
  {
    n: '02',
    id: 'karbon',
    label: 'Karbon',
    theme: 'light',
    entries: [
      {
        id: 'karbon',
        path: '/karbon',
        word: 'KARBON',
        scene: 'karbon',
        title: 'Karbon Digital',
        role: 'AI Engineer',
        context: 'AI document processing, Toronto',
        period: 'May to August 2026',
        lead: 'Raised AI answer accuracy from 60% to 85% by fixing how the system read tables and figures in scanned documents.',
        points: [
          'Built retrieval across 10,000+ scanned pages.',
          'Added automated checks that catch unreliable answers.',
          'Built eight AI code review agents that cut review time by 20%.',
        ],
        tech: ['textract', 'python', 'flask', 'react', 'typescript', 'docker'],
        spots: [{ at: [1.3, 1.56, 0] }, { at: [-1.16, 1.42, 0.1] }, { at: [1.5, 1.14, 0] }, { at: [-1.0, 1.02, 0.1] }, { at: [0.76, 1.5, -0.1] }, { at: [-1.42, 0.78, 0] }],
        study: {
          by: ['AI Engineer', 'May to August 2026', 'Toronto'],
          lead: 'I worked on a platform that reads scanned documents and answers questions about them.',
          best: { from: '60%', value: '85%', says: 'of questions answered correctly' },
        },
        brief: ['AI Engineer, 2026', 'Document intelligence and retrieval'],
        art: 'A large scanned document under an oversized magnifying glass. The lens clears the page beneath it, and an answer slip shows what it found and where.',
      },
    ],
  },
  {
    n: '03',
    id: 'kal',
    label: 'Kal-Polymers',
    theme: 'dark',
    entries: [
      {
        id: 'kal',
        path: '/kal-polymers',
        word: 'KAL-POLYMERS',
        scene: 'kal',
        title: 'Kal-Polymers',
        role: 'Software Engineer',
        context: 'Plastics recycling, Mississauga',
        period: 'September to December 2025',
        lead: 'Built real-time dashboards that helped 200+ workers monitor nine production lines across 20 factory-floor displays.',
        points: [
          'Automated 12+ production reports, saving an estimated 10 hours of work a week.',
          'Prototyped a classifier that recognized contaminated plastic with 78% accuracy, for a proposal projected to save $150,000 a year.',
        ],
        tech: ['python', 'pytorch', 'postgresql', 'react', 'flask', 'raspberrypi'],
        spots: [{ at: [-1.08, 1.5, 0] }, { at: [-1.3, 1.16, 0] }, { at: [1.16, 1.54, 0] }, { at: [1.4, 1.24, 0] }, { at: [1.12, 0.94, 0] }, { at: [-0.98, 0.84, -0.2] }],
        study: {
          by: ['Software Engineer', 'September to December 2025', 'Mississauga'],
          lead: 'I built the dashboards that show a plastics recycling plant what its production lines are doing, and the pipeline behind the numbers.',
          best: { value: '200+', says: 'workers monitoring nine production lines on 20 factory-floor displays' },
        },
        brief: ['Software Engineer, 2025', 'Live dashboards for a recycling plant'],
        art: 'A compact conveyor with an inspection camera. The camera looks at each piece, a dashboard names it, and it goes to one of two bins: plastic or contaminant.',
      },
    ],
  },
  {
    n: '04',
    id: 'earlier',
    label: 'Earlier Work',
    theme: 'light',
    entries: [
      {
        id: 'guelph',
        path: '/earlier/guelph',
        tab: { name: 'University of Guelph', what: 'IT Help Desk Analyst', when: '2025' },
        word: 'GUELPH',
        scene: 'guelph',
        title: 'University of Guelph',
        role: 'IT Help Desk Analyst',
        context: 'Guelph, Ontario',
        period: 'May to August 2025',
        lead: 'Resolved 50+ support requests a day with a 4.8/5 satisfaction rating.',
        points: [
          'Restored locked accounts and multi-factor sign-in at a university of 29,000+ students.',
          'Fixed Excel and other Microsoft Office problems, and explained what went wrong.',
        ],
        tech: ['excel', 'office', 'mfa'],
        spots: [{ at: [1.04, 1.32, 0] }, { at: [-1.1, 1.24, 0] }, { at: [1.3, 0.92, 0] }],
        brief: ['IT Help Desk Analyst, 2025', '50+ support requests a day'],
        art: 'A small support ticket printer beside a service bell. The bell prints a ticket, and a stamp marks it resolved.',
      },
      {
        id: 'code-ninjas',
        path: '/earlier/code-ninjas',
        tab: { name: 'Code Ninjas', what: 'Assistant Center Director', when: '2023 to 2024' },
        word: 'CODE NINJAS',
        scene: 'codeninjas',
        title: 'Code Ninjas',
        role: 'Assistant Center Director and Coding Instructor',
        context: 'Brampton, Ontario',
        period: 'April 2023 to June 2024',
        lead: 'Taught 100+ students to program, then was promoted to coordinate the other instructors.',
        points: ['Taught Python, JavaScript, Java and C.', 'Adapted each lesson to how the student in front of me learned best.'],
        tech: ['python', 'javascript', 'java', 'c'],
        spots: [{ at: [-1.0, 1.3, 0] }, { at: [1.16, 1.42, -0.1] }, { at: [-0.62, 1.06, 0] }, { at: [1.34, 0.98, 0] }],
        brief: ['Coding Instructor, 2023 to 2024', 'Taught 100+ students'],
        art: 'A small classroom workstation. Blocks of code in front of the computer build an obstacle course on its screen, one line at a time.',
      },
      {
        id: 'roblox',
        path: '/earlier/roblox',
        tab: { name: 'Roblox', what: 'Independent Game Developer', when: '2017 to 2019' },
        word: 'ROBLOX',
        scene: 'roblox',
        title: 'Roblox',
        role: 'Independent Game Developer',
        period: 'January 2017 to December 2019',
        // a word joiner after the hyphen: the word stays on one line
        lead: 'Built obbys, published a solo RPG with 4,500+ visits and co-\u2060developed three multiplayer games.',
        points: ['The RPG is inspired by the band Gorillaz.', 'Scripted the gameplay in Lua and modelled my own 3D assets.'],
        tech: ['lua', 'robloxstudio', 'blender'],
        spots: [{ at: [0.16, 1.62, 0] }, { at: [-1.08, 1.5, 0] }, { at: [1.52, 0.72, 0] }],
        links: [{ label: 'Play Gorillaz on Roblox', href: 'https://www.roblox.com/games/832108181/Gorillaz', preview: 'roblox-game' }],
        brief: ['Game Developer, 2017 to 2019', '4,500+ visits on a solo RPG'],
        art: 'A small floating obstacle course made of blocks. A blocky figure jumps, misses, and starts again at the last checkpoint.',
      },
    ],
  },
  {
    n: '05',
    id: 'study-pet',
    label: 'Study Pet',
    theme: 'dark',
    entries: [
      {
        id: 'study-pet',
        path: '/study-pet',
        word: 'STUDY PET',
        scene: 'studypet',
        title: 'Chiikawa Desktop Study Pet',
        context: 'Personal project, in beta testing',
        period: 'September 2026 to present',
        lead: 'A desktop companion that asks questions about your own study material at random moments while you work.',
        points: [
          'The questions come from an AI model that runs on your own computer.',
          'Released a test build to 15 users who studied for exams with it.',
        ],
        tech: ['cpp20', 'qt', 'ollama', 'cmake'],
        spots: [{ at: [-0.3, 1.62, -0.1] }, { at: [-1.28, 1.24, 0] }, { at: [1.42, 0.62, 0] }, { at: [-1.36, 0.66, 0] }],
        study: {
          by: ['Personal project', 'September 2026 to present', 'Windows and macOS'],
          lead: 'A desktop pet that reads your study material and quizzes you on it at random moments while you work.',
          best: { value: '15', says: 'people studied for their exams with the test build' },
        },
        brief: ['Personal project, 2026', 'A desktop pet that quizzes you'],
        art: 'A laptop with study notes and a small desktop pet on its screen. A question card comes out of the app with three answers to choose from.',
      },
    ],
  },
  {
    n: '06',
    id: 'aasha',
    label: 'Aasha',
    theme: 'light',
    entries: [
      {
        id: 'aasha',
        path: '/aasha',
        word: 'AASHA',
        scene: 'aasha',
        title: 'Aasha',
        role: 'Team lead, team of four',
        context: 'GenAI Genesis 2026, Toronto',
        period: 'March 2026',
        lead: 'A hackathon prototype that checks in on expecting mothers by text message, so any phone can reach a healthcare team.',
        points: [
          'Led the team that built the SMS check-ins and the health workers’ dashboard.',
          'Used retrieval to ground risk scores in WHO maternal health guidelines and patient history.',
        ],
        tech: ['twilio', 'fastapi', 'claude', 'postgresql', 'react'],
        spots: [{ at: [-1.24, 1.62, 0] }, { at: [-1.36, 1.02, 0] }, { at: [1.12, 1.68, 0] }, { at: [1.42, 1.26, 0] }, { at: [1.5, 0.5, 0] }],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/aasha-ez5c4u', preview: 'aasha-devpost' },
          { label: 'GitHub', href: 'https://github.com/arjunmenon17/Aasha', preview: 'repo-aasha' },
          { label: 'Demo video', href: 'https://www.youtube.com/watch?v=6VcOOIesIVM', preview: 'aasha-video' },
        ],
        study: {
          by: ['Team lead, team of four', '13 to 15 March 2026', 'GenAI Genesis, Toronto'],
          lead: 'A hackathon prototype that checks in on expecting mothers by text message and tells a health worker when something looks wrong.',
          best: { value: 'One weekend', says: 'from an empty repository to a working prototype, leading a team of four' },
        },
        brief: ['Team lead, 2026', 'Maternal health check-ins over SMS'],
        art: 'A large mobile phone with real buttons beside a small clinical dashboard. A message sent from the phone updates a row on the dashboard.',
      },
    ],
  },
  {
    n: '07',
    id: 'chromaticity',
    label: 'Chromaticity',
    theme: 'dark',
    entries: [
      {
        id: 'chromaticity',
        path: '/chromaticity',
        word: 'CHROMATICITY',
        scene: 'chromaticity',
        title: 'Chromaticity',
        award: '3rd Place, DandyHacks 2025',
        context: 'University of Rochester, New York. Team of two',
        period: 'November 2025',
        lead: 'A fitness game that turns running and jumping into in-game movement, with a physical controller for aiming and shooting.',
        points: [
          'Designed as a fun way to stay physically active.',
          'I built the browser game and the webcam tracking that detects a jump.',
          'My teammate built the ESP32 controller for running and shooting.',
        ],
        tech: ['threejs', 'tensorflow', 'nextjs', 'typescript', 'espressif'],
        spots: [{ at: [0.74, 1.6, -0.1] }, { at: [-1.36, 1.34, 0] }, { at: [1.5, 1.3, 0] }, { at: [-0.02, 1.44, -0.1] }, { at: [0.72, 0.42, 0.1] }],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/chromaticity-zh8tyc', preview: 'chromaticity-devpost' },
          { label: 'GitHub', href: 'https://github.com/nguyenj1863/Chromaticity', preview: 'repo-chromaticity' },
        ],
        study: {
          by: ['Game developer, team of two', '14 to 16 November 2025', 'University of Rochester, New York'],
          lead: 'A browser game you play by running on the spot, jumping and aiming with a controller in your hand.',
          best: { value: '3rd place', says: 'at DandyHacks 2025' },
        },
        brief: ['3rd Place, DandyHacks 2025', 'A game you play by moving'],
        art: 'A handheld controller pointed at a screen. Behind the screen is a cave from the real game, with a runner, a gap to jump and a crystal to shoot. A small bronze cup stands on top.',
      },
    ],
  },
  {
    n: '08',
    id: 'more',
    label: 'GreenShift',
    theme: 'light',
    entries: [
      {
        id: 'greenshift',
        path: '/more/greenshift',
        tab: { name: 'GreenShift', what: 'Neighbourhood map', when: '2025' },
        word: 'GREENSHIFT',
        scene: 'greenshift',
        title: 'GreenShift',
        context: 'Hack the 6ix 2025, Toronto. Team of four',
        period: 'July 2025',
        lead: 'A map prototype that compares Toronto’s neighbourhoods by green space, rent and new development to show where change could push residents out.',
        choices: [
          { id: 'green', name: 'Green space' },
          { id: 'rent', name: 'Rent' },
          { id: 'new', name: 'Development' },
        ],
        points: [
          'Wrote the Flask server that reads the city’s open data on parks, permits and housing, and finished the map.',
          'Built at my first hackathon, with three other first-timers.',
        ],
        tech: ['mapbox', 'flask', 'react', 'python', 'gemini'],
        spots: [{ at: [1.4, 1.52, 0] }, { at: [-1.4, 1.42, 0] }, { at: [1.24, 1.1, 0.1] }, { at: [-0.98, 1.04, 0.1] }, { at: [0.86, 1.38, -0.1] }],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/greenshift-kxpn9v', preview: 'greenshift-devpost' },
          { label: 'GitHub', href: 'https://github.com/ZainNizami/GreenShift', preview: 'repo-greenshift' },
        ],
        brief: ['Hack the 6ix, 2025', 'Comparing Toronto’s neighbourhoods'],
        art: 'A small model of downtown Toronto on the lake, with the CN Tower, a domed stadium and a train that circles the city. It changes with the category: green space, rent or development.',
      },
      {
        id: 'this-website',
        path: '/more/this-website',
        tab: { name: 'This Website', what: 'Personal project', when: '2026' },
        word: 'THIS SITE',
        scene: 'website',
        title: 'This Website',
        context: 'Personal project',
        period: '2026',
        lead: 'Models scripted in Python and Blender, drawn in the browser as ink illustrations by custom shaders.',
        points: ['The letters run on a small physics engine made for them.', 'Every section has its own page and stays readable without 3D.'],
        tech: ['threejs', 'blender', 'nextjs', 'typescript'],
        spots: [{ at: [1.42, 1.36, 0] }, { at: [-1.42, 1.3, 0] }, { at: [1.28, 0.78, 0.1] }, { at: [-1.08, 0.7, 0.1] }],
        links: [{ label: 'GitHub', href: 'https://github.com/nguyenj1863/john-website', preview: 'repo-website' }],
        brief: ['Personal project, 2026', 'How its sculptures are drawn'],
        art: 'The dessert from the homepage with a gate across it. On one side is the bare 3D model, on the other the finished drawing.',
      },
    ],
  },
  {
    n: '09',
    id: 'music',
    label: 'Music',
    theme: 'dark',
    entries: [
      {
        id: 'music',
        path: '/music',
        word: 'MUSIC',
        scene: 'music',
        title: 'On repeat.',
        study: { title: 'All albums', lead: 'Each cover opens the album on Spotify.', at: '/albums' },
        brief: ['On repeat', 'Albums, on Spotify'],
        art: 'A wooden crate of records with their covers in full colour. One stands in front with its record half out of the sleeve.',
      },
    ],
  },
  {
    n: '10',
    id: 'contact',
    label: 'Contact',
    theme: 'light',
    entries: [
      {
        id: 'contact',
        path: '/contact',
        word: 'CONTACT',
        scene: 'contact',
        title: 'Let’s talk.',
        brief: ['Get in touch', 'Email, LinkedIn and GitHub'],
        art: 'A receipt printer with my contact details on the receipt, beside an almost finished iced matcha and an almost empty ramekin. The small cream seal rests beside the printer.',
      },
    ],
  },
];

export const ENTRIES: Entry[] = STOPS.flatMap((s) => s.entries);

export const STUDY = '/case-study';

/** the address of what opens over an entry */
export const studyOf = (e: Entry) => e.path + (e.study?.at ?? STUDY);
/** its headline, and what a tab or a search result calls it */
export const headOf = (e: Entry) => e.study?.title ?? e.title;
export const nameOf = (e: Entry) => e.study?.title ?? `${e.title} case study`;

/** the entries that have a case study, in order */
export const STUDIED = ENTRIES.filter((e) => e.study && !e.study.at);

export interface Located {
  stop: Stop;
  stopIndex: number;
  entry: Entry;
  entryIndex: number;
  /** its case study (or the gallery) is open */
  study: boolean;
}

/** find the stop and entry for a URL path ('/' included); null when the path is not one */
export function locate(path: string): Located | null {
  const p = path.replace(/\/+$/, '') || '/';
  for (const [stopIndex, stop] of STOPS.entries()) {
    for (const [entryIndex, entry] of stop.entries.entries()) {
      const study = !!entry.study && p === studyOf(entry);
      if (study || p === entry.path) return { stop, stopIndex, entry, entryIndex, study };
    }
    // a group's own path (e.g. /earlier) opens its first entry
    if (stop.entries.length > 1 && p === `/${stop.id}`) return { stop, stopIndex, entry: stop.entries[0], entryIndex: 0, study: false };
  }
  return null;
}

/** the two indexes at the top of the page: which entries they list, group by group */
export const INDEXES = {
  work: ['karbon', 'kal', 'earlier'].map((id) => STOPS.find((s) => s.id === id)!),
  projects: ['study-pet', 'aasha', 'chromaticity', 'more'].map((id) => STOPS.find((s) => s.id === id)!),
};
