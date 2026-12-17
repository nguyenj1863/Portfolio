import type { ShapeName } from '@/lib/stage/shapes';
import type { TechId } from './tech';

/**
 * Projects are data. To add one: append an entry here, pick (or bake) a
 * point-cloud target for `cloud` (see README › "Adding a transformation
 * target"), and drop media under public/images/projects/<slug>/.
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
  cloud: ShapeName;
  cloudLabel: string;
  /** Shown under the 3D object, e.g. to mark it as illustrative. */
  cloudNote?: string;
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
    slug: 'chiikawa',
    name: 'Chiikawa',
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
    cloud: 'studypet',
    cloudLabel: 'Point-cloud illustration of a monitor showing a study timer and a task list, next to a stack of books',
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
      note: 'Chiikawa is a character by Nagano. The point cloud shows the study tools, not the character.',
    },
  },
  {
    slug: 'aasha',
    name: 'Aasha',
    tagline: 'SMS-based maternal health triage for places without reliable internet.',
    context: 'GenAI Genesis 2026',
    date: '2026',
    achievement: 'Led a four-person team',
    summary:
      'Pregnant and postpartum women check in by plain SMS from a basic phone. Each reply is assessed against WHO maternal-health guidelines and the patient’s own history with retrieval-augmented generation, and a React dashboard helps community health workers see who needs a visit first.',
    role: 'Led the team of four. I built the dual-context RAG pipeline and worked across the SMS flow, the health-worker dashboard and the data layer.',
    tech: ['python', 'fastapi', 'postgresql', 'react', 'typescript', 'rag', 'claude'],
    links: {
      github: 'https://github.com/arjunmenon17/Aasha',
      devpost: 'https://devpost.com/software/aasha-ez5c4u',
      video: 'https://www.youtube.com/watch?v=6VcOOIesIVM',
    },
    cloud: 'aasha',
    cloudLabel: 'Point-cloud illustration of a basic phone with a text message and guideline pages',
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
    name: 'Chromaticity',
    tagline: 'A browser platformer you control by actually jumping.',
    context: 'DandyHacks 2025',
    date: '2025',
    achievement: '3rd place · Interactive & Entertainment Game Design',
    summary:
      'A real-time computer-vision fitness game: a webcam tracks your body with a pose model, so a real jump becomes a jump in the game. A custom ESP32 controller adds running and shooting.',
    role: 'Two-person team. I built the browser game and the webcam jump detection; my teammate built the ESP32 controller.',
    tech: ['nextjs', 'typescript', 'tensorflow', 'threejs'],
    links: {
      github: 'https://github.com/nguyenj1863/Chromaticity',
      devpost: 'https://devpost.com/software/chromaticity-zh8tyc',
    },
    cloud: 'chromaticity',
    cloudLabel: 'Point-cloud illustration of a jumping figure drawn as pose-estimation keypoints above a row of game blocks',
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
    name: 'GreenShift',
    tagline: 'Mapping gentrification and sustainability risk across Toronto neighbourhoods.',
    context: 'Hack the 6ix 2025',
    date: '2025',
    achievement: 'My first hackathon',
    summary:
      'An interactive map that scores Toronto neighbourhoods on green space, rent pressure, development activity and data coverage, then flags where redevelopment risks being both inequitable and carbon-intensive.',
    role: 'One of four first-time hackers. My first go at combining new frameworks, APIs and AI to estimate gentrification risk from real data.',
    tech: ['python', 'flask', 'react', 'gemini'],
    links: {
      github: 'https://github.com/ZainNizami/GreenShift',
      devpost: 'https://devpost.com/software/greenshift-kxpn9v',
    },
    cloud: 'greenshift',
    cloudLabel: 'Illustrative point-cloud model of downtown Toronto with the CN Tower, a dome stadium, towers and a park. Not to scale.',
    cloudNote: 'Illustrative skyline, not to scale',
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
      note: 'The 3D skyline on this page is an illustration: real landmarks, approximate massing, not to scale.',
    },
  },
  {
    slug: 'personal-website',
    name: 'This Website',
    tagline: 'A hand-built portfolio where an illustration quietly turns out to be 3D.',
    context: 'Personal project',
    date: '2026',
    summary:
      'A Next.js site with one persistent WebGL stage: a toon-shaded character modelled procedurally in Blender, and a single point cloud that morphs between twelve objects on the GPU while the layout glides between pages.',
    role: 'Everything: design, Blender modelling scripts, shaders, motion system and front end.',
    tech: ['nextjs', 'react', 'typescript', 'threejs', 'blender', 'tailwind'],
    links: { github: 'https://github.com/nguyenj1863/john-website' },
    cloud: 'character',
    cloudLabel: 'Point-cloud version of the site’s own character holding a record player',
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
        'The goal was a site that first reads as a simple, personal page with an illustration, and reveals its depth as you interact with it. Everything a recruiter needs stays in plain HTML; the 3D layer only decorates it.',
      technical: [
        'Character: built by a Blender Python script from the original illustration and a 2.5-head proportion sheet; rigid parts on a small rig; rendered with a custom toon shader (halftone terminator, inked outline) and a face drawn procedurally in the shader so expressions are continuous.',
        'Point cloud: twelve targets modelled procedurally in Blender, sampled into 16k points each and matched to a shared reference with sliced optimal transport, so particle i lands in a comparable place in every object. Morphs are evaluated on the GPU; interruptions carry each particle’s velocity forward instead of snapping.',
        'Motion: one frame loop and closed-form springs drive both DOM transforms and WebGL, so the homepage column and the character glide into the sidebar together and can be interrupted at any frame.',
        'Performance: lazy-loaded engine and targets, quality tiers by device, adaptive pixel ratio, no per-frame allocations, rendering paused in background tabs; graceful fallback to the original illustration without WebGL.',
      ],
      reflection:
        'I wanted the site to feel simple first and surprising second. The hardest part was restraint: keeping the original homepage recognisable while letting the illustration, the record and the layout reveal that they were three-dimensional all along.',
    },
  },
];

export const projectBySlug = (slug: string) => PROJECTS.find((p) => p.slug === slug);

/** "DandyHacks 2025", or "Personal project · 2026" when the context has no year of its own. */
export const contextLine = (p: Project) => (p.context.includes(p.date) ? p.context : `${p.context} · ${p.date}`);
