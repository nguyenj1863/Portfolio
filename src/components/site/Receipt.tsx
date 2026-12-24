'use client';

import type { CSSProperties, PointerEvent as Press } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EMAIL, LINES, NOTE, RECEIPT, SPOTS, openAt } from '@/content/receipt';
import { hand, receipt, useReceipt } from '@/lib/receipt';

/**
 * The open receipt, as a page. The paper and its print are on the stage; this
 * lies exactly over it with the same words, real links and real buttons, so it
 * can be read out, tabbed through and clicked. What the visitor's hand does to
 * the paper goes to the stage through lib/receipt.ts. Where colours are forced
 * the words show themselves.
 */
const SLOP = 5;

export function Receipt({ say }: { say: (text: string) => void }) {
  const { open } = useReceipt();
  return open ? <Open say={say} /> : null;
}

const spot = (id: (typeof SPOTS)[number]['id'] | null) => () => {
  hand.spot = id;
};

function Open({ say }: { say: (text: string) => void }) {
  const { back, copied } = useReceipt();
  const view = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(() => openAt(innerWidth, innerHeight));
  const press = useRef<{ id: number; x: number; y: number; drag: boolean } | null>(null);
  /** a drag that ends on a link doesn't follow it */
  const dragged = useRef(false);

  useEffect(() => {
    const html = document.documentElement;
    const site = document.querySelector<HTMLElement>('.site');
    const before = document.activeElement as HTMLElement | null;
    html.dataset.overlay = 'receipt';
    card.current?.focus({ preventScroll: true });
    if (site) site.inert = true;
    hand.scroll = 0;
    const onResize = () => setAt(openAt(innerWidth, innerHeight));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        receipt.close();
        return;
      }
      if (e.key !== 'Tab') return;
      // the keyboard stays with the receipt
      const all = [...(view.current?.querySelectorAll<HTMLElement>('a, button') ?? [])];
      const i = all.indexOf(document.activeElement as HTMLElement);
      const to = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : i === all.length - 1 ? 0 : i + 1;
      e.preventDefault();
      all[to]?.focus();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
      delete html.dataset.overlay;
      hand.over = hand.spot = null;
      hand.on = false;
      if (site) site.inert = false;
      if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(EMAIL);
    } catch {
      // no clipboard here (an old browser, a page without https): the way it was always done
      const t = document.createElement('textarea');
      t.value = EMAIL;
      t.style.cssText = 'position:fixed;opacity:0';
      card.current?.append(t);
      t.select();
      const ok = document.execCommand('copy');
      t.remove();
      if (!ok) {
        say(`Copying is not allowed here. The address is ${EMAIL}.`);
        return;
      }
    }
    receipt.copied();
    say('Email address copied.');
  }, [say]);

  // -- the hand on the paper --
  const where = (e: Press) => {
    const r = card.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width - 0.5, y: 0.5 - (e.clientY - r.top) / r.height };
  };
  const down = (e: Press<HTMLDivElement>) => {
    dragged.current = false;
    if (e.button !== 0 || !e.isPrimary) return;
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: false };
    Object.assign(hand, where(e), { dx: 0, dy: 0 });
  };
  const move = (e: Press<HTMLDivElement>) => {
    const p = press.current;
    if (!p) {
      if (e.pointerType === 'mouse') hand.over = where(e);
      return;
    }
    if (p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.drag) {
      if (Math.hypot(dx, dy) < SLOP) return;
      p.drag = dragged.current = true;
      hand.on = true;
      hand.spot = null;
      card.current?.setPointerCapture(e.pointerId);
    }
    hand.dx = dx;
    hand.dy = -dy;
  };
  const up = (e: Press<HTMLDivElement>) => {
    if (press.current?.id !== e.pointerId) return;
    press.current = null;
    hand.on = false;
    hand.dx = hand.dy = 0;
  };

  const k = at.w / RECEIPT.w;
  const place = ([x, y, w, h]: readonly number[]): CSSProperties => ({ left: x * k, top: y * k, width: w * k, height: h * k });
  const low = at.full > innerHeight;
  return (
    <div
      ref={view}
      className="receipt-view"
      data-overlay=""
      role="dialog"
      aria-modal="true"
      aria-label="Receipt with John Nguyen’s contact details"
      onScroll={(e) => (hand.scroll = e.currentTarget.scrollTop)}
      onClick={(e) => {
        // a click beside it puts it back
        if (!(e.target as Element).closest('.receipt, .receipt-keys') && !dragged.current) receipt.close();
      }}
    >
      <div className="receipt-page" style={{ height: at.full }}>
        <div
          ref={card}
          className="receipt"
          tabIndex={-1}
          style={{ left: at.left, top: at.top, width: at.w, height: at.h, fontSize: 16 * k, touchAction: low ? 'pan-y' : 'none' }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => (hand.over = null)}
          onDragStart={(e) => e.preventDefault()}
          onClickCapture={(e) => {
            if (!dragged.current) return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {back ? (
            <p className="receipt-note">{NOTE.text}</p>
          ) : (
            <>
              <h2 style={{ top: (LINES[0].y - LINES[0].px) * k }}>John Nguyen</h2>
              <p style={{ top: 82 * k }}>
                Software Engineer
                <br />
                Ontario, Canada
              </p>
              {SPOTS.map((s) =>
                s.href ? (
                  <a
                    key={s.id}
                    href={s.href}
                    style={place(s.box)}
                    {...(s.id === 'email' ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
                    onPointerEnter={spot(s.id)}
                    onPointerLeave={spot(null)}
                    onFocus={spot(s.id)}
                    onBlur={spot(null)}
                  >
                    {s.label}
                    {s.id !== 'email' && <span className="sr-only"> (opens in a new tab)</span>}
                  </a>
                ) : (
                  <button key={s.id} type="button" style={place(s.box)} onClick={copy} onPointerEnter={spot(s.id)} onPointerLeave={spot(null)} onFocus={spot(s.id)} onBlur={spot(null)}>
                    {copied ? 'Copied' : 'Copy'}
                    <span className="sr-only"> email address</span>
                  </button>
                ),
              )}
              <p style={{ top: 386 * k }}>1 × Iced Matcha Latte. Total: $0.00.</p>
              <p style={{ top: 530 * k }}>Thanks for stopping by :)</p>
            </>
          )}
        </div>
        <div className="receipt-keys" style={{ top: at.top + at.h + 16 }}>
          <button type="button" onClick={() => receipt.turn()}>
            Turn over
          </button>
          <button type="button" onClick={() => receipt.close()}>
            Put it back
          </button>
        </div>
      </div>
    </div>
  );
}
