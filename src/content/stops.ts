import type { TechUse } from './tech';
import type { LabelKind, LabelSpot } from '@/lib/stage/labels';

/**
 * The site is a row of stops, one platform each. A stop holds one entry, or a
 * few (Earlier Work, More Projects) that the visitor picks between; scrolling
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
  | 'music'
  | 'contact';

export interface Link {
  label: string;
  href: string;
  /** what comes up beside it before it is followed (content/previews.ts) */
  preview?: string;
}

/** a case study's headline, and the sentence that says what it is about */
export interface Study {
  title: string;
  lead: string;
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
  lead: string;
  /** two or three short lines */
  points?: string[];
  tech?: TechUse[];
  /** what the floating technologies look like here, and where they float */
  labels?: LabelKind;
  spots?: LabelSpot[];
  links?: Link[];
  /** it has a case study at <path>/case-study (its pages: content/studies) */
  study?: Study;
  /** two short lines for the navigation: what and when, and what it was about */
  brief: [string, string];
  /** label in the stop's selector, for grouped stops */
  tab?: string;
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
        scene: 'matcha',
        title: 'John Nguyen',
        role: 'Software Engineer.',
        lead: 'I started building games on Roblox in 2017. Since then, I’ve built AI systems, factory software and a desktop pet that quizzes you.',
        points: ['Computer Science at the University of Guelph.'],
        brief: ['Software Engineer', 'Computer Science at the University of Guelph'],
        art: 'A matcha station on a round platform: a bamboo whisk works in a ceramic bowl beside a tin of matcha, a spoon and a tall glass of ice. The name John Nguyen stands along the front in loose letters.',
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
        title: 'Karbon Digital',
        role: 'AI Engineer',
        context: 'AI document processing startup, Toronto',
        period: 'May 2026 to August 2026',
        lead: 'I improved AI answer accuracy from 60% to 85% by fixing how the system read tables and figures in scanned documents.',
        points: [
          'Built retrieval across 10,000+ scanned pages.',
          'Developed automated checks for unreliable AI answers.',
          'Built eight AI code review agents that reduced review time by 20%.',
        ],
        labels: 'page',
        tech: [
          { id: 'textract', how: 'Extracted tables and figures from scanned documents.' },
          { id: 'python', how: 'Built document processing and retrieval pipelines.' },
          { id: 'flask', how: 'Built 25+ API endpoints for the document platform.' },
          { id: 'react', how: 'Built the views that show how reliable an AI answer is.' },
          { id: 'typescript', how: 'Wrote the React side of the platform in it.' },
          { id: 'googlecloud', how: 'Google Vision read the documents before I moved them to Textract.' },
          { id: 'docker', how: 'Ran the services the same way on every machine.' },
        ],
        spots: [{ at: [1.66, 1.46, 0.1] }, { at: [-1.06, 1.6, 0] }, { at: [1.72, 1.12, 0.2] }, { at: [-1.5, 1.22, 0.1] }, { at: [1.74, 0.8, 0.25] }, { at: [1.66, 0.46, 0.35] }, { at: [-0.4, 1.5, -0.1] }],
        study: {
          title: 'Making scanned documents searchable',
          lead: 'Karbon Digital’s AI answers questions about scanned documents. It got four out of ten wrong, and the reason turned out to be the reading, not the thinking.',
        },
        brief: ['AI Engineer · 2026', 'Document intelligence and retrieval'],
        art: 'A small mechanical document processor: rollers pull a scanned invoice under a green light, the machine sorts it into dates, amounts and table rows, and an arm picks out one sentence and hands it back highlighted.',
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
        period: 'September 2025 to December 2025',
        lead: 'Built real-time dashboards that helped 200+ workers monitor nine production lines across 20 factory-floor displays.',
        points: [
          'Automated 12+ production reports, saving staff an estimated 10 hours a week.',
          'Prototyped a classifier that spots contaminated plastic with 78% accuracy. It backed a proposal projected to save $150,000 a year.',
        ],
        labels: 'tag',
        tech: [
          { id: 'postgresql', how: 'Stored and queried production data from manufacturing lines.' },
          { id: 'raspberrypi', how: 'Powered real-time dashboards across factory displays.' },
          { id: 'react', how: 'Built the dashboards workers read on the floor.' },
          { id: 'flask', how: 'Served production data to the dashboards.' },
          { id: 'pytorch', how: 'Trained the prototype that spots contaminated plastic.' },
          { id: 'pandas', how: 'Prepared the numbers for 12+ automated reports.' },
          { id: 'python', how: 'Tied the data, the reports and the classifier together.' },
        ],
        spots: [{ at: [1.8, 1.2, 0.1] }, { at: [1.88, 0.9, 0.2] }, { at: [1.72, 0.6, 0.3] }, { at: [1.6, 0.3, 0.42] }, { at: [-0.42, 1.38, -0.1] }, { at: [-1.46, 0.84, 0.15] }, { at: [-1.3, 1.3, 0] }],
        study: {
          title: 'Keeping bad data off the factory floor',
          lead: 'Kal-Polymers recycles plastic on nine production lines. I built the screens that show 200+ workers what those lines are doing, and the checks behind the numbers.',
        },
        brief: ['Software Engineer · 2025', 'Live dashboards for a recycling plant'],
        art: 'A miniature recycling line: plastic rides a conveyor under an inspection camera, a robotic arm lifts out the contaminated piece, and a dashboard wired to the line counts what passes.',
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
        tab: 'University of Guelph',
        word: 'GUELPH',
        scene: 'guelph',
        title: 'University of Guelph',
        role: 'IT Help Desk Analyst',
        context: 'Guelph, Ontario',
        period: 'May 2025 to August 2025',
        lead: 'Resolved 50+ support requests a day while maintaining a 4.8/5 satisfaction rating.',
        points: [
          'Got people back into locked accounts and through MFA, at a university of 29,000+ students.',
          'Fixed Excel and other Microsoft Office problems, and explained what went wrong.',
        ],
        labels: 'key',
        tech: [
          { id: 'excel', how: 'Fixed spreadsheet problems for students, faculty and staff.' },
          { id: 'office', how: 'Troubleshot Word, Outlook and PowerPoint too.' },
          { id: 'mfa', how: 'Got people signed in again after a new phone or a lost code.' },
        ],
        brief: ['IT Help Desk Analyst · 2025', '50+ support requests a day'],
        art: 'A help desk. A printer feeds support tickets up an easel, a stamp comes down on each one and leaves RESOLVED in green, and the pile grows beside a small keyboard and a desk bell.',
      },
      {
        id: 'code-ninjas',
        path: '/earlier/code-ninjas',
        tab: 'Code Ninjas',
        word: 'CODE NINJAS',
        scene: 'codeninjas',
        title: 'Code Ninjas',
        role: 'Assistant Center Director and Coding Instructor',
        context: 'Brampton, Ontario',
        period: 'April 2023 to June 2024',
        lead: 'I taught 100+ students to code, then was promoted to coordinate the other instructors.',
        points: ['Taught Python, JavaScript, Java and C.', 'Adapted each lesson to how the student in front of me learned best.'],
        labels: 'block',
        tech: [
          { id: 'python', how: 'Taught it to students writing their first programs.' },
          { id: 'javascript', how: 'Taught it by building small games.' },
          { id: 'java', how: 'One of the four languages I taught.' },
          { id: 'c', how: 'The lowest-level language I taught.' },
        ],
        spots: [{ at: [1.55, 1.42, 0] }, { at: [-1.4, 1.42, 0] }, { at: [1.7, 1.06, 0.12] }, { at: [1.52, 0.7, 0.24] }],
        brief: ['Coding Instructor · 2023 to 2024', 'Taught 100+ students'],
        art: 'A walkway made of programming blocks with one missing, and the program on a screen behind it. Jump, dance or sleep can fill the gap, and a small square figure runs the program and does exactly what it says.',
      },
      {
        id: 'roblox',
        path: '/earlier/roblox',
        tab: 'Roblox',
        word: 'ROBLOX',
        scene: 'roblox',
        title: 'Roblox',
        role: 'Independent Game Developer',
        period: 'January 2017 to December 2019',
        lead: 'Published a solo RPG with 4,500+ visits and co-developed three multiplayer games.',
        points: ['The RPG is inspired by one of my favourite bands, Gorillaz.', 'I was 11 when I wrote my first script.'],
        labels: 'brick',
        tech: [
          { id: 'lua', how: 'Scripted the gameplay of four published games.' },
          { id: 'robloxstudio', how: 'Built and published the games in it.' },
          { id: 'blender', how: 'Modelled my own 3D assets.' },
        ],
        spots: [{ at: [1.5, 1.42, 0] }, { at: [-1.3, 1.42, 0] }, { at: [1.74, 1.06, 0.1] }],
        links: [{ label: 'Play Gorillaz on Roblox', href: 'https://www.roblox.com/games/832108181/Gorillaz', preview: 'roblox-game' }],
        brief: ['Game Developer · 2017 to 2019', '4,500+ visits on a solo RPG'],
        art: 'A floating obstacle course that turns round a tiny concert stage. A small block figure with headphones jumps from platform to platform, falls apart when it misses and comes back at the last checkpoint. Every checkpoint wakes another part of the band.',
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
        period: 'November 2026 to present',
        lead: 'A pet that wanders around your desktop and quizzes you on your own study material when you least expect it.',
        points: [
          'The questions come from an AI model running on your own computer.',
          'Released a test build to 15 users who studied for exams with it.',
        ],
        labels: 'tab',
        tech: [
          { id: 'cpp20', how: 'Wrote the whole application in it.' },
          { id: 'qt', how: 'Created a transparent desktop application with native controls.' },
          { id: 'ollama', how: 'Runs the language model on the user’s own computer.' },
          { id: 'cmake', how: 'Builds the app for Windows and macOS.' },
        ],
        spots: [
          { at: [1.36, 1.5, 0.05], compact: [-1.18, 1.84, 0] },
          { at: [-1.32, 1.44, 0], compact: [-0.42, 1.89, 0] },
          { at: [1.62, 1.02, 0.1], compact: [0.34, 1.84, 0] },
          { at: [-1.52, 1.02, 0.1], compact: [1.14, 1.89, 0] },
        ],
        study: {
          title: 'I was supposed to be studying',
          lead: 'So naturally, I built a desktop pet instead. It wanders around your screen and quizzes you on your own notes, with an AI that runs on your computer.',
        },
        brief: ['Personal project · 2026', 'A desktop pet that quizzes you'],
        art: 'A desk with a computer on it and study notes open on the screen. A passage is marked, comes out of the monitor as a card and turns over: it is a question in the app’s own window, held up by the pet. A right answer lands on a pile of known cards, a wrong one goes back into the notes.',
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
        role: 'Team lead',
        context: 'GenAI Genesis 2026, Toronto',
        period: 'March 2026',
        lead: 'I led a team of four building an SMS triage prototype for expecting mothers in places without reliable internet.',
        points: [
          'Used retrieval to ground risk scores in WHO maternal health guidelines and patient history.',
          'Built the SMS check-ins and the dashboard health workers follow.',
        ],
        labels: 'bubble',
        tech: [
          { id: 'twilio', how: 'Carried the check-ins over plain text messages.' },
          { id: 'fastapi', how: 'Ran the check-ins and served the dashboard.' },
          { id: 'claude', how: 'Assessed risk from the guidelines it was given.' },
          { id: 'postgresql', how: 'Stored check-ins, symptoms and patient history.' },
          { id: 'react', how: 'Built the dashboard for community health workers.' },
          { id: 'typescript', how: 'Typed the dashboard from end to end.' },
        ],
        spots: [
          { at: [-1.46, 1.5, -0.1], compact: [-1.2, 1.94, -0.1] },
          { at: [-1.4, 1.14, 0.1], compact: [-0.52, 1.92, -0.1] },
          { at: [1.62, 1.06, 0.1], compact: [0.25, 1.95, -0.1] },
          { at: [1.66, 1.42, -0.1], compact: [1.08, 1.92, -0.1] },
          { at: [-1.45, 0.78, 0.2], compact: [-0.84, 1.77, -0.1] },
          { at: [1.68, 0.7, 0.2], compact: [0.72, 1.76, -0.1] },
        ],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/aasha-ez5c4u', preview: 'aasha-devpost' },
          { label: 'GitHub', href: 'https://github.com/arjunmenon17/Aasha', preview: 'repo-aasha' },
          { label: 'Demo video', href: 'https://www.youtube.com/watch?v=6VcOOIesIVM', preview: 'aasha-video' },
        ],
        study: {
          title: 'A check-in that works on any phone',
          lead: 'Aasha checks in on expecting mothers by text message: no smartphone, no app, no internet. I led the team of four that built the prototype in a weekend.',
        },
        brief: ['Team lead · 2026', 'Maternal health check-ins over SMS'],
        art: 'An ordinary phone with a keypad, a communications mast and a doctor’s display. A check-in rings the phone. The green reply flies to the mast, rides down a wire and drops into the display, where one patient’s tile turns over and moves to its place in a list ordered by severity.',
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
        award: '3rd Place · DandyHacks 2025',
        context: 'Interactive and Entertainment Game Design, team of two',
        period: 'November 2025',
        lead: 'A fitness game you play by actually running, jumping and shooting.',
        points: [
          'I built the browser game and the webcam tracking that notices when you jump.',
          'My teammate built the ESP32 controller for running and shooting.',
        ],
        labels: 'token',
        tech: [
          { id: 'threejs', how: 'Rendered the interactive game environment.' },
          { id: 'tensorflow', how: 'Tracked the player’s pose to detect jumps.' },
          { id: 'nextjs', how: 'Held the menus, the games and the results together.' },
          { id: 'typescript', how: 'Wrote the game logic in it.' },
          { id: 'espressif', how: 'Ran the handheld controller my teammate built.' },
        ],
        spots: [
          { at: [1.6, 1.44, -0.1], compact: [0.62, 1.76, -0.1] },
          { at: [-1.4, 1.36, -0.1], compact: [-1.24, 1.76, -0.1] },
          { at: [1.42, 0.95, 0], compact: [1.24, 1.73, -0.1] },
          { at: [-1.44, 0.82, 0.1], compact: [-0.62, 1.73, -0.1] },
          { at: [1.62, 0.44, 0.1], compact: [0, 1.75, -0.1] },
        ],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/chromaticity-zh8tyc', preview: 'chromaticity-devpost' },
          { label: 'GitHub', href: 'https://github.com/nguyenj1863/Chromaticity', preview: 'repo-chromaticity' },
        ],
        study: {
          title: 'Teaching a webcam what a jump looks like',
          lead: 'Chromaticity is a fitness game: you run, jump and shoot for real, and colour comes back to the world. Two of us built it in a weekend and placed third.',
        },
        brief: ['3rd Place · DandyHacks 2025', 'A game you play by moving'],
        art: 'A shooting gallery with a grey pixel landscape behind its targets. Every hit gives a patch of the landscape its colour back, and three crystals bring back the reds, the blues and the greens. A runner made of tracked joints jumps hurdles on a belt in front. A handheld controller aims and fires green shots, and a bronze trophy holds pictures of the real game.',
      },
    ],
  },
  {
    n: '08',
    id: 'more',
    label: 'More Projects',
    theme: 'light',
    entries: [
      {
        id: 'greenshift',
        path: '/more/greenshift',
        tab: 'GreenShift',
        word: 'GREENSHIFT',
        scene: 'greenshift',
        title: 'GreenShift',
        context: 'Hack the 6ix 2025, Toronto',
        period: 'July 2025',
        lead: 'A weekend prototype of a map meant to score Toronto’s neighbourhoods on green space, rent and new development, and show where change could push people out.',
        points: [
          'I wrote the Flask server that pulls the city’s open data on parks, permits and housing, and finished the map.',
          'Built at my first hackathon, with three other first-timers.',
        ],
        labels: 'sign',
        tech: [
          { id: 'mapbox', how: 'Drew the city’s neighbourhoods as areas you can click.' },
          { id: 'flask', how: 'Fetched the city’s open data on parks, permits and housing.' },
          { id: 'react', how: 'Built the map’s legend and score cards.' },
          { id: 'python', how: 'Ran the server and its calls to the open data.' },
          { id: 'gemini', how: 'Wrote up a neighbourhood’s trend in plain language.' },
        ],
        spots: [
          { at: [1.32, 1.33, -0.1], compact: [0.62, 1.74, -0.1] },
          { at: [-1.3, 1.33, -0.1], compact: [-1.2, 1.74, -0.1] },
          { at: [1.5, 0.98, 0], compact: [1.22, 1.7, -0.1] },
          { at: [-1.36, 0.94, 0], compact: [-0.6, 1.7, -0.1] },
          { at: [1.36, 0.62, 0.1], compact: [0, 1.72, -0.1] },
        ],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/greenshift-kxpn9v', preview: 'greenshift-devpost' },
          { label: 'GitHub', href: 'https://github.com/ZainNizami/GreenShift', preview: 'repo-greenshift' },
        ],
        brief: ['Hack the 6ix · 2025', 'Scoring Toronto’s neighbourhoods'],
        art: 'A small Toronto standing in a round lake, made of the real outlines of its 158 neighbourhoods, each a column that can rise and fall. Three buttons float on the water: a tree, a house for rent and a crane. They lift the city by its green space, its rents and its new development. The CN Tower, a streetcar, a ferry and a stadium with a roof that opens stand among the houses and trees.',
      },
      {
        id: 'this-website',
        path: '/more/this-website',
        tab: 'This Website',
        word: 'THIS SITE',
        scene: 'website',
        title: 'This Website',
        context: 'Personal project',
        period: '2026',
        lead: 'Every sculpture here starts as a model in Blender, and your browser redraws it as ink, dots and light on every frame.',
        points: [
          'From the front this looks like one picture. Turn it, and it comes apart into the six layers behind it.',
          'The letters are rigid bodies in a small physics solver written for this site. Throw one.',
        ],
        labels: 'layer',
        tech: [
          { id: 'threejs', how: 'Draws every layer with shaders written for this site.' },
          { id: 'blender', how: 'Python scripts build all of the models.' },
          { id: 'nextjs', how: 'Gives every stop its own page, readable without any 3D.' },
          { id: 'typescript', how: 'Runs everything from the physics to the words you are reading.' },
        ],
        spots: [
          { at: [-1.62, 1.4, 0.1], compact: [0.4, 1.8, 0] },
          { at: [1.68, 1.3, 0.1], compact: [-0.38, 1.8, 0] },
          { at: [-1.68, 0.96, 0.15], compact: [1.14, 1.8, 0] },
          { at: [1.74, 0.86, 0.15], compact: [-1.18, 1.8, 0] },
        ],
        links: [{ label: 'GitHub', href: 'https://github.com/nguyenj1863/john-website', preview: 'repo-website' }],
        brief: ['Personal project · 2026', 'How its sculptures are drawn'],
        art: 'A framed picture of an iced matcha that is really six frames in a row: the camera’s viewfinder, the shape that is touched, the mesh, the ink outline, the dots, and the light and colour. Seen from the side it comes apart, and every layer can be taken out, slid along its rods or lit from another side.',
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
        lead: 'The albums I keep coming back to.',
        brief: ['On repeat', 'The albums I keep coming back to'],
        art: 'A wooden crate of records with their covers in full colour. Flip through them, lift one out, turn it over and slide the record out of its sleeve.',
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
        lead: 'Email is the fastest way to reach me. I read all of it.',
        brief: ['Get in touch', 'Email, LinkedIn and GitHub'],
        art: 'The matcha glass from the start, nearly finished, beside a receipt printer. The receipt hanging out of it has my name, email, GitHub and LinkedIn on it. Click it to tear it off and read it.',
      },
    ],
  },
];

