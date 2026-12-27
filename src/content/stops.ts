import type { TechId } from './tech';
import type { LabelSpot } from '@/lib/stage/labels';

/**
 * The site is one line of entries, each with its own sculpture on the plate,
 * its own title round the plate's rim and its own address. The timeline and
 * the menus group them into sections: Earlier Work holds three, every other
 * section one.
 *
 * Every figure here comes from John's résumé, his brief or the project's own
 * repository. Prototypes are called prototypes, projections are called
 * projections, and a number that is not in those sources does not belong
 * here. No em dashes.
 */

export type Theme = 'dark' | 'light';

/** which 3D scene draws an entry */
export type SceneKey =
  | 'home'
  | 'karbon'
  | 'kal'
  | 'guelph'
  | 'codeninjas'
  | 'roblox'
  | 'studypet'
  | 'aasha'
  | 'chromaticity'
  | 'greenshift'
  | 'process'
  | 'shelf'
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

/** one of the things on the shelf of Off the Clock (lib/shelf.ts); the album that is out says the rest of the first one itself */
export interface Interest {
  id: 'music' | 'food' | 'making';
  name: string;
  /** what stands over its caption */
  head: string;
  title?: string;
  text?: string;
  link?: { label: string; href: string };
}

export interface Entry {
  id: string;
  /** URL path */
  path: string;
  theme: Theme;
  /** the letters on the plate */
  word: string;
  scene: SceneKey;
  /** its full name, wherever the site lists it */
  name: string;

  // the column on the left: what it was
  title: string;
  role?: string;
  /** dates as written on the page */
  period?: string;
  /** where or in what setting, a line each */
  place?: string[];
  /** recognition, shown first */
  award?: string;
  /** one or two sentences */
  lead?: string;
  /** ways of looking at the artwork: it changes with the one that is chosen (the first, to begin with) */
  choices?: { label: string; of: { id: string; name: string; /** the colour of the door that leads there */ door?: string }[]; note?: string };

  /** what John does for its own sake: the artwork shows one at a time, and the column on the right says what it is */
  interests?: Interest[];

  // the column on the right: what John did
  built?: { head: string; points: string[] };
  links?: Link[];
  /** something opens over it: a case study at <path>/case-study (its pages: content/studies), or the album gallery */
  study?: Study;

  /** the technologies that float round the sculpture (icon and name, nothing else), and where */
  tech?: TechId[];
  spots?: LabelSpot[];
  /** two short lines for the navigation: what and when, and what it was about */
  brief: [string, string];
  /** one line describing the artwork, for people who can't see it */
  art: string;
}

export interface Section {
  n: string;
  id: string;
  /** its name in the navigation */
  label: string;
  entries: Entry[];
}

