import type { Metadata, Viewport } from 'next';
import { Archivo, IBM_Plex_Mono } from 'next/font/google';
import '../styles/globals.css';
import { SITE } from '@/content/site';
import { StudioProvider } from '@/components/studio/StudioProvider';
import { Director } from '@/components/studio/Director';
import { TopBar, TrackNav } from '@/components/studio/Chrome';

const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-archivo',
  display: 'swap',
});
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-plex-mono', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s · ${SITE.name}` },
  description: SITE.description,
  icons: { icon: '/favicon.ico' },
  openGraph: { title: SITE.title, description: SITE.description, type: 'website', url: SITE.url },
};

export const viewport: Viewport = {
  themeColor: '#0b0b0b',
  colorScheme: 'dark light',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${plexMono.variable}`} data-studio="off" suppressHydrationWarning>
      <head>
        {/* before first paint: the page is laid out for the studio wherever one is expected, so a slow
            script doesn't shift it (data-studio="off" stays without JavaScript or WebGL 2, with save-data
            and with ?nogl); the intro copy is held back when the opening sequence will play; smooth
            scrolling waits for the load, so a deep link lands on its section instead of gliding there */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var h=document.documentElement,c=navigator.connection;if(window.WebGL2RenderingContext&&!/[?&]nogl/.test(location.search)&&!(c&&c.saveData))h.dataset.studio='loading';if(location.pathname==='/'&&!location.hash&&!sessionStorage.getItem('studio-intro')&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!/[?&](nogl|nointro)/.test(location.search)&&window.WebGL2RenderingContext)h.dataset.intro='pending';addEventListener('load',function(){requestAnimationFrame(function(){h.dataset.smooth='1'})})}catch(e){}",
          }}
        />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <StudioProvider>
          <Director>
            <TopBar />
            {/* fixed to the bottom of the screen, but first in the tab order after the top bar: the sections are one Tab away */}
            <TrackNav />
            <main id="main">{children}</main>
          </Director>
        </StudioProvider>
      </body>
    </html>
  );
}
