/** a real screenshot; opens by itself, larger, in a new tab */
export function Shot({ src, w, h, alt, children, className = '' }: { src: string; w: number; h: number; alt: string; children?: React.ReactNode; className?: string }) {
  return (
    <figure className={`shot ${className}`}>
      <a href={src} target="_blank" rel="noopener">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={w} height={h} alt={alt} loading="lazy" decoding="async" />
        <span className="sr-only"> (opens larger in a new tab)</span>
      </a>
      {children && <figcaption>{children}</figcaption>}
    </figure>
  );
}