export const SECTIONS: Section[] = [
  {
    n: '01',
    id: 'home',
    label: 'Home',
    entries: [
      {
        id: 'home',
        path: '/',
        theme: 'dark',
        word: 'JOHN NGUYEN',
        scene: 'home',
        name: 'John Nguyen',
        title: 'Software engineer and Computer Science student.',
        lead: 'I started building games on Roblox before I was a teenager. Since then, I’ve worked on AI document processing and built dashboards for 200+ factory workers.',
        place: ['University of Guelph.'],
        brief: ['Software engineer', 'Computer Science at the University of Guelph'],
        art: 'A small seal of whipped cream rests on a crème brûlée. It wears a silver helmet with a single green light, and a black cable runs from the helmet to a robot arm. The arm feeds it a strawberry, misses once, and gets it right the second time.',
      },
    ],
  },
  {
    n: '02',
    id: 'karbon-digital',
    label: 'Karbon Digital',
    entries: [
      {
        id: 'karbon',
        path: '/karbon-digital',
        theme: 'light',
        word: 'KARBON DIGITAL',
        scene: 'karbon',
        name: 'Karbon Digital',
        title: 'Karbon Digital',
        role: 'AI Engineer',
        period: 'May–Aug. 2026',
        place: ['Toronto, Ontario'],
        lead: 'Built document-processing software that helps businesses find answers across thousands of scanned pages.',
        built: {
          head: 'What I built',
          points: [
            'Improved AI answer accuracy from *60% to 85%* by replacing the OCR pipeline.',
            'Built retrieval across *10,000+* scanned pages.',
            'Developed eight AI code review agents that reduced review time by *20%*.',
          ],
        },
        tech: ['textract', 'python', 'flask', 'react', 'typescript', 'docker'],
        spots: [{ at: [1.18, 1.5] }, { at: [-1.0, 1.5] }, { at: [1.3, 1.16] }, { at: [-1.24, 1.2] }, { at: [-0.46, 1.66] }, { at: [0.32, 1.68] }],
        study: {
          by: ['AI Engineer', 'May to August 2026', 'Toronto, Ontario'],
          lead: 'Karbon Digital’s platform reads scanned documents and answers questions about them. I worked on how it reads, finds and checks.',
          best: { from: '60%', value: '85%', says: 'of questions answered correctly' },
        },
        brief: ['AI Engineer, 2026', 'Document intelligence and retrieval'],
        art: 'A small machine that reads documents. A sheet leaves the pile on the left and rolls past a green scanning light, which frames what it finds on the page and pops it up as cards. A claw on a rail carries the card with the answer to a chute, and the answer comes out on a slip of paper with the sentence it was found in.',
      },
    ],
  },
  {
    n: '03',
    id: 'kal-polymers',
    label: 'Kal-Polymers',
    entries: [
      {
        id: 'kal',
        path: '/kal-polymers',
        theme: 'dark',
        word: 'KAL-POLYMERS',
        scene: 'kal',
        name: 'Kal-Polymers',
        title: 'Kal-Polymers',
        role: 'Software Engineer',
        period: 'Sept.–Dec. 2025',
        place: ['Mississauga, Ontario'],
        lead: 'Built live production monitoring software for a plastics recycling factory.',
        built: {
          head: 'What I built',
          points: [
            'Connected *nine* production lines to *20* factory displays.',
            'Delivered dashboards used by *200+* workers.',
            'Automated *12+* reports, saving an estimated *10 hours* each week.',
          ],
        },
        tech: ['python', 'postgresql', 'react', 'flask', 'raspberrypi', 'pytorch'],
        spots: [{ at: [-1.04, 1.5] }, { at: [-0.52, 1.66] }, { at: [0.02, 1.76] }, { at: [0.54, 1.68] }, { at: [0.08, 1.24] }, { at: [1.1, 1.5] }],
        study: {
          by: ['Software Engineer', 'September to December 2025', 'Mississauga, Ontario'],
          lead: 'I built the dashboards that show a plastics recycling factory what its production lines are doing, and the pipeline behind the numbers.',
          best: { value: '200+', says: 'workers following nine production lines on 20 factory displays' },
        },
        brief: ['Software Engineer, 2025', 'Live monitoring for a recycling factory'],
        art: 'A small recycling line in silver, graphite and white. Objects drop from a hopper onto a belt and stop under a camera marked prototype. A dashboard names each one, plastic rides on into a crate, a robot arm lifts out the rest, and the dashboard’s nine bars, one for each production line, go up as pieces are counted.',
      },
    ],
  },
  {
    n: '04',
    id: 'earlier-work',
    label: 'Earlier Work',
    entries: [
      {
        id: 'guelph',
        path: '/guelph',
        theme: 'light',
        word: 'UNIVERSITY OF GUELPH',
        scene: 'guelph',
        name: 'University of Guelph',
        title: 'University of Guelph',
        role: 'IT Help Desk Analyst',
        period: 'May–Aug. 2025',
        place: ['Guelph, Ontario'],
        lead: 'Provided technical support to students and staff at a university serving 29,000+ students.',
        built: {
          head: 'What I did',
          points: ['Resolved *50+* support requests daily.', 'Maintained a *4.8/5* satisfaction rating.', 'Troubleshot account access, MFA and Microsoft Office issues.'],
        },
        tech: ['excel', 'office', 'mfa'],
        spots: [{ at: [1.0, 1.54] }, { at: [-1.02, 0.26] }, { at: [1.18, 0.42] }],
        brief: ['IT Help Desk Analyst, 2025', '50+ support requests a day'],
        art: 'A desktop computer in silver and black glass, with a round hole in the middle of its screen that is far deeper than the computer is thick. Things that do not work hang in the air beside it: a locked padlock, an error message, a knotted network cable, a sign-in token without a code, a broken Wi-Fi symbol, a jumbled spreadsheet. One after the other drifts into the hole, a green light runs round to the back, and it comes out there put right, with a green check.',
      },
      {
        id: 'code-ninjas',
        path: '/code-ninjas',
        theme: 'dark',
        word: 'CODE NINJAS',
        scene: 'codeninjas',
        name: 'Code Ninjas',
        title: 'Code Ninjas',
        role: 'Assistant Center Director & Coding Instructor',
        period: 'Apr. 2023–June 2024',
        place: ['Brampton, Ontario'],
        lead: 'I started programming before I was a teenager. A few years later, I was teaching other kids how to build their first programs.',
        built: {
          head: 'What I did',
          points: ['Taught programming to *100+* students.', 'Introduced Python, JavaScript, Java and C through hands-on projects.', 'Earned a promotion to coordinate other instructors.'],
        },
        tech: ['python', 'javascript', 'java', 'c'],
        spots: [{ at: [-1.1, 1.34] }, { at: [1.16, 1.36] }, { at: [-1.3, 0.94] }, { at: [1.34, 0.96] }],
        brief: ['Assistant Center Director, 2023 to 2024', 'Taught 100+ students'],
        art: 'A ninja folded from white paper stands in a long, low step, one open hand before its chest, with a green headband whose ends trail behind it. Its trousers are pleated like a fan. The paper was printed before it was folded: on a sleeve, two skirts and its back run the lines of a first program in Python, JavaScript, C and Java. The first time it is seen it bows, steps into its stance and unfolds.',
      },
      {
        id: 'roblox',
        path: '/roblox',
        theme: 'light',
        word: 'ROBLOX',
        scene: 'roblox',
        name: 'Roblox',
        title: 'Roblox',
        role: 'Independent Game Developer',
        period: '2017–2019',
        lead: 'I started programming before I was a teenager, building obstacle courses and role-playing games on Roblox, including a world inspired by Gorillaz.',
        choices: {
          label: 'Two islands from the game',
          of: [
            { id: 'windmill', name: 'Windmill Island', door: '#D9503E' },
            { id: 'plastic', name: 'Plastic Island', door: '#2FA9A3' },
          ],
          note: 'Based on a game I started building in 2017, with 4,500+ visits.',
        },
        built: {
          head: 'What I built',
          points: [
            'Scripted multiplayer gameplay in Lua.',
            'Created environments and assets using Blender and Roblox Studio.',
            'Published a solo game and co-developed three multiplayer games.',
          ],
        },
        tech: ['lua', 'robloxstudio', 'blender'],
        spots: [{ at: [-1.14, 1.42] }, { at: [1.12, 1.31] }, { at: [1.26, 0.68] }],
        links: [{ label: 'Play it on Roblox', href: 'https://www.roblox.com/games/832108181/Gorillaz', preview: 'roblox-game' }],
        brief: ['Game Developer, 2017 to 2019', 'A solo RPG inspired by Gorillaz'],
        art: 'Two floating islands from the game, made by hand. One has a red and white windmill on felt grass, with an anchor hanging from it: its blades can blow the small player to the edge. The other is a pink island in a slab of sea, with a white house, a lighthouse and a ship. The player goes from one to the other through a portal.',
      },
    ],
  },
  {
    n: '05',
    id: 'study-pet',
    label: 'Study Pet',
    entries: [
      {
        id: 'study-pet',
        path: '/study-pet',
        theme: 'dark',
        word: 'STUDY PET',
        scene: 'studypet',
        name: 'Chiikawa Desktop Study Pet',
        title: 'Chiikawa Desktop Study Pet',
        role: 'Personal project, in beta',
        period: 'Since September 2026',
        lead: 'A desktop companion that turns your study material into personalized questions and quizzes you when you least expect it.',
        built: {
          head: 'What I built',
          points: [
            'A local AI model that writes the questions from your own notes, on your own computer.',
            'A review schedule that brings back what you missed sooner than what you know.',
            'A native app in C++20 and Qt 6 with *200+* automated tests, tried by *15* users.',
          ],
        },
        tech: ['cpp20', 'qt', 'ollama', 'cmake'],
        spots: [{ at: [-1.16, 1.34] }, { at: [1.1, 0.46] }, { at: [-0.7, 1.52] }, { at: [-0.27, 1.36] }],
        study: {
          by: ['Personal project', 'Since September 2026, in beta', 'Windows and macOS'],
          lead: 'A desktop pet that reads your study material and quizzes you on it at random moments while you work.',
          best: { value: '15', says: 'people studied for their exams with the test build' },
        },
        brief: ['Personal project, 2026', 'A desktop pet that quizzes you'],
        art: 'A laptop with study notes on its screen and a small desktop pet standing on it. A question card comes out of the notes with three answers to choose from.',
      },
    ],
  },
  {
    n: '06',
    id: 'aasha',
    label: 'Aasha',
    entries: [
      {
        id: 'aasha',
        path: '/aasha',
        theme: 'light',
        word: 'AASHA',
        scene: 'aasha',
        name: 'Aasha',
        title: 'Aasha',
        role: 'Team Lead',
        period: 'March 2026',
        place: ['GenAI Genesis 2026', 'Toronto, Ontario'],
        lead: 'An AI-assisted maternal health platform that turns SMS check-ins into risk assessments, helping healthcare workers identify which pregnant women in rural communities may need urgent follow-up.',
        built: {
          head: 'What I built',
          points: [
            'Led a four-person team building an SMS-based maternal health prototype.',
            'Grounded AI risk assessments in WHO guidelines and patient history using retrieval-augmented generation.',
            'Built a dashboard to help healthcare workers prioritize follow-up.',
          ],
        },
        tech: ['twilio', 'fastapi', 'claude', 'postgresql', 'react'],
        spots: [{ at: [-1.14, 1.56] }, { at: [0.44, 1.62] }, { at: [-1.32, 1.14] }, { at: [1.14, 1.42] }, { at: [-0.34, 1.5] }],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/aasha-ez5c4u', preview: 'aasha-devpost' },
          { label: 'GitHub', href: 'https://github.com/arjunmenon17/Aasha', preview: 'repo-aasha' },
          { label: 'Demo video', href: 'https://www.youtube.com/watch?v=6VcOOIesIVM', preview: 'aasha-video' },
        ],
        study: {
          by: ['Team lead, team of four', '13 to 15 March 2026', 'GenAI Genesis, Toronto'],
          lead: 'A hackathon prototype that checks in on expectant mothers by text message and tells a health worker when something looks wrong.',
          best: { value: 'One weekend', says: 'from an empty repository to a working prototype, leading a team of four' },
        },
        brief: ['Team Lead, 2026', 'Maternal health check-ins over SMS'],
        art: 'A large phone rests on a slim stand, tilted toward the viewer, and a landscape of layered white card rises out of its black glass: a few houses on one side of a river, a small clinic on the other, and a road that goes the long way round. Beside the houses stands a pregnant woman, one hand resting on her belly, writing a message on her phone. A green thread carries it across the river, the windows of the clinic light up, and an answer comes back.',
      },
    ],
  },
  {
    n: '07',
    id: 'chromaticity',
    label: 'Chromaticity',
    entries: [
      {
        id: 'chromaticity',
        path: '/chromaticity',
        theme: 'dark',
        word: 'CHROMATICITY',
        scene: 'chromaticity',
        name: 'Chromaticity',
        award: '3rd Place, Interactive & Entertainment Game Design',
        title: 'Chromaticity',
        role: 'Game developer, team of two',
        period: 'November 2025',
        place: ['DandyHacks 2025', 'Rochester, New York'],
        lead: 'A fitness game that turns running and jumping into in-game movement, with a physical controller for aiming and shooting.',
        built: {
          head: 'What I built',
          points: ['The browser game, in Three.js and TypeScript.', 'The computer vision that turns a real jump into a jump in the game.', 'My teammate built the ESP32 controller that tracks running and aim.'],
        },
        tech: ['threejs', 'tensorflow', 'nextjs', 'typescript', 'espressif'],
        spots: [{ at: [0.28, 1.4] }, { at: [-1.02, 1.46] }, { at: [0.98, 1.56] }, { at: [-0.36, 1.58] }, { at: [1.22, 0.42] }],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/chromaticity-zh8tyc', preview: 'chromaticity-devpost' },
          { label: 'GitHub', href: 'https://github.com/nguyenj1863/Chromaticity', preview: 'repo-chromaticity' },
        ],
        study: {
          by: ['Game developer, team of two', '14 to 16 November 2025', 'DandyHacks, Rochester, New York'],
          lead: 'A browser game you play by running on the spot, jumping and aiming with a controller in your hand.',
          best: { value: '3rd place', says: 'in Interactive & Entertainment Game Design at DandyHacks 2025' },
        },
        brief: ['3rd Place, DandyHacks 2025', 'A game you play by moving'],
        art: 'A handheld controller is pointed at a screen. Behind the screen is a cave from the real game. A runner runs through it, with crystals to shoot and a gap to jump. In front of its camera a small figure of wire, bent through the points the game finds on a body, runs on the spot: when it jumps, so does the runner. A readout in the corner of the game shows the calories it estimates. A small bronze cup stands on top of the screen.',
      },
    ],
  },
  {
    n: '08',
    id: 'greenshift',
    label: 'GreenShift',
    entries: [
      {
        id: 'greenshift',
        path: '/greenshift',
        theme: 'light',
        word: 'GREENSHIFT',
        scene: 'greenshift',
        name: 'GreenShift',
        title: 'GreenShift',
        role: 'Developer, team of four',
        period: 'July 2025',
        place: ['Hack the 6ix 2025', 'Toronto, Ontario'],
        lead: 'An interactive map that helps identify where Toronto can grow while minimizing environmental impact and the risk of displacing existing communities.',
        choices: {
          label: 'What the model shows',
          of: [
            { id: 'green', name: 'Green space' },
            { id: 'rent', name: 'Rent' },
            { id: 'new', name: 'Development' },
          ],
        },
        built: {
          head: 'What I built',
          points: [
            'Integrated Toronto neighbourhood data covering green space, housing and development.',
            'Built a Flask backend to process and compare neighbourhood indicators.',
            'Connected it to an interactive map for exploring development and environmental tradeoffs.',
          ],
        },
        tech: ['mapbox', 'flask', 'react', 'python', 'gemini'],
        spots: [{ at: [1.2, 1.44] }, { at: [-1.24, 1.42] }, { at: [1.42, 1.02] }, { at: [-1.42, 1.0] }, { at: [1.36, 0.6] }],
        links: [
          { label: 'Devpost', href: 'https://devpost.com/software/greenshift-kxpn9v', preview: 'greenshift-devpost' },
          { label: 'GitHub', href: 'https://github.com/ZainNizami/GreenShift', preview: 'repo-greenshift' },
        ],
        brief: ['Hack the 6ix, 2025', 'Comparing Toronto’s neighbourhoods'],
        art: 'A small model of downtown Toronto on the lake, with the CN Tower, a domed stadium and a train that circles the city. It changes with the category: green space, rent or development.',
      },
    ],
  },
  {
    n: '09',
    id: 'behind-the-site',
    label: 'Behind the Site',
    entries: [
      {
        id: 'process',
        path: '/behind-the-site',
        theme: 'dark',
        word: 'PROCESS',
        scene: 'process',
        name: 'Behind the Site',
        title: 'Behind the Site',
        role: 'Design and engineering',
        period: '2026',
        lead: 'I wanted my portfolio to feel like something you could play with. Each project became a miniature world, with its own movement, materials and little details to discover.',
        choices: {
          label: 'Stage',
          of: [
            { id: 'drawing', name: 'Drawing' },
            { id: 'wireframe', name: 'Wireframe' },
            { id: 'shading', name: 'Shading' },
            { id: 'finished', name: 'Final' },
          ],
        },
        built: {
          head: 'Design choices',
          points: [
            'Used monochrome materials and green accents to guide attention.',
            'Turned typography into physical objects visitors could manipulate.',
            'Built individual scenes around the stories behind my projects.',
            'Combined personal interests with interactive design.',
          ],
        },
        tech: ['threejs', 'blender', 'typescript', 'nextjs'],
        spots: [{ at: [-1.16, 1.5] }, { at: [-0.44, 1.6] }, { at: [1.16, 1.5] }, { at: [0.44, 1.6] }],
        links: [{ label: 'GitHub', href: 'https://github.com/nguyenj1863/john-website', preview: 'repo-website' }],
        study: {
          by: ['Design and engineering', '2026', 'This website'],
          lead: 'I wanted people to be able to explore the site at their own pace. They could move through the projects quickly or spend a few minutes playing with the objects and discovering the smaller details.',
          best: { value: '13', says: 'miniature worlds share one platform, one camera and one accent colour.' },
        },
        brief: ['Design and engineering, 2026', 'The ideas and decisions behind the design'],
        art: 'The dessert from the homepage in the four stages of its making: a line drawing, a wireframe, a shaded model and the finished sculpture. A slim silver frame passes over it and turns one into the next.',
      },
    ],
  },
  {
    n: '10',
    id: 'off-the-clock',
    label: 'Off the Clock',
    entries: [
      {
        id: 'off-the-clock',
        path: '/off-the-clock',
        theme: 'light',
        word: 'OFF THE CLOCK',
        scene: 'shelf',
        name: 'Off the Clock',
        title: 'Off the Clock',
        lead: 'What I listen to, bake and build for fun.',
        interests: [
          { id: 'music', name: 'Music', head: 'Listening to' },
          { id: 'food', name: 'Baking & Lattes', head: 'In the kitchen', title: 'Baking & Lattes', text: 'I like baking, making lattes, and giving desserts unnecessarily strong personalities.' },
          { id: 'making', name: 'Games and 3D', head: 'Building', title: 'Windmill Island', text: 'I started building games on Roblox before I was a teenager. This floating island is a recreation of one of the worlds I made, inspired by Gorillaz.', link: { label: 'See the game', href: '/roblox' } },
        ],
        study: { title: 'All albums', lead: 'Each cover opens the album on Spotify.', at: '/albums' },
        brief: ['Music, baking and games', 'What I do for fun'],
        art: 'Three small displays stand on the plate, the chosen one in front and the other two behind it on either side. A white wooden crate marked J. Nguyen, full of records with their covers in full colour, and one album in front of it with its record half out of the sleeve. A turtle made of cake, with a matcha shell and an extremely unimpressed face, sits on a layered sponge cake and fishes marshmallows out of a large latte. A floating island with a windmill, from a Roblox game, with clouds round it and a small black propeller plane that flies round it and leaves a long trail of cloud.',
      },
    ],
  },
  {
    n: '11',
    id: 'contact',
    label: 'Contact',
    entries: [
      {
        id: 'contact',
        path: '/contact',
        theme: 'dark',
        word: 'CONTACT',
        scene: 'contact',
        name: 'Contact',
        title: 'Let’s talk.',
        brief: ['Get in touch', 'Email, LinkedIn and GitHub'],
        art: 'The dessert from the homepage, partly eaten. The small cream seal sits in the ramekin with its silver helmet on, beside a strawberry with a bite missing and a spoon. Next to it, a small silver printer has printed a receipt with my contact details, and the robot arm holds it out.',
      },
    ],
  },
];

