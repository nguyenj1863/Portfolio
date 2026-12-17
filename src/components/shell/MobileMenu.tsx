'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AiOutlineMenu } from 'react-icons/ai';
import { LuX } from 'react-icons/lu';
import { NAV } from '@/content/site';
import { SocialLinks } from './Column';

/** Compact-screen navigation for interior pages. */
export function MobileMenu({ pathname, hidden }: { pathname: string; hidden: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const el = panel.current;
    el?.querySelector<HTMLElement>('a,button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
      if (e.key === 'Tab' && el) {
        const items = [...el.querySelectorAll<HTMLElement>('a,button')];
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  if (hidden) return null;

  const links = [{ href: '/', label: 'Home' }, ...NAV];
  return (
    <div className="mobile-menu">
      <button
        ref={button}
        type="button"
        className="mobile-menu-button"
        aria-expanded={open}
        aria-controls="mobile-menu-panel"
        aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <LuX className="text-xl" aria-hidden="true" /> : <AiOutlineMenu className="text-xl" aria-hidden="true" />}
      </button>
      {open && (
        <div ref={panel} id="mobile-menu-panel" role="dialog" aria-modal="true" aria-label="Menu" className="mobile-menu-panel">
          <nav aria-label="Main">
            <ul className="flex flex-col items-center gap-1">
              {links.map((l) => {
                const active = l.href === '/' ? pathname === '/' : pathname.startsWith(l.href);
                return (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      scroll={l.href !== '/'}
                      aria-current={active ? 'page' : undefined}
                      className={`block px-4 py-2 text-base font-body neon-glow ${active ? 'font-bold tracking-tighter' : 'font-light'}`}
                    >
                      {l.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="pt-3">
            <SocialLinks compact />
          </div>
        </div>
      )}
    </div>
  );
}
