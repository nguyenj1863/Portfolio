import list from './albums.json';
import art from './albums.art.json';
import { slugOf } from './album-slug';

/**
 * The albums in the crate. The list is John's own (albums.json); what belongs
 * to the covers is made from it by `npm run albums`. In the crate they stand
 * by colour: blue at the front, then violet, red, yellow and green, and the
 * black and white ones at the back.
 */

export interface Album {
  slug: string;
  title: string;
  artist: string;
  year: number;
  /** its page on Spotify, or a search for it there */
  href: string;
  /** the cover as it is, 640 px */
  cover: string;
  /** colours out of the cover: the sleeve's edges, its back and what is printed on it, the room (null: a cover without colours), all together */
  edge: string;
  back: string;
  ink: string;
  tint: string | null;
  swatches: string[];
  /** its place on the sheet with all covers */
  cell: number;
}

interface Line {
  title: string;
  artist: string;
  year: number;
  spotify?: string;
}

/** where a colour is on the wheel, from blue-green on (0..1), and after all of those the greys, light before dark */
function hue(tint: string | null, back: string) {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  if (!tint) return 2 - rgb(back)[1];
  const [r, g, b] = rgb(tint);
  const hi = Math.max(r, g, b);
  const d = hi - Math.min(r, g, b);
  const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h / 6 - 0.47 + 1) % 1;
}

export const ALBUMS: Album[] = (list as Line[]).map((a, cell) => {
  const slug = slugOf(a);
  const { edge, back, ink, tint, swatches } = art[slug as keyof typeof art];
  return {
    slug,
    title: a.title,
    artist: a.artist,
    year: a.year,
    href: a.spotify ? `https://open.spotify.com/album/${a.spotify}` : `https://open.spotify.com/search/${encodeURIComponent(`${a.title} ${a.artist}`)}`,
    cover: `/images/albums/${slug}.webp`,
    edge,
    back,
    ink,
    tint,
    swatches,
    cell,
  };
});
ALBUMS.sort((a, b) => hue(a.tint, a.back) - hue(b.tint, b.back));

/** the one that is out of the crate to begin with */
export const FIRST = Math.max(0, ALBUMS.findIndex((a) => a.title === 'After Hours'));

/** all covers on one sheet (scripts/albums.mjs) */
export const SHEET = { url: '/images/albums/crate.webp', cols: 8, rows: Math.ceil(ALBUMS.length / 8), cell: 256 };
