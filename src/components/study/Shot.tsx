/**
 * A real screenshot, shown in the page at a size that can be read. It is a
 * picture and nothing else: no link, no button, no larger version. Where a
 * screen is too dense, the file itself is a crop of the part that matters.
 */
export function Shot({ src, w, h, alt, children, className = '' }: { src: string; w: number; h: number; alt: string; children?: React.ReactNode; className?: string }) {
  return (
    <figure className={`shot ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} width={w} height={h} alt={alt} loading="lazy" decoding="async" />
      {children && <figcaption>{children}</figcaption>}
    </figure>
  );
}
