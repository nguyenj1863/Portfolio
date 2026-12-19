import type { IconType } from 'react-icons';
import {
  SiAmazonwebservices,
  SiBlender,
  SiC,
  SiCplusplus,
  SiDocker,
  SiEspressif,
  SiFastapi,
  SiGithubactions,
  SiGooglecloud,
  SiGooglegemini,
  SiJira,
  SiLua,
  SiNodedotjs,
  SiOllama,
  SiPostgresql,
  SiPytest,
  SiPytorch,
  SiQt,
  SiRedux,
  SiSupabase,
  SiTensorflow,
  SiTwilio,
  SiTypescript,
} from 'react-icons/si';
import { LuBlocks, LuBoxes, LuCheckCheck, LuCpu, LuDatabase, LuLayers, LuTestTube, LuWebhook } from 'react-icons/lu';

/**
 * Every technology the site can show, with its icon. Local images are the
 * original site's assets; the rest are Simple Icons (same artwork the old site
 * loaded from a CDN) or Lucide, rendered inline so nothing depends on a
 * third-party CDN at runtime. Brand colours are kept where they help
 * recognition; near-black brands use the page's ink so they stay legible.
 */
/**
 * `tone` marks a one-colour image that disappears on one of the themes (white
 * art on the light pages, black art on the dark ones): CSS inverts it there.
 * `light` is a separate image for light pages when inverting would spoil it.
 */
type Icon = { src: string; tone?: 'white' | 'black'; light?: string } | { Icon: IconType; color: string };

const img = (src: string, tone?: 'white' | 'black', light?: string): Icon => ({ src, tone, light });
const si = (Icon: IconType, color: string): Icon => ({ Icon, color });
const INK = 'currentColor';

