import type { TechId } from './tech';

/**
 * The site is a sequence of stops, one full-screen scene each. A stop holds
 * one entry, or a few (Earlier Experience, Other Creations) that the visitor
 * can pick between; scrolling always moves to the next stop.
 *
 * Every figure here comes from John's résumé or his brief. Prototypes are
 * called prototypes, projections are called projections, and a number that
 * is not in those sources does not belong here.
 */

export type Theme = 'dark' | 'light';

/** which 3D scene draws an entry */
export type SceneKey =
  | 'matcha'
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
  | 'beyond'
  | 'contact';

export interface Link {
  label: string;
  href: string;
}

export interface Entry {
  id: string;
  /** URL path */
  path: string;
  /** the physical lettering on the plinth */
  word: string;
  scene: SceneKey;
  /** small label above the title */
  kicker: string;
  title: string;
  role?: string;
  /** dates as written on the page */
  period?: string;
  place?: string;
  /** event, organisation note or project type */
  context?: string;
  /** most important recognition, shown first */
  award?: string;
  /** 15–30 words */
  summary: string;
  /** two or three short lines */
  points?: string[];
  /** a caveat that must accompany the entry (prototype, synthetic data) */
  note?: string;
  tech?: TechId[];
  techLabel?: string;
  links?: Link[];
  linkNote?: string;
  /** one line describing the artwork, for screen readers and the still images */
  art: string;
  /** label in the stop's selector, for grouped stops */
  tab?: string;
}

export interface Stop {
  n: string;
  id: string;
  /** timeline label */
  label: string;
  theme: Theme;
  entries: Entry[];
}