export const ENTRIES: Entry[] = STOPS.flatMap((s) => s.entries);

export const STUDY = '/case-study';

export interface Located {
  stop: Stop;
  stopIndex: number;
  entry: Entry;
  entryIndex: number;
  /** its case study is open */
  study: boolean;
}

/** find the stop and entry for a URL path ('/' included); null when the path is not one */
export function locate(path: string): Located | null {
  let p = path.replace(/\/+$/, '') || '/';
  const study = p.endsWith(STUDY);
  if (study) p = p.slice(0, -STUDY.length) || '/';
  for (const [stopIndex, stop] of STOPS.entries()) {
    const entryIndex = stop.entries.findIndex((e) => e.path === p);
    if (entryIndex >= 0) {
      const entry = stop.entries[entryIndex];
      return study && !entry.study ? null : { stop, stopIndex, entry, entryIndex, study };
    }
    // a group's own path (e.g. /earlier) opens its first entry
    if (!study && stop.entries.length > 1 && p === `/${stop.id}`) return { stop, stopIndex, entry: stop.entries[0], entryIndex: 0, study };
  }
  return null;
}

/** the two indexes at the top of the page: which entries they list, group by group */
export const INDEXES = {
  work: ['karbon', 'kal', 'earlier'].map((id) => STOPS.find((s) => s.id === id)!),
  projects: ['study-pet', 'aasha', 'chromaticity', 'more'].map((id) => STOPS.find((s) => s.id === id)!),
};
