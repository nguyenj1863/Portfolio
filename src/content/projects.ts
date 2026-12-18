import type { TechId } from './tech';
import type { ChapterId } from '@/lib/studio/chapters';

/**
 * Projects are data. To add one: append an entry here, give it a chapter in
 * src/lib/studio/chapters.ts (or reuse an existing scene), and drop media
 * under public/images/projects/<slug>/. Only real links; no invented
 * features or numbers.
 */
export interface Media {
  src: string;
  alt: string;
  width: number;
  height: number;
  caption?: string;
}

export interface Project {
  slug: string;
  chapter: ChapterId;
  /** side and track on the record, e.g. "B1" */
  track: string;
  name: string;
  /** Short line under the name. */
  tagline: string;
  /** Event or context, e.g. a hackathon. */
  context: string;
  date: string;
  /** Most important result, shown first. */
  achievement?: string;
  /** Two or three sentences on what it does. */
  summary: string;
  /** What John personally did. */
  role: string;
  tech: TechId[];
  links: { github?: string; demo?: string; devpost?: string; video?: string };
  /** Explanation shown when a link cannot be offered. */
  linkNote?: string;
  /** one line describing the 3D scene (screen readers, no-WebGL view) */
  scene: string;
  /** shown under the links when the scene draws data that is not real */
  sceneNote?: string;
  media: Media[];
  caseStudy: {
    overview: string;
    technical: string[];
    reflection: string;
    note?: string;
  };
}

