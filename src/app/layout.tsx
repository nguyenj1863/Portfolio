import type { Metadata, Viewport } from 'next';
import { Archivo, JetBrains_Mono } from 'next/font/google';
import '../styles/globals.css';
import '../styles/study.css';
import { GROUND, SITE } from '@/content/site';
import { ENTRIES, SECTIONS, studyOf } from '@/content/stops';
import { PATIENCE } from '@/lib/stage/models';

/** the text, and in its narrow cut the names (globals.css); what is printed on the sculptures too (stipple/picture.ts) */
const text = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-text',
  display: 'swap',
  // the automatic stand-in is Arial for both cuts: a name in it would be a third too wide
  adjustFontFallback: false,
  fallback: ['Arial Fitted', 'Arial', 'sans-serif'],
});
/** the labels, and what is printed on the technologies */
const label = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-label',
  display: 'swap',
  // the automatic stand-in is Arial at 135%, far wider in capitals: lines jumped when the font arrived
  adjustFontFallback: false,
  fallback: ['Consolas Fitted', 'Menlo', 'monospace'],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s · ${SITE.name}` },
  description: SITE.description,
  // what others made, and the terms it comes under: a file of its own, not a part of the page
  icons: { icon: '/favicon.ico', other: { rel: 'license', url: '/licenses.txt' } },
};

export const viewport: Viewport = {
  themeColor: GROUND.dark,
  colorScheme: 'dark light',
};

/** path -> theme, so the first paint already has the entry's colours */
const THEMES: Record<string, string> = {};
for (const e of ENTRIES) {
  THEMES[e.path] = e.theme;
  if (e.study) THEMES[studyOf(e)] = e.theme;
}
for (const s of SECTIONS) if (s.entries.length > 1) THEMES[`/${s.id}`] = s.entries[0].theme;

/**
 * Runs before the first paint:
 * - data-gl: whether the 3D stage can run (no WebGL 2, ?nogl or save-data: the page shows stills);
 * - data-intro: the opening will play: a normal entry to the homepage (or a reload of it) for the
 *   first time in this tab. It never plays again on the way back from anywhere (sessionStorage
 *   "opened"), nor for a visitor who asked for less motion. The words wait for it (globals.css),
 *   but not for long: when it hasn't begun after PATIENCE the page shows itself without.
 * - data-paused: the visitor paused the scenes earlier in this tab (sessionStorage "paused",
 *   kept by Experience), so they stay still and the opening doesn't play.
 * - data-theme: the entry's colours.
 * - __beats: when the browser called back for its first frames, while there is nothing to draw
 *   yet. They show its own pace: the display's rate, or a cap (a phone saving power runs at 30
 *   a second), which the stage must not take for slow drawing (lib/stage/pace.ts).
 */
const PREPAINT = `try{var h=document.documentElement,q=location.search,c=navigator.connection,p=location.pathname.replace(/\\/+$/,'')||'/';var t=${JSON.stringify(THEMES)};h.dataset.theme=t[p]||'dark';var gl=!!window.WebGL2RenderingContext&&!/[?&]nogl/.test(q)&&!(c&&c.saveData);h.dataset.gl=gl?'on':'off';var z=false;try{z=sessionStorage.getItem('paused')==='1'}catch(e){}if(z)h.dataset.paused='';var n=performance.getEntriesByType&&performance.getEntriesByType('navigation')[0],y=n?n.type:'navigate',o=false;try{o=sessionStorage.getItem('opened')==='1';sessionStorage.setItem('opened','1')}catch(e){}if(gl&&p==='/'&&(y==='reload'||(y==='navigate'&&!o))&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!/[?&]nointro/.test(q)&&!z){h.dataset.intro='';setTimeout(function(){if(h.dataset.intro==='')delete h.dataset.intro},${PATIENCE})}if(gl){var b=window.__beats=[];requestAnimationFrame(function f(k){if(b.push(k)<40)requestAnimationFrame(f)})}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${label.variable}`} data-theme="dark" suppressHydrationWarning>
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
