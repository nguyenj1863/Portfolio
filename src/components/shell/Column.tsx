'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { AiOutlineLinkedin } from 'react-icons/ai';
import { FiGithub } from 'react-icons/fi';
import { MdOutlineMail } from 'react-icons/md';
import { NAV, SITE, SOCIALS } from '@/content/site';
import { useStage } from '@/components/stage/StageProvider';
import { Spring, SPRINGS } from '@/lib/motion/spring';
import { onTick } from '@/lib/motion/ticker';
import { prefersReducedMotion } from '@/lib/motion/reducedMotion';

/**
 * The glass nameplate. Pointer position tilts it a few degrees and moves a
 * specular highlight, so the flat pill quietly reveals it has depth.
 */
export function Nameplate({ onHome, heading = false }: { onHome?: () => void; heading?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rx = new Spring(0, SPRINGS.ui);
    const ry = new Spring(0, SPRINGS.ui);
    const mx = new Spring(50, SPRINGS.ui);
    const my = new Spring(30, SPRINGS.ui);
    let stop: (() => void) | null = null;
    const ensure = () => {
      if (stop) return;
      stop = onTick((dt) => {
        rx.step(dt);
        ry.step(dt);
        mx.step(dt);
        my.step(dt);
        el.style.setProperty('--rx', `${rx.value.toFixed(3)}deg`);
        el.style.setProperty('--ry', `${ry.value.toFixed(3)}deg`);
        el.style.setProperty('--mx', `${mx.value.toFixed(2)}%`);
        el.style.setProperty('--my', `${my.value.toFixed(2)}%`);
        if (rx.settled && ry.settled && mx.settled && my.settled) {
          stop?.();
          stop = null;
        }
      }, 0);
    };
    const move = (e: PointerEvent) => {
      if (prefersReducedMotion() || e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      ry.target = (px - 0.5) * 10;
      rx.target = -(py - 0.5) * 12;
      mx.target = px * 100;
      my.target = py * 100;
      ensure();
    };
    const leave = () => {
      rx.target = 0;
      ry.target = 0;
      mx.target = 50;
      my.target = 30;
      ensure();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      stop?.();
    };
  }, []);

  // on the homepage the name is the page's heading; inside, it is the way home
  return (
    <div role={heading ? 'heading' : undefined} aria-level={heading ? 1 : undefined}>
      <Link
        href="/"
        ref={ref}
        onClick={onHome}
        scroll={false}
        className="nameplate"
        aria-label={heading ? SITE.name : `${SITE.name}, home`}
      >
        <span className="nameplate-face">
          <span className="nameplate-text">{SITE.name}</span>
        </span>
      </Link>
    </div>
  );
}

const ICONS = {
  email: MdOutlineMail,
  linkedin: AiOutlineLinkedin,
  github: FiGithub,
} as const;

export function SocialLinks({ compact = false }: { compact?: boolean }) {
  return (
    <ul className="social-links" aria-label="Contact and profiles">
      {SOCIALS.map((s) => {
        const Icon = ICONS[s.key];
        const external = !s.href.startsWith('mailto:');
        return (
          <li key={s.key} className="relative group flex items-center">
            <a
              href={s.href}
              className="social-link"
              {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              aria-label={external ? `${s.label} (opens in a new tab)` : s.label}
            >
              <Icon className={s.key === 'github' ? 'text-xl' : 'text-2xl'} aria-hidden="true" />
            </a>
            {!compact && (
              <span className="social-tip" aria-hidden="true">
                {s.label}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const router = useRouter();
  const { stage } = useStage();

  return (
    <nav aria-label="Main" className="main-nav">
      <ul>
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + '/');
          const onClick = (e: ReactMouseEvent<HTMLAnchorElement>) => {
            onNavigate?.();
            // like the original site: choosing the open section again returns home
            if (pathname === item.href) {
              e.preventDefault();
              router.push('/', { scroll: false });
            }
          };
          return (
            <li key={item.href} className="nav-item" data-active={active ? '1' : '0'}>
              <svg viewBox="0 0 120 40" className="nav-ellipse" style={{ rotate: `${item.ellipse}deg` }} aria-hidden="true">
                <ellipse cx="60" cy="20" rx="55" ry="13" pathLength={100} />
              </svg>
              <Link
                href={item.href}
                onClick={onClick}
                aria-current={active ? 'page' : undefined}
                className="nav-link"
                onPointerEnter={(e) => stage?.lookAt(e.currentTarget)}
                onPointerLeave={() => stage?.lookAt(null)}
                onFocus={(e) => stage?.lookAt(e.currentTarget)}
                onBlur={() => stage?.lookAt(null)}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
