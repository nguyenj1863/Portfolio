import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ENTRIES, STOPS, locate } from '@/content/stops';
import { SITE } from '@/content/site';
import { Experience } from '@/components/site/Experience';

type Params = { params: Promise<{ slug?: string[] }> };

export const dynamicParams = false;

/** every stop has its own URL, rendered ahead of time */
export function generateStaticParams() {
  const paths = new Set<string>(ENTRIES.map((e) => e.path));
  // a grouped stop's own path opens its first entry
  for (const s of STOPS) if (s.entries.length > 1) paths.add(`/${s.id}`);
  return [...paths].map((p) => ({ slug: p === '/' ? [] : p.slice(1).split('/') }));
}

const pathOf = (slug?: string[]) => (slug?.length ? `/${slug.join('/')}` : '/');

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const loc = locate(pathOf((await params).slug));
  if (!loc) return {};
  const e = loc.entry;
  if (e.path === '/') return { title: { absolute: SITE.title }, description: SITE.description, alternates: { canonical: '/' } };
  const description = [e.summary, e.award].filter(Boolean).join(' ');
  return {
    title: e.title,
    description,
    alternates: { canonical: e.path },
    openGraph: { title: `${e.title} · ${SITE.name}`, description, url: e.path },
  };
}

export default async function Page({ params }: Params) {
  const path = pathOf((await params).slug);
  const loc = locate(path);
  if (!loc) notFound();
  return <Experience initialPath={loc.entry.path} />;
}
