'use client';

import type { CSSProperties, KeyboardEvent, PointerEvent as Press } from 'react';
import { useEffect, useRef, useState } from 'react';
import { scatter, still, useSeen } from './hooks';

/**
 * One invoice, read two ways. Under the green line its words are what is left
 * of a table when only the text is recognised: all there, in the order they
 * were met, next to the wrong things. Above it every word has its row and its
 * column. Drag the line down the page and the answer to the question changes
 * the moment the row it depends on is read as a row.
 */
const HEAD = ['Item', 'Quantity', 'Each', 'Amount'];
const ROWS = [
  ['Shelf brackets, steel', '40', '$6.50', '$260.00'],
  ['Desk lamps', '12', '$38.00', '$456.00'],
  ['Cable trays, 2 m', '25', '$14.20', '$355.00'],
  ['Wall hooks', '60', '$1.90', '$114.00'],
];
const TOTAL = ['Total', '$1,185.00'];
/** the same words as loose text, one line for every row above */
const LOOSE = [
  ['Item', 'Quantity', 'Each', 'Amount'],
  ['Shelf brackets,', 'steel'],
  ['Desk lamps', '40', '$6.50', '12', '$260.00'],
  ['Cable trays,', '$38.00', '2 m', '$456.00', '25'],
  ['Wall hooks', '$14.20', '60', '$355.00'],
  ['$1.90', 'Total', '$114.00', '$1,185.00'],
];
const LINES = LOOSE.length;
/** the row the question is about, and how much of it the line has to pass */
const LAMPS = 2;
const PASSED = LAMPS + 0.62;
/** where the line comes to rest by itself: just short of that row */
const START = LAMPS - 0.12;

/** loose words sit a little crooked, always the same way */
const crooked = (l: number, w: number): CSSProperties => {
  const k = scatter(l * 16 + w) - 0.5;
  return { transform: `translate(${(k * 5).toFixed(1)}px, ${(k * 4).toFixed(1)}px) rotate(${(k * 2.2).toFixed(2)}deg)` };
};

export default function ScanTable() {
  const [ref, seen] = useSeen<HTMLElement>(0.4);
  /** how many lines have been read as rows */
  const [y, setY] = useState(0);
  const [easing, setEasing] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const touched = useRef(false);

  // the line comes down by itself once, and stops before the row that matters
  useEffect(() => {
    if (!seen || touched.current) return;
    if (still()) {
      setY(START);
      return;
    }
    const t = setTimeout(() => {
      if (touched.current) return;
      setEasing(true);
      setY(START);
    }, 450);
    return () => clearTimeout(t);
  }, [seen]);

  const to = (clientY: number) => {
    const b = page.current!.getBoundingClientRect();
    setY(Math.max(0, Math.min(LINES, ((clientY - b.top) / b.height) * LINES)));
  };
  const down = (e: Press<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // a finger scrolls the study unless it takes the handle; a mouse can take the line anywhere
    if (e.pointerType !== 'mouse' && !(e.target as Element).closest('.scan-grip')) return;
    touched.current = held.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setEasing(false);
    to(e.clientY);
  };
  const move = (e: Press<HTMLDivElement>) => {
    if (held.current) to(e.clientY);
  };
  const up = () => (held.current = false);
  const key = (e: KeyboardEvent) => {
    const step: Record<string, number> = { ArrowDown: y + 1, ArrowRight: y + 1, ArrowUp: y - 1, ArrowLeft: y - 1, PageDown: y + 2, PageUp: y - 2, Home: 0, End: LINES };
    if (!(e.key in step)) return;
    e.preventDefault();
    touched.current = true;
    setEasing(true);
    setY(Math.max(0, Math.min(LINES, Math.round(step[e.key]))));
  };

  const right = y >= PASSED;
  return (
    <figure ref={ref} className="fig scan" data-theme="dark" data-easing={easing ? '' : undefined} data-right={right ? '' : undefined} style={{ '--y': y } as CSSProperties}>
      <div className="scan-in">
        <div className="scan-sheet">
          <p className="scan-top">
            <strong>Invoice 0147</strong>
            <span>May 14, 2026</span>
          </p>
          <div
            ref={page}
            className="scan-page"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onClick={(e) => {
              if ((e.nativeEvent as globalThis.PointerEvent).pointerType === 'mouse' || (e.target as Element).closest('.scan-grip')) return;
              touched.current = true;
              setEasing(true);
              to(e.clientY);
            }}
          >
            <table className="scan-rows">
              <caption className="sr-only">The invoice, read as a table</caption>
              <thead>
                <tr>
                  {HEAD.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r[0]}>
                    {r.map((c, i) => (i ? <td key={i}>{c}</td> : <th key={i} scope="row">{c}</th>))}
                  </tr>
                ))}
                <tr>
                  <th scope="row" colSpan={3}>
                    {TOTAL[0]}
                  </th>
                  <td>{TOTAL[1]}</td>
                </tr>
              </tbody>
            </table>
            <div className="scan-loose" aria-hidden="true">
              {LOOSE.map((line, l) => (
                <p key={l}>
                  {line.map((w, i) => (
                    <span key={i} style={crooked(l, i)}>
                      {w}
                    </span>
                  ))}
                </p>
              ))}
            </div>
            <div className="scan-bar">
              <div
                className="scan-grip"
                role="slider"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="How much of the page is read as a table"
                aria-valuemin={0}
                aria-valuemax={LINES}
                aria-valuenow={Math.round(y)}
                aria-valuetext={`${Math.round(y)} of ${LINES} lines. The answer is ${right ? '12, which is right' : '40, which is wrong'}.`}
                onKeyDown={key}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M5.5 7.5L10 3l4.5 4.5M5.5 12.5L10 17l4.5-4.5" />
                </svg>
              </div>
            </div>
          </div>
        </div>
        <div className="scan-ask">
          <p>How many desk lamps were ordered?</p>
          <p className="scan-says" key={right ? 'r' : 'w'}>
            <b>{right ? '12' : '40'}</b>
            <span>{right ? 'Right' : 'Wrong'}</span>
          </p>
          <p>{right ? 'The number in the same row, under Quantity.' : 'The first number after “Desk lamps”. It belongs to the shelf brackets.'}</p>
        </div>
      </div>
      <figcaption>A sample invoice. Drag the green line down the page and watch the answer.</figcaption>
    </figure>
  );
}
