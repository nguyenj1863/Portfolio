import type { ShapeName } from '@/lib/stage/shapes';
import type { TechId } from './tech';

/**
 * Work history, newest first. Keep each highlight to one or two sentences a
 * recruiter can read in a few seconds, and only state results that happened
 * (say "projected" when a figure is a projection).
 */
export interface Experience {
  id: string;
  org: string;
  /** What the organisation does, when it isn't obvious from the name. */
  orgNote?: string;
  role: string;
  dates: string;
  highlights: string[];
  tech?: TechId[];
  /** Label for the tech row, e.g. languages taught rather than used. */
  techLabel?: string;
  cloud: ShapeName;
  cloudLabel: string;
}

export const EXPERIENCE: Experience[] = [
  {
    id: 'karbon',
    org: 'Karbon Digital',
    orgNote: 'AI document processing startup',
    role: 'AI Engineer',
    dates: 'May – Aug 2026',
    highlights: [
      'Raised AI answer accuracy from 60% to 85% by moving text recognition (OCR) from Google Vision to AWS Textract, which reads tables and figures far more reliably.',
      'Built a Python retrieval pipeline that searches 10,000+ scanned pages, and eight AI agents that check pull requests for security and quality issues, which sped up code reviews by 20%.',
    ],
    tech: ['python', 'flask', 'typescript', 'react', 'nodejs', 'aws', 'gcp', 'docker', 'pytest'],
    cloud: 'karbon',
    cloudLabel: 'Point-cloud illustration of a fanned stack of scanned pages under a magnifying glass',
  },
  {
    id: 'kal-polymers',
    org: 'Kal-Polymers',
    orgNote: 'Plastics recycling',
    role: 'Software Engineer',
    dates: 'Sep – Dec 2025',
    highlights: [
      'Built React dashboards and Flask APIs that give 200+ factory workers and the finance team real-time data on nine production lines.',
      'Prototyped a PyTorch image classifier that spots contaminated plastic, supporting a waste-reduction proposal projected to save $150,000 a year.',
    ],
    tech: ['python', 'flask', 'react', 'postgresql', 'pandas', 'pytorch', 'pytest'],
    cloud: 'kal',
    cloudLabel: 'Point-cloud illustration of a conveyor line watched by a camera, with a small dashboard',
  },
  {
    id: 'guelph',
    org: 'University of Guelph',
    role: 'IT Help Desk Analyst',
    dates: 'May – Aug 2025',
    highlights: ['Resolved 50+ tickets a day with a 4.8/5 satisfaction rating, at a university of 29,000+ students.'],
    cloud: 'guelph',
    cloudLabel: 'Point-cloud illustration of a support headset',
  },
  {
    id: 'code-ninjas',
    org: 'Code Ninjas',
    role: 'Assistant Center Director / Coding Instructor',
    dates: 'Apr 2023 – Jun 2024',
    highlights: ['Taught 100+ students to code, then earned a promotion to coordinate the instructors.'],
    tech: ['python', 'javascript', 'java', 'c'],
    techLabel: 'Languages taught',
    cloud: 'codeninjas',
    cloudLabel: 'Point-cloud illustration of a laptop with code and a few coding blocks',
  },
  {
    id: 'roblox',
    org: 'Roblox',
    orgNote: 'Independent work on the platform',
    role: 'Independent Game Developer',
    dates: 'Jan 2017 – Dec 2019',
    highlights: ['Published a solo game with 10,000+ plays and co-developed three multiplayer games in Lua.'],
    tech: ['lua'],
    cloud: 'roblox',
    cloudLabel: 'Point-cloud illustration of a small original obstacle course with floating platforms and a coin',
  },
];
