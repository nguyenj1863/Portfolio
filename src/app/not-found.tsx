/** a path that is not a stop: a plain way back (full page loads, so the stage starts fresh) */
export default function NotFound() {
  return (
    <main id="main" className="lost">
      <h1 className="title">Page not found</h1>
      <p className="meta">This page doesn&rsquo;t exist, or it has moved.</p>
      <p className="links">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="study" href="/">
          Go to the homepage
        </a>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/study-pet">Projects</a>
      </p>
    </main>
  );
}
