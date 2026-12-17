import type { Metadata, Viewport } from 'next';
import { DM_Mono, Manrope } from 'next/font/google';
import '../styles/globals.css';
import { SITE } from '@/content/site';
import { StageProvider } from '@/components/stage/StageProvider';
import { Shell } from '@/components/shell/Shell';
import { DevTools } from '@/components/dev/DevTools';

// The original design declared these families but never loaded them, so
// visitors saw Times New Roman / Consolas. They are now self-hosted.
const manrope = Manrope({ subsets: ['latin'], weight: ['300', '400', '500', '700', '800'], variable: '--font-manrope', display: 'swap' });
const dmMono = DM_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-dm-mono', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s · ${SITE.name}` },
  description: SITE.description,
  icons: { icon: '/favicon.ico' },
  openGraph: { title: SITE.title, description: SITE.description, type: 'website', url: SITE.url },
};

export const viewport: Viewport = {
  themeColor: '#1e1e1e',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${dmMono.variable}`}>
      <body>
        <StageProvider>
          <Shell>{children}</Shell>
        </StageProvider>
        {process.env.NODE_ENV !== 'production' && <DevTools />}
      </body>
    </html>
  );
}
