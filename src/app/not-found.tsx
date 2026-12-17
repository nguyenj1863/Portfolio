import Link from 'next/link';
import { SectionHeading } from '@/components/ui/SectionHeading';

export default function NotFound() {
  return (
    <div>
      <SectionHeading as="h1" rotate={-4}>
        Nothing here
      </SectionHeading>
      <p className="prose-site mb-8 max-w-xl">
        This page doesn&rsquo;t exist (or it wandered off). Everything else is one click away.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/" scroll={false} className="pill">
          Home
        </Link>
        <Link href="/work" className="pill pill--quiet">
          Recent Projects
        </Link>
        <Link href="/about" className="pill pill--quiet">
          About
        </Link>
      </div>
    </div>
  );
}