export const STOPS: Stop[] = [
  {
    n: '01',
    id: 'home',
    label: 'Introduction',
    theme: 'dark',
    entries: [
      {
        id: 'home',
        path: '/',
        word: 'JOHN NGUYEN',
        scene: 'matcha',
        kicker: 'Introduction',
        title: 'John Nguyen',
        summary: 'Software Engineer. Computer Science @ Guelph. Matcha enthusiast.',
        art: 'An iced matcha latte makes itself above the name: a scoop taps powder into a bowl, a bamboo whisk froths it, ice drops into the glass, milk pours in and a thin green stream marbles through it.',
      },
    ],
  },
  {
    n: '02',
    id: 'karbon',
    label: 'Karbon Digital',
    theme: 'light',
    entries: [
      {
        id: 'karbon',
        path: '/karbon',
        word: 'KARBON',
        scene: 'karbon',
        kicker: 'Experience',
        title: 'Karbon Digital',
        context: 'AI document processing startup',
        role: 'AI Engineer',
        period: 'May 2026 – August 2026',
        place: 'Toronto, Ontario',
        summary: 'Improved AI answer accuracy from 60% to 85% by helping software read complex scanned documents more reliably.',
        points: [
          'Built retrieval across 10,000+ scanned pages.',
          'Developed 19 AI evaluation metrics that show where models fail.',
          'Built eight AI code-review agents that cut pull request review time by 20%.',
        ],
        tech: ['python', 'flask', 'react', 'typescript', 'textract', 'docker'],
        art: 'An optometrist’s phoropter tries lens after lens on a blurry scanned page until a green lens clicks into place, the table on the page comes into focus and an accuracy dial climbs from 60% to 85%.',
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
        kicker: 'Experience',
        title: 'Kal-Polymers',
        context: 'Plastics recycling',
        role: 'Software Engineer',
        period: 'September 2025 – December 2025',
        place: 'Mississauga, Ontario',
        summary: 'Built live dashboards that helped 200+ workers monitor nine production lines across 20 factory-floor displays.',
        points: [
          'Prototyped computer vision that spots contaminated plastic, with 78% classification accuracy.',
          'Automated 12+ production reports, saving staff about 10 hours a week.',
        ],
        note: 'The inspection model was a prototype. It supported a waste-reduction proposal with projected savings of $150,000 a year.',
        tech: ['python', 'flask', 'react', 'postgresql', 'pytorch', 'pandas'],
        art: 'A miniature recycling line: flakes ride a conveyor under an inspection camera that boxes a contaminated one in green, while nine factory buildings grow into the bars of a live chart.',
      },
    ],
  },
  {
    n: '04',
    id: 'earlier',
    label: 'Earlier Experience',
    theme: 'light',
    entries: [
      {
        id: 'guelph',
        path: '/earlier/guelph',
        tab: 'University of Guelph',
        word: 'GUELPH',
        scene: 'guelph',
        kicker: 'Earlier experience',
        title: 'University of Guelph',
        role: 'IT Help Desk Analyst',
        period: 'May 2025 – August 2025',
        place: 'Guelph, Ontario',
        summary: 'Resolved 50+ technical support requests a day for a university of 29,000+ students, while maintaining a 4.8/5 satisfaction rating.',
        art: 'An IT-support claw machine: a green claw fishes padlocks, Wi-Fi signals and password stars out of a pile of everyday problems and drops each one down a chute, where it comes out as a green check mark.',
      },
      {
        id: 'code-ninjas',
        path: '/earlier/code-ninjas',
        tab: 'Code Ninjas',
        word: 'CODE NINJAS',
        scene: 'codeninjas',
        kicker: 'Earlier experience',
        title: 'Code Ninjas',
        role: 'Assistant Center Director / Coding Instructor',
        period: 'April 2023 – June 2024',
        summary: 'Taught 100+ students to build games and write code before being promoted to coordinate instructors.',
        tech: ['python', 'javascript', 'java', 'c'],
        techLabel: 'Languages taught',
        art: 'A small inventor in oversized goggles snaps a green while(true) block into a program. The blocks multiply until they bury the inventor, a hand reaches out of the pile and pulls the green block, and everything stops.',
      },
      {
        id: 'roblox',
        path: '/earlier/roblox',
        tab: 'Roblox',
        word: 'ROBLOX',
        scene: 'roblox',
        kicker: 'Earlier experience',
        title: 'Roblox',
        role: 'Independent Game Developer',
        period: 'January 2017 – December 2019',
        summary: 'Published a solo game with 10,000+ plays and co-\u2060developed three multiplayer games in Lua.',
        tech: ['lua', 'robloxstudio'],
        links: [{ label: 'Play one of my games', href: 'https://www.roblox.com/games/832108181/Gorillaz' }],
        art: 'A tiny block-shaped player runs a musical obstacle course of piano keys, drum pads and speakers while a big green editor cursor builds the platform they are about to fall from.',
      },
    ],
  },
  {
    n: '05',
    id: 'study-pet',
    label: 'Desktop Study Pet',
    theme: 'dark',
    entries: [
      {
        id: 'study-pet',
        path: '/study-pet',
        word: 'STUDY PET',
        scene: 'studypet',
        kicker: 'Featured project',
        title: 'Chiikawa\u00a0— Desktop Study Assistant', // the dash stays with the name when it wraps
        context: 'Personal project · in beta testing',
        period: 'November 2026 – present',
        summary: 'A desktop companion that turns your study materials into surprise quizzes throughout the day, powered by AI running locally.',
        points: ['Creates personalized study plans.', 'Runs its AI features on your own computer.', 'Released for beta testing to 15 users.'],
        tech: ['cpp20', 'qt', 'docker', 'ollama'],
        linkNote: 'The source is private for now.',
        art: 'Words and diagrams lift off an open textbook into a computer. A little later a quiz window springs out from behind the screen, the right answer key turns green and the question folds into a flashcard.',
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
        kicker: 'Featured project',
        title: 'Aasha',
        context: 'GenAI Genesis 2026 · Toronto',
        period: 'March 2026',
        summary: 'Led a four-person team building an SMS-based maternal health triage prototype for communities with unreliable internet.',
        points: [
          'Grounded risk assessments in WHO guidelines and patient history using retrieval-augmented generation.',
          'Built a dashboard for community health workers.',
        ],
        note: 'A hackathon prototype, shown with synthetic data. It is not a medical device and has not been clinically validated.',
        tech: ['python', 'fastapi', 'react', 'typescript', 'postgresql', 'claude'],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/aasha-ez5c4u' },
          { label: 'GitHub', href: 'https://github.com/arjunmenon17/Aasha' },
          { label: 'Demo video', href: 'https://www.youtube.com/watch?v=6VcOOIesIVM' },
        ],
        art: 'A text message leaves a basic phone, folds into a green paper airplane to cross a gap where there is no internet, and lands where reference documents open into a calm dashboard.',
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
        kicker: 'Featured project',
        title: 'Chromaticity',
        context: 'DandyHacks 2025 · University of Rochester',
        period: 'November 2025',
        award: '3rd Place — Interactive & Entertainment Game Design',
        summary: 'A fitness game that turns running, jumping and controller-based shooting into an arcade experience.',
        points: [
          'I built the browser game and its webcam jump detection.',
          'My teammate built the ESP32 handheld controller for running and shooting.',
        ],
        tech: ['nextjs', 'typescript', 'tensorflow', 'threejs'],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/chromaticity-zh8tyc' },
          { label: 'GitHub', href: 'https://github.com/nguyenj1863/Chromaticity' },
        ],
        art: 'An arcade boss battle: a small runner sprints on a treadmill, jumps an obstacle the webcam sees coming and fires coloured bursts from a handheld controller at floating targets, until a bronze trophy appears.',
      },
    ],
  },
  {
    n: '08',
    id: 'other',
    label: 'Other Creations',
    theme: 'light',
    entries: [
      {
        id: 'greenshift',
        path: '/other/greenshift',
        tab: 'GreenShift',
        word: 'GREENSHIFT',
        scene: 'greenshift',
        kicker: 'Other creations',
        title: 'GreenShift',
        context: 'Hack the 6ix 2025 · Toronto',
        period: 'July 2025',
        summary:
          'An interactive map that scores Toronto neighbourhoods on green space, rent pressure and development activity, and flags where redevelopment risks being inequitable and carbon-intensive.',
        points: ['Built with three other first-time hackers at my first hackathon.'],
        note: 'The city in the artwork is an illustration: not to scale, and it shows no real scores or outcomes.',
        tech: ['python', 'flask', 'react', 'gemini'],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/greenshift-kxpn9v' },
          { label: 'GitHub', href: 'https://github.com/ZainNizami/GreenShift' },
        ],
        art: 'A miniature Toronto seen from the lake breathes: buildings rise from the ground, cars, a streetcar and a ferry start moving, a dotted grid sweeps the city, then trees spread, a green trail opens along the water and the city turns green.',
      },
      {
        id: 'this-website',
        path: '/other/this-website',
        tab: 'This website',
        word: 'THIS SITE',
        scene: 'website',
        kicker: 'Other creations',
        title: 'This website',
        context: 'Personal project',
        period: '2026',
        summary:
          'A portfolio drawn in dots: Blender models become blue-noise stipple in the browser, lit by custom shaders, in one persistent WebGL stage that never reloads.',
        points: ['Every model is built by a Blender Python script.', 'All text stays in plain, accessible HTML.'],
        tech: ['nextjs', 'react', 'typescript', 'threejs', 'blender'],
        links: [{ label: 'GitHub', href: 'https://github.com/nguyenj1863/john-website' }],
        art: 'The site taking itself apart: an editor types the code that makes the picture, a teapot is lathed into a wireframe, dots rain onto it and the shader lights them into stipple. Then its mesh, its bare dots and its finished surface stand side by side and turn together.',
      },
    ],
  },
  {
    n: '09',
    id: 'beyond',
    label: 'Beyond Coding',
    theme: 'dark',
    entries: [
      {
        id: 'beyond',
        path: '/beyond',
        word: 'AFTER HOURS',
        scene: 'beyond',
        kicker: 'Beyond coding',
        title: 'Off the clock',
        summary:
          'When I’m not coding, I’m sketching, flipping through records or trying a new matcha spot. I also make far too many playlists, with a soft spot for hip-\u2060hop and R&B.',
        points: ['I started programming by making games on Roblox.'],
        art: 'A floating still life of what I do off the clock: a pencil sketches in a spiral sketchbook, a bamboo whisk froths a bowl of matcha, and headphones keep the beat while a record turns beside its sleeve. The sleeve shows one of my favourite albums, printed in dots in its own colours, or what I’m playing when Last.fm says, and turns over to the next.',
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
        kicker: 'Contact',
        title: 'Let’s get in touch.',
        summary: 'The quickest way to reach me is by email. I’m also on LinkedIn and GitHub.',
        art: 'The matcha glass from the start, almost finished: three melting ice cubes, a paper straw and traces of green. A receipt slides in beside it with my name, LinkedIn and GitHub; its green stub, my email, tears off, folds itself into a paper airplane and flies round the glass into an envelope, which folds itself shut. The envelope, a contact card and a branch glyph float nearby as Email, LinkedIn and GitHub.',
      },
    ],
  },
];

export const ENTRIES: Entry[] = STOPS.flatMap((s) => s.entries);

export interface Located {
  stop: Stop;
  stopIndex: number;
  entry: Entry;
  entryIndex: number;
}

/** find the stop and entry for a URL path ('/' included); null when the path is not a stop */
export function locate(path: string): Located | null {
  const p = path.replace(/\/+$/, '') || '/';
  for (const [stopIndex, stop] of STOPS.entries()) {
    const entryIndex = stop.entries.findIndex((e) => e.path === p);
    if (entryIndex >= 0) return { stop, stopIndex, entry: stop.entries[entryIndex], entryIndex };
    // a group's own path (e.g. /earlier) opens its first entry
    if (stop.entries.length > 1 && p === `/${stop.id}`) return { stop, stopIndex, entry: stop.entries[0], entryIndex: 0 };
  }
  return null;
}

/** the first project stop: the Projects shortcut */
export const PROJECTS_STOP = STOPS.findIndex((s) => s.id === 'study-pet');
