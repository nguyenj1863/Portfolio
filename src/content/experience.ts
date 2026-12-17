import type { TechId } from './tech';
import type { ChapterId } from '@/lib/studio/chapters';

/**
 * Work history, newest first. Every figure below comes from John's résumé;
 * say "projected" when a number is a projection, and never add one that
 * isn't there. The scene for each job is a visual metaphor, not a claim.
 */
export interface Outcome {
  /** the figure, e.g. "60% → 85%" */
  value: string;
  /** what it measures */
  label: string;
}

export interface Experience {
  id: string;
  chapter: ChapterId;
  /** side and track on the record, e.g. "A1" */
  track: string;
  org: string;
  /** What the organisation does, when it isn't obvious from the name. */
  orgNote?: string;
  role: string;
  dates: string;
  /** 15–30 words */
  summary: string;
  outcomes: Outcome[];
  tech?: TechId[];
  /** Label for the tech row, e.g. languages taught rather than used. */
  techLabel?: string;
  /** one line describing the 3D scene for screen readers and the no-WebGL view */
  scene: string;
}

export const EXPERIENCE: Experience[] = [
  {
    id: 'karbon',
    chapter: 'karbon',
    track: 'A1',
    org: 'Karbon Digital',
    orgNote: 'AI document processing startup',
    role: 'AI Engineer',
    dates: 'May – Aug 2026',
    summary:
      'Built AI tooling for scanned documents: moved text recognition to AWS Textract, built a retrieval pipeline over thousands of pages, and wrote agents that review pull requests.',
    outcomes: [
      { value: '60% → 85%', label: 'AI answer accuracy after moving OCR from Google Vision to AWS Textract' },
      { value: '10,000+', label: 'scanned pages searchable through a Python retrieval pipeline' },
      { value: '20%', label: 'faster code reviews with eight agents checking pull requests for security and quality' },
    ],
    tech: ['python', 'flask', 'typescript', 'react', 'nodejs', 'aws', 'gcp', 'docker', 'pytest'],
    scene: 'A paper-hungry document machine: pages roll under an orange scanner beam and come out as one highlighted answer.',
  },
  {
    id: 'kal-polymers',
    chapter: 'kal',
    track: 'A2',
    org: 'Kal-Polymers',
    orgNote: 'Plastics recycling',
    role: 'Software Engineer',
    dates: 'Sep – Dec 2025',
    summary:
      'Built React dashboards and Flask APIs that give factory workers and the finance team real-time production data, and prototyped a PyTorch classifier that spots contaminated plastic.',
    outcomes: [
      { value: '200+', label: 'factory workers and the finance team using the dashboards' },
      { value: '9', label: 'production lines with real-time data' },
      { value: '$150K / yr', label: 'projected savings in the waste-reduction proposal the classifier supported' },
    ],
    tech: ['python', 'flask', 'react', 'postgresql', 'pandas', 'pytorch', 'pytest'],
    scene: 'A toy recycling line: a camera boxes anything odd among the plastic flakes, and John, in an oversized hard hat, checks his clipboard and yanks the lever that knocks it into the reject bin.',
  },
  {
    id: 'guelph',
    chapter: 'guelph',
    track: 'A3',
    org: 'University of Guelph',
    role: 'IT Help Desk Analyst',
    dates: 'May – Aug 2025',
    summary:
      'Help desk support at a university of 29,000+ students: resolved more than 50 tickets a day while keeping a 4.8 out of 5 satisfaction rating.',
    outcomes: [
      { value: '50+', label: 'tickets resolved a day' },
      { value: '4.8 / 5', label: 'satisfaction rating' },
      { value: '29,000+', label: 'students at the university' },
    ],
    scene: 'A help desk under siege: the phone rings, the ticket printer spits out a giant password reset, and John stamps it resolved.',
  },
  {
    id: 'code-ninjas',
    chapter: 'codeninjas',
    track: 'A4',
    org: 'Code Ninjas',
    role: 'Assistant Center Director / Coding Instructor',
    dates: 'Apr 2023 – Jun 2024',
    summary:
      'Taught more than 100 students to code in Python, JavaScript, Java and C, then earned a promotion to coordinate the centre’s instructors.',
    outcomes: [
      { value: '100+', label: 'students taught to code' },
      { value: '1', label: 'promotion, to coordinate the instructors' },
    ],
    tech: ['python', 'javascript', 'java', 'c'],
    techLabel: 'Languages taught',
    scene: 'A classroom on the turntable: two tiny students run a FOREVER loop that piles copies of their PLAY block onto the speeding record, until John turns the block over to REPEAT 3.',
  },
];

/** The bonus track: early, independent work kept short. */
export const BONUS = {
  id: 'roblox',
  org: 'Roblox',
  role: 'Independent Game Developer',
  dates: 'Jan 2017 – Dec 2019',
  summary: 'Built and published games in Lua: a solo game with 10,000+ plays and three co-developed multiplayer games.',
  tech: ['lua'] as TechId[],
};
