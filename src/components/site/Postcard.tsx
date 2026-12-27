import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { EMAIL, WAYS } from '@/content/mail';
import { SITE } from '@/content/site';
import { analytics } from '@/lib/analytics/clarity';
import { copyText } from '@/lib/copy';
import { clamp, Spring } from '@/lib/motion/spring';
import { onTick } from '@/lib/motion/ticker';

/** how long the card says that the address has been copied (ms) */
const SAYS = 1800;
/** how far it comes toward the visitor while it turns (px), and how far it leans (degrees) */
const LIFT = 44;
const LEAN = 2.2;

/**
 * The postcard behind every link to John's address. Its front is stamped and
 * addressed. Pressed, it turns over like a card in the hand, and the ways to
 * write stand on the lines of its back.
 */
export function Postcard({ turned, calm, back, say }: { turned: boolean; calm: boolean; back: () => void; say: (text: string) => void }) {
  const leaf = useRef<HTMLDivElement>(null);
  const [turn] = useState(() => new Spring(0, { frequency: 1.45, damping: 0.8 }));

  useLayoutEffect(() => {
    const el = leaf.current!;
    turn.target = turned ? 1 : 0;
    if (calm) turn.snap(turn.target);
    const draw = () => {
      // lying still it is not turned in space any more, whichever side is up: so its print is sharp
      const lies = Math.abs(turn.value - turn.target) < 0.002 && Math.abs(turn.velocity) < 0.03;
      if (lies) turn.snap(turn.target);
      el.dataset.up = lies ? (turned ? 'back' : 'front') : '';
      const over = Math.sin(clamp(turn.value, 0, 1) * Math.PI);
      el.style.transform = lies ? '' : `translateZ(${(over * LIFT).toFixed(1)}px) rotateZ(${(-over * LEAN).toFixed(2)}deg) rotateY(${(turn.value * 180).toFixed(2)}deg)`;
      el.style.setProperty('--shade', (over * 0.26).toFixed(3));
    };
    draw();
    return onTick((dt) => {
      if (turn.settled) return;
      turn.step(dt);
      draw();
    }, 51);
  }, [turned, calm, turn]);

  return (
    <div ref={leaf} className="mail-leaf">
      <div className="mail-side" inert={turned}>
        <Front />
      </div>
      <div className="mail-side mail-back" inert={!turned}>
        <Back over={back} say={say} />
      </div>
    </div>
  );
}

function Front() {
  return (
    <div className="card-mail">
      <p className="mail-from">
        {SITE.name}
        <br />
        University of Guelph
      </p>
      <span className="mail-stamp">
        <svg viewBox="0 0 40 46" aria-hidden="true">
          <path d="M8 35c-1.6-3-2.3-6.400-2-9.600C6.600 17 12.200 11 20 11s13.400 6 14 14.400c.3 3.200-.4 6.600-2 9.600-3 2.800-7.200 4-12 4s-9-1.200-12-4Z" fill="#f7f5ee" />
          <circle cx="13.600" cy="24.200" r="2" fill="#161816" />
          <circle cx="26.400" cy="24.200" r="2" fill="#161816" />
          <path d="M18.200 27.300h3.600l-1.800 2Z" fill="#161816" stroke="#161816" strokeLinejoin="round" strokeWidth=".8" />
          <path d="M20 29.300c-.3 1.700-1.600 2.500-3.200 2.300M20 29.300c.3 1.700 1.600 2.500 3.200 2.300" fill="none" stroke="#161816" strokeLinecap="round" strokeWidth="1" />
          <path d="M11 30.300l-4.200.5M11.300 32l-3.800 1.500M29 30.300l4.200.5M28.700 32l3.800 1.500" stroke="#161816" strokeLinecap="round" strokeWidth=".6" opacity=".6" />
        </svg>
      </span>
      <svg className="mail-mark" viewBox="0 0 76 44" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1">
          <circle cx="22" cy="22" r="18" />
          <circle cx="22" cy="22" r="12.500" />
          <path d="M43 11c6-4 10 4 16 0s10 4 16 0M44 18c6-4 10 4 16 0s9 3 15 0M44 25c6-4 10 4 16 0s9 3 15 0M43 32c6-4 10 4 16 0s10 4 16 0" />
        </g>
      </svg>
      <p className="mail-to">{EMAIL}</p>
    </div>
  );
}

/** what stands before each way: Gmail's and Outlook's own signs, an envelope, two sheets, a tick */
const SIGNS: Record<(typeof WAYS)[number]['id'] | 'copy' | 'done', ReactNode> = {
  gmail: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z" />
    </svg>
  ),
  outlook: (
    <svg viewBox="16 24 224 208" aria-hidden="true">
      <path fill="currentColor" d="M88,144a16,16,0,1,1,16-16A16,16,0,0,1,88,144Zm144-32v96a16,16,0,0,1-16,16H88a16,16,0,0,1-16-16V192H40a16,16,0,0,1-16-16V80A16,16,0,0,1,40,64H96V40a8,8,0,0,1,8-8h96a8,8,0,0,1,8,8v64h16A8,8,0,0,1,232,112ZM112,64h24a16,16,0,0,1,16,16v74.13l40-28.89V48H112ZM88,160a32,32,0,1,0-32-32A32,32,0,0,0,88,160Zm111.26,48L152,173.87V176a16,16,0,0,1-16,16H88v16ZM216,127.65,165.66,164,216,200.35Z" />
    </svg>
  ),
  app: (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" d="M1.5 3.2h13v9.600h-13zM1.700 3.600 8 8.700l6.300-5.100" />
    </svg>
  ),
  copy: (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" d="M5.500 5.300h8.300v9.200H5.500zM10.500 5.300V1.600H2.200v9.200h3.300" />
    </svg>
  ),
  done: (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" d="m2.600 8.600 3.500 3.600 7.300-8.200" />
    </svg>
  ),
};

function Back({ over, say }: { over: () => void; say: (text: string) => void }) {
  /** whether the address was copied just now, or could not be */
  const [copied, setCopied] = useState<boolean | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (copied === null) return;
    const t = setTimeout(() => setCopied(null), SAYS);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    const ok = await copyText(EMAIL, button.current?.parentElement ?? null);
    setCopied(ok);
    if (ok) analytics.track('email_copied');
    say(ok ? 'Email address copied.' : `Copying is not allowed here. The address is ${EMAIL}.`);
  };

  return (
    <>
      <p className="mail-head">
        To <span>{EMAIL}</span>
      </p>
      <ul>
        {WAYS.map((w) => {
          const web = w.id !== 'app';
          return (
            <li key={w.id}>
              <a className="mail-way" href={w.href} {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                {SIGNS[w.id]}
                {w.label}
                {web && (
                  <>
                    <i aria-hidden="true">↗</i>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </>
                )}
              </a>
            </li>
          );
        })}
        <li>
          <button ref={button} type="button" className="mail-way" data-done={copied ? '' : undefined} onClick={copy}>
            {SIGNS[copied ? 'done' : 'copy']}
            {copied === null ? 'Copy email address' : copied ? 'Copied' : 'Please copy it from above'}
          </button>
        </li>
      </ul>
      <button type="button" className="mail-over" onClick={over} aria-label="Turn the postcard over">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path fill="none" stroke="currentColor" strokeWidth="1.300" strokeLinecap="round" strokeLinejoin="round" d="M2.300 8.800C2.300 6 4.900 4.200 8 4.200s5.700 1.800 5.700 4.100-2.300 3.700-5.300 3.800M10.600 9.700 8.200 12.100l2.500 2.200" />
        </svg>
      </button>
    </>
  );
}
