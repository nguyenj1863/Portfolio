'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The site's hand-drawn heading: bold outlined text, an ellipse that draws
 * itself around the words the first time the heading scrolls into view, and
 * a rule that runs to a small sparkle. Same look as the original pages.
 */
export function SectionHeading({
  children,
  as: Tag = 'h2',
  id,
  rotate = -5,
  size = 'lg',
}: {
  children: ReactNode;
  as?: 'h1' | 'h2';
  id?: string;
  rotate?: number;
  size?: 'lg' | 'md';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className="section-heading" data-size={size} data-seen={seen ? '1' : '0'}>
      <span className="section-heading-word">
        <svg className="section-heading-ellipse" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
          <ellipse cx="100" cy="30" rx="95" ry="24" pathLength={100} transform={`rotate(${rotate} 100 30)`} />
        </svg>
        <Tag id={id} className="section-heading-text">
          {children}
        </Tag>
      </span>
      <span className="section-heading-rule" aria-hidden="true">
        <span className="section-heading-line" />
        <Sparkle />
      </span>
    </div>
  );
}

export function Sparkle({ size = 18, filled = false }: { size?: number; filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" className="sparkle" aria-hidden="true" focusable="false">
      <path
        d="M10 2L12 8L18 10L12 12L10 18L8 12L2 10L8 8L10 2Z"
        fill={filled ? 'var(--primary)' : 'var(--background)'}
        stroke="var(--primary)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