/** everything in order: where an entry is in this list is where it is on the drive (lib/stage/drive.ts) */
export const ENTRIES: Entry[] = SECTIONS.flatMap((s) => s.entries);

/** the section each entry belongs to, by the entry's place in the line */
export const SECTION_OF: number[] = SECTIONS.flatMap((s, i) => s.entries.map(() => i));

export const STUDY = '/case-study';

/** the address of what opens over an entry */
export const studyOf = (e: Entry) => e.path + (e.study?.at ?? STUDY);
/** its headline, and what a tab or a search result calls it */
export const headOf = (e: Entry) => e.study?.title ?? e.name;
export const nameOf = (e: Entry) => e.study?.title ?? `${e.name} case study`;

/** the entries that have a case study, in order */
export const STUDIED = ENTRIES.filter((e) => e.study && !e.study.at);

export interface Located {
  entry: Entry;
  /** its place in the line, and its section's */
  at: number;
  section: number;
  /** its case study (or the gallery) is open */
  study: boolean;
}

/** find the entry for a URL path ('/' included); null when the path is not one */
export function locate(path: string): Located | null {
  const p = path.replace(/\/+$/, '') || '/';
  for (const [at, entry] of ENTRIES.entries()) {
    const study = !!entry.study && p === studyOf(entry);
    if (study || p === entry.path) return { entry, at, section: SECTION_OF[at], study };
  }
  // a group's own address opens its first entry
  const s = SECTIONS.findIndex((o) => o.entries.length > 1 && p === `/${o.id}`);
  return s < 0 ? null : { entry: SECTIONS[s].entries[0], at: SECTION_OF.indexOf(s), section: s, study: false };
}

/** the two menus at the top of the page: which sections they list */
export const INDEXES = {
  work: ['karbon-digital', 'kal-polymers', 'earlier-work'].map((id) => SECTIONS.find((s) => s.id === id)!),
  projects: ['study-pet', 'aasha', 'chromaticity', 'greenshift', 'behind-the-site'].map((id) => SECTIONS.find((s) => s.id === id)!),
};