export const PROJECTS: Project[] = [
  {
    slug: 'study-pet',
    chapter: 'studypet',
    track: 'B1',
    name: 'Desktop Study Pet',
    scene: 'The record becomes a study timer: John nods off as the countdown runs out, the alarm clock rings him awake, and he types as if nothing happened, ticking off a study plan made on his own computer.',
    tagline: 'A desktop study assistant whose AI runs on your own computer.',
    context: 'Personal project',
    date: '2026',
    achievement: 'Beta released to 15 users',
    summary:
      'A little companion that lives on your desktop and keeps you studying: countdown timers, one-time alarms, quick app shortcuts, and study plans plus other AI tasks generated locally on your own machine.',
    role: 'Solo build: design, C++/Qt application, local AI integration, installers and releases.',
    tech: ['cpp20', 'qt', 'docker', 'ollama'],
    links: {},
    linkNote: 'Source is private for now.',
    media: [],
    caseStudy: {
      overview:
        'I was supposed to be studying, so naturally I built a desktop pet instead. It started as a nicer-looking timer than the default alarm app and grew into a native study assistant for Windows and macOS that stays out of the way until you need it.',
      technical: [
        'Native C++20 application built with Qt 6, packaged as per-user installers for Windows and DMGs for macOS.',
        'Study countdown timer measured with a monotonic clock so it stays accurate across sleep and wake, plus one-time alarms with snooze.',
        'Quick-actions launcher around the pet for opening the apps you study with.',
        'Local AI through Ollama: study plans and other AI tasks run on the user’s own computer instead of a cloud API.',
        'Test build released to 15 users who studied for exams with it; their bug reports set the order of fixes.',
      ],
      reflection:
        'I had a train to catch in a few hours but wanted to get some work in, so I made Chiikawa help out with tracking time, since the default alarm UI is ugly. It kept growing from there.',
      note: 'The app itself features Chiikawa, a character by Nagano; this site shows only the study tools, never the character.',
    },
  },
  {
    slug: 'aasha',
    chapter: 'aasha',
    track: 'B2',
    name: 'Aasha',
    scene: 'A basic phone sends a check-in as an envelope too big for the slot of a small triage box. John folds it and posts it, two lamps read it (guidelines, then history), and that home moves to the top of a health worker’s visit list. All data shown is synthetic.',
    tagline: 'SMS-based maternal health triage for places without reliable internet.',
    context: 'GenAI Genesis 2026',
    date: '2026',
    achievement: 'Led a four-person team at GenAI Genesis 2026',
    summary:
      'Pregnant and postpartum women check in by plain SMS from a basic phone. Each reply is assessed against WHO maternal-health guidelines and the patient’s own history with retrieval-augmented generation, and a React dashboard helps community health workers see who needs a visit first.',
    role: 'Led the team of four. I built the dual-context RAG pipeline and worked across the SMS flow, the health-worker dashboard and the data layer.',
    tech: ['python', 'fastapi', 'postgresql', 'react', 'typescript', 'rag', 'claude'],
    links: {
      github: 'https://github.com/arjunmenon17/Aasha',
      devpost: 'https://devpost.com/software/aasha-ez5c4u',
      video: 'https://www.youtube.com/watch?v=6VcOOIesIVM',
    },
    media: [
      { src: '/images/projects/aasha/aasha-home.png', alt: 'Aasha landing page', width: 2999, height: 1752 },
      {
        src: '/images/projects/aasha/aasha-map.png',
        alt: 'Community health worker route planner with a risk-prioritised visit order',
        width: 2414,
        height: 1262,
        caption: 'Route planner (synthetic demo patients)',
      },
      {
        src: '/images/projects/aasha/aasha-patient-overview.png',
        alt: 'Patient overview with check-in details and a symptom timeline',
        width: 1561,
        height: 933,
        caption: 'Patient overview (synthetic demo data)',
      },
      {
        src: '/images/projects/aasha/aasha-calendar.png',
        alt: 'Appointment calendar for scheduling follow-up visits',
        width: 2170,
        height: 1325,
        caption: 'Scheduling (synthetic demo data)',
      },
    ],
    caseStudy: {
      overview:
        'Aasha is a prototype triage system for low-connectivity settings: no smartphone, app or internet is needed on the patient side. Structured SMS check-ins are turned into a risk tier, and health workers get a live view of who needs attention.',
      technical: [
        'Dual-context RAG pipeline for triage that combines WHO maternal-health guidance with each patient’s history, backed by a vector database.',
        'SMS interface so patients without internet access can report symptoms from a basic phone.',
        'TypeScript/React dashboard for community health workers that maps patients and orders visits by risk.',
        'PostgreSQL-backed data layer for patient records, check-ins and visit scheduling.',
      ],
      reflection:
        'One of my favourite hackathon builds, because every product and technical decision had to respect real constraints. It was my first time using RAG, and grounding answers in actual guidance made the triage flow far more trustworthy. I grew up in a rural area in Vietnam, so this problem felt personal.',
      note: 'Hackathon prototype shown with synthetic demo data. It is not a medical device and nothing here is medical advice.',
    },
  },
  {
    slug: 'chromaticity',
    chapter: 'chromaticity',
    track: 'B3',
    name: 'Chromaticity',
    scene: 'The record is the level of a platformer whose colours were stolen. John, in a sweatband, jumps in front of a webcam that draws his pose as a skeleton on an arcade screen, and a little runner on the record jumps with him for crystals. When he mistimes a jump the runner falls into a gap, so he spins the record back and tries again; with all three crystals the level, the title and his third-place trophy get their colour back.',
    tagline: 'A browser platformer you control by actually jumping.',
    context: 'DandyHacks 2025',
    date: '2025',
    achievement: 'Third Place in Interactive & Entertainment Game Design at DandyHacks 2025',
    summary:
      'A real-time computer-vision fitness game: a webcam tracks your body with a pose model, so a real jump becomes a jump in the game. A custom ESP32 controller adds running and shooting.',
    role: 'Two-person team. I built the browser game and the webcam jump detection; my teammate built the ESP32 controller.',
    tech: ['nextjs', 'typescript', 'tensorflow', 'threejs'],
    links: {
      github: 'https://github.com/nguyenj1863/Chromaticity',
      devpost: 'https://devpost.com/software/chromaticity-zh8tyc',
    },
    media: [
      {
        src: '/images/projects/chromaticity/chromaticity-home.png',
        alt: 'Chromaticity home screen',
        width: 2999,
        height: 1999,
      },
      {
        src: '/images/projects/chromaticity/chromaticity-demo.gif',
        alt: 'Gameplay: the player jumps in real life and the character jumps in the game',
        width: 400,
        height: 267,
      },
      {
        src: '/images/projects/chromaticity/chromaticity-connecting.png',
        alt: 'Connecting the camera and controller',
        width: 3000,
        height: 2000,
      },
      {
        src: '/images/projects/chromaticity/chromaticity-arc.png',
        alt: 'Level arc of the platformer',
        width: 1158,
        height: 956,
      },
    ],
    caseStudy: {
      overview:
        'Chromaticity turns your body into the controller for a pixel-art platformer. The webcam watches for jumps while the hardware controller handles running and shooting, so the game feels like a mix of a fitness game and an arcade cabinet.',
      technical: [
        'Next.js and TypeScript game shell with the platformer logic running in the browser.',
        'TensorFlow.js running the MoveNet pose model to detect body keypoints, which the game turns into a jump.',
        'Phaser for the platformer mechanics and Three.js for scene rendering.',
        'An input pipeline that merges the camera’s jump events with the ESP32 controller’s run and shoot inputs.',
      ],
      reflection:
        'I built this with my co-op coworker at the time, mostly to try computer vision as part of learning more machine learning. Seeing MoveNet track joints reliably in real time, then shaping that noisy signal into controls that felt fun, was the best part.',
    },
  },
  {
    slug: 'greenshift',
    chapter: 'greenshift',
    track: 'B4',
    name: 'GreenShift',
    scene:
      'A miniature Toronto stands on the record with the CN Tower as its spindle. John works four levers, one per indicator: trees sprout along the ravines and the stadium roof opens on a green field, blocks rise by rent pressure, cranes go up (one pops out of his desk and will not stay down), and the turning record scans the grid and hatches out blocks with no data. He flags the block that scores worst and sweeps the levers back.',
    sceneNote: 'The 3D city is an illustration: real landmarks, not to scale, and its values are not real data.',
    tagline: 'Mapping gentrification and sustainability risk across Toronto neighbourhoods.',
    context: 'Hack the 6ix 2025',
    date: '2025',
    achievement: 'First hackathon, at Hack the 6ix 2025',
    summary:
      'An interactive map that scores Toronto neighbourhoods on green space, rent pressure, development activity and data coverage, then flags where redevelopment risks being both inequitable and carbon-intensive.',
    role: 'One of four first-time hackers. My first go at combining new frameworks, APIs and AI to estimate gentrification risk from real data.',
    tech: ['python', 'flask', 'react', 'gemini'],
    links: {
      github: 'https://github.com/ZainNizami/GreenShift',
      devpost: 'https://devpost.com/software/greenshift-kxpn9v',
    },
    media: [
      {
        src: '/images/projects/greenshift.png',
        alt: 'GreenShift map of Toronto neighbourhoods coloured by sustainability score',
        width: 2999,
        height: 1757,
      },
    ],
    caseStudy: {
      overview:
        'GreenShift computes a Sustainability Score for each Toronto neighbourhood from four indicators (green space, affordability, building-permit pressure and data completeness) and sorts neighbourhoods into high, moderate and low risk, so planners and communities can spot unsustainable gentrification early.',
      technical: [
        'Four indicators per area: share of green space, rent increases relative to median income, building-permit density as a proxy for development pressure, and data completeness.',
        'Python/Flask server with routes over Toronto open data such as building permits and affordable housing units.',
        'React map over a 500 m grid of Toronto, coloured by risk level (high, moderate, low).',
      ],
      reflection:
        'Going into my first hackathon I was completely lost, especially after both of my teammates were rejected. I joined a group of other first-timers and we got inspired by a Deloitte talk on sustainability (and the prize, a Snorlax plushie). We didn’t win the plushie, but finding reliable open data taught us a lot about urban planning, and the team made it unforgettable.',
      note: 'The 3D city in the scene is an illustration, not a map.',
    },
  },
  {
    slug: 'personal-website',
    chapter: 'website',
    track: 'B5',
    name: 'This Website',
    scene:
      'John types at a small computer, hits Enter and turns the monitor round to show you: it is this homepage, live, with a small John at a small turntable. The feed runs behind, so when he waves, the small John waves back late; he types a fix, they wave in step, and the screen dives into the screen inside it, a tunnel of homepages.',
    tagline: 'A hand-built 3D record-player studio where every section is a track.',
    context: 'Personal project',
    date: '2026',
    summary:
      'A Next.js site with one persistent WebGL studio: a rigged character and a turntable modelled by Blender scripts, a custom stylized material system, and scenes that change with each track while the content stays plain, scrollable HTML.',
    role: 'Everything: design, Blender modelling scripts, shaders, motion system and front end.',
    tech: ['nextjs', 'react', 'typescript', 'threejs', 'blender', 'tailwind'],
    links: { github: 'https://github.com/nguyenj1863/john-website' },
    media: [
      {
        src: '/images/projects/website.png',
        alt: 'The previous version of this website: the same centred homepage with the illustrated character',
        width: 2974,
        height: 1754,
        caption: 'Where it started: the previous version of this site',
      },
    ],
    caseStudy: {
      overview:
        'The site is a small 3D studio built around a turntable. Each section is a track on the record: the scene changes, the lettering on the deck flips, and John acts out what the job or project was about. Everything a recruiter needs is still plain HTML that scrolls normally.',
      technical: [
        'Models: the character, the turntable and the lettering are generated by Python scripts in Blender (bevelled parts, sculpted hair clumps, shape keys for the face, baked ambient occlusion) and exported as glTF.',
        'Rendering: one persistent three.js canvas with a custom material family (stepped light with halftone terminators, rim light, inked outlines, real shadow maps) and a perspective grid room; it still reads cleanly with effects off.',
        'Animation: poses authored in character space, two-bone IK so hands stay on what they touch, spring bones for hair and headphones, a rope-simulated cable, and a layered state machine for primary, secondary, idle and occasional actions.',
        'Performance and access: models load per chapter, resolution adapts to frame time, everything pauses in background tabs, and reduced motion, a pause control, keyboard navigation and a no-WebGL view are built in.',
        'Recursion: this project’s own scene renders the studio again from a second camera into a ring of small render targets, so the monitor in it shows the homepage live, and the screen inside that screen shows an older frame, never the one being drawn. That keeps the recursion bounded, and lets the feed run behind on purpose.',
      ],
      reflection:
        'The hardest part was restraint: letting the studio be playful while making sure a recruiter can find who I am, what I do and how to reach me in a few seconds.',
    },
  },
];

export const projectBySlug = (slug: string) => PROJECTS.find((p) => p.slug === slug);

/** "DandyHacks 2025", or "Personal project · 2026" when the context has no year of its own. */
export const contextLine = (p: Project) => (p.context.includes(p.date) ? p.context : `${p.context} · ${p.date}`);