export const TECH = {
  cpp: { label: 'C++', icon: si(SiCplusplus, '#3a7fc4') },
  cpp20: { label: 'C++20', icon: si(SiCplusplus, '#3a7fc4') },
  c: { label: 'C', icon: si(SiC, '#7d8fc4') },
  'c-cpp': { label: 'C/C++', icon: si(SiCplusplus, '#3a7fc4') },
  python: { label: 'Python', icon: img('/images/tech_icons/python.png') },
  java: { label: 'Java', icon: img('/images/tech_icons/java.png') },
  javascript: { label: 'JavaScript', icon: img('/images/tech_icons/javascript.png') },
  typescript: { label: 'TypeScript', icon: si(SiTypescript, '#3178c6') },
  'ts-js': { label: 'TypeScript/JavaScript', icon: si(SiTypescript, '#3178c6') },
  sql: { label: 'SQL', icon: img('/images/tech_icons/sql.png') },
  lua: { label: 'Lua', icon: si(SiLua, '#8a8fe8') },
  // a neutral block: no platform logo
  robloxstudio: { label: 'Roblox Studio', icon: si(LuBlocks, INK) },
  qt: { label: 'Qt 6', icon: si(SiQt, '#41cd52') },
  docker: { label: 'Docker', icon: si(SiDocker, '#2496ed') },
  ollama: { label: 'Ollama', icon: si(SiOllama, INK) },
  react: { label: 'React', icon: img('/images/tech_icons/react.png') },
  nextjs: { label: 'Next.js', icon: img('/images/tech_icons/nextjs.png', 'white') },
  nodejs: { label: 'Node.js', icon: si(SiNodedotjs, '#5fa04e') },
  redux: { label: 'Redux', icon: si(SiRedux, '#9a72d6') },
  tailwind: { label: 'Tailwind CSS', icon: img('/images/tech_icons/tailwindcss.png') },
  flask: { label: 'Flask', icon: img('/images/tech_icons/flask.png', 'white') },
  fastapi: { label: 'FastAPI', icon: si(SiFastapi, '#05a898') },
  threejs: { label: 'Three.js', icon: img('/images/tech_icons/threejs.png', 'white') },
  blender: { label: 'Blender', icon: si(SiBlender, '#e87d0d') },
  postgresql: { label: 'PostgreSQL', icon: si(SiPostgresql, '#6a95e8') },
  supabase: { label: 'Supabase', icon: si(SiSupabase, '#3fcf8e') },
  vectordb: { label: 'Vector databases', icon: si(LuDatabase, INK) },
  aws: { label: 'AWS', icon: si(SiAmazonwebservices, '#ff9900') },
  textract: { label: 'AWS Textract', icon: si(SiAmazonwebservices, '#ff9900') },
  gcp: { label: 'Google Cloud', icon: si(SiGooglecloud, '#4285f4') },
  jira: { label: 'Jira', icon: si(SiJira, '#2684ff') },
  firebase: { label: 'Firebase', icon: img('/images/tech_icons/firebase.png') },
  claude: { label: 'Claude API', icon: img('/images/tech_icons/claude.svg') },
  gemini: { label: 'Gemini', icon: si(SiGooglegemini, '#8e9df2') },
  rag: { label: 'RAG', icon: img('/images/tech_icons/rag.png') },
  'rag-long': { label: 'Retrieval-Augmented Generation (RAG)', icon: img('/images/tech_icons/rag.png') },
  tensorflow: { label: 'TensorFlow.js', icon: si(SiTensorflow, '#ff8a1f') },
  pytorch: { label: 'PyTorch', icon: si(SiPytorch, '#ee4c2c') },
  // pandas' own variant for dark backgrounds: light bars, brand yellow and pink kept
  pandas: { label: 'pandas', icon: img('/images/tech_icons/pandas-light.png', undefined, '/images/tech_icons/pandas.png') },
  langchain: { label: 'LangChain', icon: img('/images/tech_icons/langchain.png', 'black') },
  cnn: { label: 'Convolutional Neural Networks', icon: img('/images/tech_icons/cnn.png', 'black') },
  twilio: { label: 'Twilio SMS', icon: si(SiTwilio, '#f22f46') },
  esp32: { label: 'ESP32', icon: si(SiEspressif, '#e7352c') },
  git: { label: 'Git', icon: img('/images/tech_icons/git.svg') },
  linux: { label: 'Linux', icon: img('/images/tech_icons/linux.png') },
  cicd: { label: 'CI/CD', icon: si(SiGithubactions, '#3d9bff') },
  cunit: { label: 'CUnit', icon: si(LuCheckCheck, INK) },
  pytest: { label: 'pytest', icon: si(SiPytest, '#2aa9e6') },
  dsa: { label: 'Data Structures & Algorithms', icon: si(LuBlocks, INK) },
  oop: { label: 'Object-Oriented Programming', icon: si(LuBoxes, INK) },
  systems: { label: 'Systems Programming', icon: si(LuCpu, INK) },
  rest: { label: 'REST APIs', icon: si(LuWebhook, INK) },
  mvc: { label: 'MVC Architecture', icon: si(LuLayers, INK) },
  testing: { label: 'Unit Testing', icon: si(LuTestTube, INK) },
} satisfies Record<string, { label: string; icon: Icon }>;

export type TechId = keyof typeof TECH;

export function TechBadge({ id }: { id: TechId }) {
  const t = TECH[id];
  const icon = t.icon;
  return (
    <span className="tech-badge">
      {'src' in icon ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={icon.src} alt="" width={16} height={16} decoding="async" data-tone={icon.tone} data-on={icon.light ? 'dark' : undefined} />
          {icon.light && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={icon.light} alt="" width={16} height={16} decoding="async" data-on="light" />
          )}
        </>
      ) : (
        <icon.Icon aria-hidden="true" style={{ color: icon.color }} />
      )}
      <span>{t.label}</span>
    </span>
  );
}

export function TechList({ ids, label = 'Technologies' }: { ids: readonly TechId[]; label?: string }) {
  return (
    <ul className="tech-list" aria-label={label}>
      {ids.map((id) => (
        <li key={id}>
          <TechBadge id={id} />
        </li>
      ))}
    </ul>
  );
}
