import type { IconType } from 'react-icons';
import { GenIcon } from 'react-icons/lib';
import {
  SiAmazonwebservices,
  SiBlender,
  SiCmake,
  SiCplusplus,
  SiDocker,
  SiEspressif,
  SiFastapi,
  SiGooglecloud,
  SiGooglegemini,
  SiLua,
  SiMapbox,
  SiOllama,
  SiPostgresql,
  SiPytorch,
  SiQt,
  SiRaspberrypi,
  SiRobloxstudio,
  SiTensorflow,
  SiTwilio,
  SiTypescript,
} from 'react-icons/si';
import { FaFileExcel, FaKey, FaMicrosoft } from 'react-icons/fa6';

/**
 * Every technology an entry shows, with its icon. Add a line here when an
 * entry needs a new one (the whole table ships to the browser, so it holds
 * nothing else). Local images are the original site's assets; the rest are
 * Simple Icons and Font Awesome, rendered inline so nothing depends on a
 * third-party CDN. Brand colours are kept where they help recognition; near-black brands
 * use the page's ink so they stay legible.
 *
 * `tone` marks white one-colour art, which would disappear on the light pages:
 * CSS inverts it there. `light` is a separate image for light pages when
 * inverting would spoil it.
 */
type Icon = { src: string; tone?: 'white'; light?: string } | { Icon: IconType; color: string };

const img = (src: string, tone?: 'white', light?: string): Icon => ({ src, tone, light });
const si = (Icon: IconType, color: string): Icon => ({ Icon, color });
const INK = 'currentColor';

/** C in the hexagon that C++ has: Simple Icons only has the letter, which would stand beside the same letter */
export const CHexagon: IconType = GenIcon({
  tag: 'svg',
  attr: { viewBox: '0 0 24 24' },
  child: [{ tag: 'path', attr: { d: 'M22.394 6c-.167-.29-.398-.543-.652-.69L12.926.22c-.509-.294-1.34-.294-1.848 0L2.26 5.31c-.508.293-.923 1.013-.923 1.6v10.18c0 .294.104.62.271.91.167.29.398.543.652.69l8.816 5.09c.508.293 1.34.293 1.848 0l8.816-5.09c.254-.147.485-.4.652-.69.167-.29.27-.616.27-.91V6.91c.003-.294-.1-.62-.268-.91zM12 19.11c-3.92 0-7.109-3.19-7.109-7.11 0-3.92 3.19-7.11 7.11-7.11a7.133 7.133 0 016.156 3.553l-3.076 1.78a3.567 3.567 0 00-3.08-1.78A3.56 3.56 0 008.444 12 3.56 3.56 0 0012 15.555a3.57 3.57 0 003.08-1.778l3.078 1.78A7.135 7.135 0 0112 19.11z' }, child: [] }],
});

export const TECH = {
  cpp20: { label: 'C++20', icon: si(SiCplusplus, '#3a7fc4') },
  c: { label: 'C', icon: si(CHexagon, '#7d8fc4') },
  python: { label: 'Python', icon: img('/images/tech_icons/python.png') },
  java: { label: 'Java', icon: img('/images/tech_icons/java.png') },
  javascript: { label: 'JavaScript', icon: img('/images/tech_icons/javascript.png') },
  typescript: { label: 'TypeScript', icon: si(SiTypescript, '#3178c6') },
  lua: { label: 'Lua', icon: si(SiLua, '#8a8fe8') },
  robloxstudio: { label: 'Roblox Studio', icon: si(SiRobloxstudio, INK) },
  qt: { label: 'Qt 6', icon: si(SiQt, '#41cd52') },
  cmake: { label: 'CMake', icon: si(SiCmake, INK) },
  docker: { label: 'Docker', icon: si(SiDocker, '#2496ed') },
  ollama: { label: 'Ollama', icon: si(SiOllama, INK) },
  react: { label: 'React', icon: img('/images/tech_icons/react.png') },
  nextjs: { label: 'Next.js', icon: img('/images/tech_icons/nextjs.png', 'white') },
  flask: { label: 'Flask', icon: img('/images/tech_icons/flask.png', 'white') },
  fastapi: { label: 'FastAPI', icon: si(SiFastapi, '#05a898') },
  threejs: { label: 'Three.js', icon: img('/images/tech_icons/threejs.png', 'white') },
  blender: { label: 'Blender', icon: si(SiBlender, '#e87d0d') },
  postgresql: { label: 'PostgreSQL', icon: si(SiPostgresql, '#6a95e8') },
  textract: { label: 'AWS Textract', icon: si(SiAmazonwebservices, '#ff9900') },
  googlecloud: { label: 'Google Cloud', icon: si(SiGooglecloud, '#5a94f5') },
  raspberrypi: { label: 'Raspberry Pi', icon: si(SiRaspberrypi, '#d2356b') },
  twilio: { label: 'Twilio', icon: si(SiTwilio, '#f22f46') },
  espressif: { label: 'ESP32', icon: si(SiEspressif, '#e7352c') },
  mapbox: { label: 'Mapbox', icon: si(SiMapbox, INK) },
  excel: { label: 'Excel', icon: si(FaFileExcel, '#1f9d5a') },
  office: { label: 'Microsoft 365', icon: si(FaMicrosoft, INK) },
  mfa: { label: 'MFA', icon: si(FaKey, INK) },
  claude: { label: 'Claude API', icon: img('/images/tech_icons/claude.svg') },
  gemini: { label: 'Gemini', icon: si(SiGooglegemini, '#8e9df2') },
  tensorflow: { label: 'TensorFlow.js', icon: si(SiTensorflow, '#ff8a1f') },
  pytorch: { label: 'PyTorch', icon: si(SiPytorch, '#ee4c2c') },
  // pandas' own variant for dark backgrounds: light bars, brand yellow and pink kept
  pandas: { label: 'pandas', icon: img('/images/tech_icons/pandas-light.png', undefined, '/images/tech_icons/pandas.png') },
} satisfies Record<string, { label: string; icon: Icon }>;

export type TechId = keyof typeof TECH;

function TechBadge({ id }: { id: TechId }) {
  const t = TECH[id];
  const icon = t.icon;
  return (
    <span className="tech-badge">
      {'src' in icon ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={icon.src} alt="" width={16} height={16} loading="lazy" decoding="async" data-tone={icon.tone} data-on={icon.light ? 'dark' : undefined} />
          {icon.light && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={icon.light} alt="" width={16} height={16} loading="lazy" decoding="async" data-on="light" />
          )}
        </>
      ) : (
        <icon.Icon aria-hidden="true" style={{ color: icon.color }} />
      )}
      <span>{t.label}</span>
    </span>
  );
}

/** the technologies of an entry; the stage shows the same ones as nameplates */
export function TechList({ ids, className = 'tech-list' }: { ids: readonly TechId[]; className?: string }) {
  return (
    <ul className={className} aria-label="Technologies">
      {ids.map((id) => (
        <li key={id}>
          <TechBadge id={id} />
        </li>
      ))}
    </ul>
  );
}
