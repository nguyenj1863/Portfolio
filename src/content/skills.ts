import type { TechId } from './tech';

/** Mirrors the skills John lists today; no proficiency ratings by design. */
export const SKILL_GROUPS: { category: string; items: TechId[] }[] = [
  { category: 'Languages', items: ['python', 'typescript', 'javascript', 'sql', 'cpp', 'c', 'java'] },
  { category: 'Web development', items: ['react', 'nextjs', 'nodejs', 'flask', 'fastapi', 'rest', 'threejs'] },
  { category: 'AI and data', items: ['pytorch', 'tensorflow', 'rag-long', 'vectordb', 'claude', 'pandas'] },
  { category: 'Cloud and tools', items: ['aws', 'gcp', 'postgresql', 'docker', 'git', 'pytest', 'jira'] },
];
