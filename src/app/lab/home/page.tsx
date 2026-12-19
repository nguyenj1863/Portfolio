import { notFound } from 'next/navigation';
import { HomeLab } from '@/components/lab/HomeLab';

/** Development bench for the homepage scene. Not part of the production site. */
export default function HomeLabPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <HomeLab />;
}
