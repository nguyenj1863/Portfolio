import { existsSync } from 'node:fs';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { PHOTO } from '@/content/previews';
import { ENTRIES, SECTIONS, locate, nameOf, studyOf } from '@/content/stops';
import { GROUND, SITE } from '@/content/site';
import { Experience } from '@/components/site/Experience';

type Params = { params: Promise<{ slug?: string[] }> };

export const dynamicParams = false;

/** every entry has its own URL, rendered ahead of time */
export function generateStaticParams() {
  const paths = new Set<string>(ENTRIES.map((e) => e.path));
  // a case study opens over its entry, and so does the album gallery
  for (const e of ENTRIES) if (e.study) paths.add(studyOf(e));
  // a section with several entries has a path of its own, which opens the first one
  for (const s of SECTIONS) if (s.entries.length > 1) paths.add(`/${s.id}`);
  return [...paths].map((p) => ({ slug: p === '/' ? [] : p.slice(1).split('/') }));
}

const pathOf = (slug?: string[]) => (slug?.length ? `/${slug.join('/')}` : '/');

/** what a search result or a shared link says: every entry has its own words and its own picture */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const loc = locate(pathOf((await params).slug));
  if (!loc) return {};
  const e = loc.entry;
  const home = e.path === '/';
  const study = loc.study ? e.study : undefined;
  const title = study ? nameOf(e) : e.name;
  const description = home ? SITE.description : (study?.lead ?? [e.lead, e.award].filter(Boolean).join(' '));
  const url = study ? studyOf(e) : e.path;
  return {
    title: home ? { absolute: SITE.title } : title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      siteName: SITE.name,
      title: home ? SITE.title : `${title} · ${SITE.name}`,
      description,
      url,
      // npm run cards
      images: [{ url: `/images/cards/${e.scene}.jpg`, width: 1200, height: 630, alt: e.art }],
    },
  };
}

export async function generateViewport({ params }: Params): Promise<Viewport> {
  return { themeColor: GROUND[locate(pathOf((await params).slug))?.entry.theme ?? 'dark'] };
}

export default async function Page({ params }: Params) {
  const path = pathOf((await params).slug);
  const loc = locate(path);
  if (!loc) notFound();
  return <Experience initialPath={loc.study ? studyOf(loc.entry) : loc.entry.path} photo={existsSync(`public${PHOTO}`)} />;
}
