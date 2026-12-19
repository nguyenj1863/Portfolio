import { notFound } from 'next/navigation';
import { Lab } from '@/components/lab/Lab';

/** Development bench for the stage renderer. Not part of the production site. */
export default function LabPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <Lab />;
}
