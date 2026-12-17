import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="page chapter-solid" data-theme="dark" data-chapter="home">
      <div className="page-inner">
        <p className="eyebrow">
          <span className="eyebrow-track">404</span>
          <span>Skipped groove</span>
        </p>
        <h1 className="case-title">Nothing here</h1>
        <p className="case-tagline">This page doesn&rsquo;t exist (or it wandered off). Everything else is one click away.</p>
        <div className="entry-links">
          <Link href="/" className="btn btn-primary btn-sm">
            Home
          </Link>
          <Link href="/#projects" className="btn btn-ghost btn-sm">
            Projects
          </Link>
          <Link href="/overview" className="btn btn-ghost btn-sm">
            Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
