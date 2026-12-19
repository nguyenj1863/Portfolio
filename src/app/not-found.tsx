/** a path that is not a stop: a plain way back (full page loads, so the stage starts fresh) */
export default function NotFound() {
  return (
    <main id="main" className="lost">
      <p className="kicker">
        <span className="kicker-n">404</span>
        <span>Not found</span>
      </p>
      <h1 className="title">Nothing here.</h1>
      <p className="summary">This page doesn&rsquo;t exist, or it has moved.</p>
      <p className="links">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/">Back to the start</a>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/study-pet">Projects</a>
      </p>
    </main>
  );
}
