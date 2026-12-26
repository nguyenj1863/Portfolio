import type { IconType } from 'react-icons';
import { GenIcon } from 'react-icons/lib';
import {
  SiAmazonwebservices,
  SiBlender,
  SiClaude,
  SiCmake,
  SiCplusplus,
  SiDocker,
  SiEspressif,
  SiFastapi,
  SiFlask,
  SiGooglegemini,
  SiJavascript,
  SiLua,
  SiMapbox,
  SiNextdotjs,
  SiOllama,
  SiPostgresql,
  SiPython,
  SiPytorch,
  SiQt,
  SiRaspberrypi,
  SiReact,
  SiRobloxstudio,
  SiTensorflow,
  SiThreedotjs,
  SiTwilio,
  SiTypescript,
} from 'react-icons/si';
import { FaFileExcel, FaJava, FaKey, FaMicrosoft } from 'react-icons/fa6';

/**
 * Every technology an entry shows, with its icon. Add a line here when an
 * entry needs a new one (the whole table ships to the browser, so it holds
 * nothing else). The icons are Simple Icons and Font Awesome, one colour each:
 * they take the colour of the words beside them, in the lists here and on the
 * nameplates of the stage (lib/stage/label.ts).
 */

/** C in the hexagon that C++ has: Simple Icons only has the letter, which would stand beside the same letter */
const CHexagon: IconType = GenIcon({
  tag: 'svg',
  attr: { viewBox: '0 0 24 24' },
  child: [{ tag: 'path', attr: { d: 'M22.394 6c-.167-.29-.398-.543-.652-.69L12.926.22c-.509-.294-1.34-.294-1.848 0L2.26 5.31c-.508.293-.923 1.013-.923 1.6v10.18c0 .294.104.62.271.91.167.29.398.543.652.69l8.816 5.09c.508.293 1.34.293 1.848 0l8.816-5.09c.254-.147.485-.4.652-.69.167-.29.27-.616.27-.91V6.91c.003-.294-.1-.62-.268-.91zM12 19.11c-3.92 0-7.109-3.19-7.109-7.11 0-3.92 3.19-7.11 7.11-7.11a7.133 7.133 0 016.156 3.553l-3.076 1.78a3.567 3.567 0 00-3.08-1.78A3.56 3.56 0 008.444 12 3.56 3.56 0 0012 15.555a3.57 3.57 0 003.08-1.778l3.078 1.78A7.135 7.135 0 0112 19.11z' }, child: [] }],
});

export const TECH = {
  cpp20: { label: 'C++20', Icon: SiCplusplus },
  c: { label: 'C', Icon: CHexagon },
  python: { label: 'Python', Icon: SiPython },
  java: { label: 'Java', Icon: FaJava },
  javascript: { label: 'JavaScript', Icon: SiJavascript },
  typescript: { label: 'TypeScript', Icon: SiTypescript },
  lua: { label: 'Lua', Icon: SiLua },
  robloxstudio: { label: 'Roblox Studio', Icon: SiRobloxstudio },
  qt: { label: 'Qt 6', Icon: SiQt },
  cmake: { label: 'CMake', Icon: SiCmake },
  docker: { label: 'Docker', Icon: SiDocker },
  ollama: { label: 'Ollama', Icon: SiOllama },
  react: { label: 'React', Icon: SiReact },
  nextjs: { label: 'Next.js', Icon: SiNextdotjs },
  flask: { label: 'Flask', Icon: SiFlask },
  fastapi: { label: 'FastAPI', Icon: SiFastapi },
  threejs: { label: 'Three.js', Icon: SiThreedotjs },
  blender: { label: 'Blender', Icon: SiBlender },
  postgresql: { label: 'PostgreSQL', Icon: SiPostgresql },
  textract: { label: 'AWS Textract', Icon: SiAmazonwebservices },
  raspberrypi: { label: 'Raspberry Pi', Icon: SiRaspberrypi },
  twilio: { label: 'Twilio', Icon: SiTwilio },
  espressif: { label: 'ESP32', Icon: SiEspressif },
  mapbox: { label: 'Mapbox', Icon: SiMapbox },
  excel: { label: 'Excel', Icon: FaFileExcel },
  office: { label: 'Microsoft 365', Icon: FaMicrosoft },
  mfa: { label: 'MFA', Icon: FaKey },
  claude: { label: 'Claude API', Icon: SiClaude },
  gemini: { label: 'Gemini', Icon: SiGooglegemini },
  tensorflow: { label: 'TensorFlow.js', Icon: SiTensorflow },
  pytorch: { label: 'PyTorch', Icon: SiPytorch },
} satisfies Record<string, { label: string; Icon: IconType }>;

export type TechId = keyof typeof TECH;

/** the technologies of an entry; the stage shows the same ones as nameplates */
export function TechList({ ids, className = 'tech-list' }: { ids: readonly TechId[]; className?: string }) {
  return (
    <ul className={className} aria-label="Technologies">
      {ids.map((id) => {
        const { label, Icon } = TECH[id];
        return (
          <li key={id} className="tech-badge">
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </li>
        );
      })}
    </ul>
  );
}
