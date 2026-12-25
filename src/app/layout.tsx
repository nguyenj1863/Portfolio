import type { Metadata, Viewport } from 'next';
import { Archivo, IBM_Plex_Mono } from 'next/font/google';
import '../styles/globals.css';
import '../styles/study.css';
import { GROUND, SITE } from '@/content/site';
import { STOPS, STUDY } from '@/content/stops';

const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-archivo',
  display: 'swap',
});
const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-plex-mono',
  display: 'swap',
  // the automatic stand-in is Arial at 135%, far wider in capitals: lines jumped when the font arrived
  adjustFontFallback: false,
  fallback: ['Consolas Fitted', 'Menlo', 'monospace'],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s · ${SITE.name}` },
  description: SITE.description,
  icons: { icon: '/favicon.ico' },
};

export const viewport: Viewport = {
  themeColor: GROUND.dark,
  colorScheme: 'dark light',
};

/** path -> theme, so the first paint already has the stop's colours */
const THEMES: Record<string, string> = {};
for (const s of STOPS) {
  for (const e of s.entries) {
    THEMES[e.path] = s.theme;
    if (e.study) THEMES[e.path + STUDY] = s.theme;
  }
  if (s.entries.length > 1) THEMES[`/${s.id}`] = s.theme;
}

/**
 * Runs before the first paint:
 * - data-gl: whether the 3D stage can run (no WebGL 2, ?nogl or save-data: the page shows stills);
 * - data-intro="pending": the opening will play (a normal entry to the homepage), so the
 *   homepage's words wait for it instead of flashing first. Not on a connection the browser
 *   reports as 2G or 3G: the homepage's models could not arrive in time for the opening, so the
 *   words show at once. (Its bandwidth estimate is no guide: a fresh profile reports 1.6 Mbps
 *   on any network.) A failsafe in the CSS shows them anyway if the script that runs the
 *   opening is slow or never arrives; Experience skips the opening if the stage arrives late.
 * - data-paused: the visitor paused the scenes earlier in this tab (sessionStorage "paused",
 *   kept by Experience), so they stay still and the opening doesn't play.
 * - data-theme: the stop's colours.
 * - __beats: when the browser called back for its first frames, while there is nothing to draw
 *   yet. They show its own pace: the display's rate, or a cap (a phone saving power runs at 30
 *   a second), which the stage must not take for slow drawing (lib/stage/pace.ts).
 */
const PREPAINT = `try{var h=document.documentElement,q=location.search,c=navigator.connection,p=location.pathname.replace(/\\/+$/,'')||'/';var t=${JSON.stringify(THEMES)};h.dataset.theme=t[p]||'dark';var gl=!!window.WebGL2RenderingContext&&!/[?&]nogl/.test(q)&&!(c&&c.saveData);h.dataset.gl=gl?'on':'off';var z=false;try{z=sessionStorage.getItem('paused')==='1'}catch(e){}if(z)h.dataset.paused='';var n=performance.getEntriesByType&&performance.getEntriesByType('navigation')[0];if(gl&&p==='/'&&!(n&&n.type==='back_forward')&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!/[?&]nointro/.test(q)&&!z&&!(c&&/2g|3g/.test(c.effectiveType||'')))h.dataset.intro='pending';if(gl){var b=window.__beats=[];requestAnimationFrame(function f(k){if(b.push(k)<40)requestAnimationFrame(f)})}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${plexMono.variable}`} data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREPAINT }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
