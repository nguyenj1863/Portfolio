import type { IconType } from 'react-icons';
import {
  SiAmazonwebservices,
  SiBlender,
  SiC,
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
 * Simple Icons or Lucide, rendered inline so nothing depends on a third-party
 * CDN. Brand colours are kept where they help recognition; near-black brands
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

export const TECH = {
  cpp20: { label: 'C++20', icon: si(SiCplusplus, '#3a7fc4') },
  c: { label: 'C', icon: si(SiC, '#7d8fc4') },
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

/** a technology in an entry, and what John did with it there (one short sentence) */
export interface TechUse {
  id: TechId;
  how: string;
}

export function TechBadge({ id }: { id: TechId }) {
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

/** the technologies of an entry with what each was used for; the stage shows the same ones as objects */
export function TechList({ uses, className = 'tech-list' }: { uses: readonly TechUse[]; className?: string }) {
  return (
    <dl className={className}>
      {uses.map((u) => (
        <div key={u.id}>
          <dt>
            <TechBadge id={u.id} />
          </dt>
          <dd>{u.how}</dd>
        </div>
      ))}
    </dl>
  );
}
