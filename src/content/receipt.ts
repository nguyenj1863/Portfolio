import { SOCIALS } from './site.ts';

/**
 * What the receipt on the last stop says, and where. The printer on the stage
 * and the page's own HTML both read this, so a link lies exactly on the words
 * it belongs to. Everything is in the receipt's own measure: 400 across, from
 * its upper left corner, and lines are placed by their baseline.
 */
export const RECEIPT = { w: 400, h: 580 } as const;

const link = (key: (typeof SOCIALS)[number]['key']) => SOCIALS.find((s) => s.key === key)!.href;
export const EMAIL = link('email').replace('mailto:', '');

export interface Line {
  y: number;
  px: number;
  text: string;
  bold?: boolean;
  /** left and right keep to the margins */
  at?: 'left' | 'right' | 'centre';
  /** how black it is printed, 1 unless given */
  ink?: number;
}

export const MARGIN = 28;

export const LINES: readonly Line[] = [
  { y: 68, px: 46, bold: true, at: 'centre', text: 'JOHN NGUYEN' },
  { y: 99, px: 17, at: 'centre', text: 'Software Engineer' },
  { y: 122, px: 17, at: 'centre', text: 'Ontario, Canada' },
  { y: 209, px: 14, bold: true, text: 'EMAIL' },
  { y: 249, px: 24, bold: true, text: EMAIL },
  { y: 249, px: 17, bold: true, at: 'right', text: '↗' },
  { y: 307, px: 14, bold: true, text: 'GITHUB' },
  { y: 307, px: 17, bold: true, at: 'right', text: '@nguyenj1863 ↗' },
  { y: 345, px: 14, bold: true, text: 'LINKEDIN' },
  { y: 345, px: 17, bold: true, at: 'right', text: 'John Nguyen ↗' },
  { y: 401, px: 15, text: '1 × Iced Matcha Latte' },
  { y: 401, px: 15, at: 'right', text: '$0.00' },
  { y: 432, px: 21, bold: true, text: 'TOTAL' },
  { y: 432, px: 21, bold: true, at: 'right', text: '$0.00' },
  { y: 543, px: 16, at: 'centre', text: 'Thanks for stopping by :)' },
];

/** dashed lines right across */
export const RULES = [142, 178, 276, 372, 450] as const;
/** the baseline of the day and the time it was printed */
export const WHEN = { y: 165, px: 14 } as const;

/**
 * The barcode, as the widths of its bars and gaps in turn. It is a real one
 * (Code 128): a phone that reads it says "you scanned it!".
 */
export const BARS = {
  y: 466,
  h: 46,
  says: 'you scanned it!',
  widths: '2112142121411341111242112122221142121411221211242411122411121122141412212122221421121241122221224211122331112',
} as const;

export type SpotId = 'copy' | 'email' | 'github' | 'linkedin';

/** what can be pressed: x, y, width, height */
export interface Spot {
  id: SpotId;
  box: readonly [number, number, number, number];
  /** what it is called for somebody who can't see where it stands */
  label: string;
  href?: string;
}

export const SPOTS: readonly Spot[] = [
  { id: 'copy', box: [286, 189, 86, 30], label: 'Copy email address' },
  { id: 'email', box: [18, 222, 364, 42], label: `Email ${EMAIL}`, href: link('email') },
  { id: 'github', box: [18, 283, 364, 38], label: 'GitHub: @nguyenj1863', href: link('github') },
  { id: 'linkedin', box: [18, 321, 364, 38], label: 'LinkedIn: John Nguyen', href: link('linkedin') },
];

/** the back of it, for people who can't see the handwriting (public/images/contact/note.svg) */
export const NOTE = { text: 'Thank you for making it all the way to the end! John :)', src: '/images/contact/note.svg' } as const;

/** the day and the time, the way a till prints them */
export function printed(d: Date) {
  const two = (n: number) => String(n).padStart(2, '0');
  const month = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()];
  return { day: `${two(d.getDate())} ${month} ${d.getFullYear()}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` };
}

/** the buttons under the open receipt: how much room they take (CSS px) */
const BELOW = 64;

/** how large the open receipt is in a window, and where its top is (CSS px); in a low window it is taller than the window and scrolls */
export function openAt(vw: number, vh: number) {
  const aspect = RECEIPT.h / RECEIPT.w;
  const least = Math.min(vw - 32, 320);
  const w = Math.round(Math.max(least, Math.min(vw - 32, 430, (vh - BELOW - 44) / aspect)));
  const h = Math.round(w * aspect);
  const top = Math.max(16, Math.round((vh - h - BELOW) / 2));
  return { w, h, left: Math.round((vw - w) / 2), top, full: Math.max(vh, top + h + BELOW + 12) };
}
