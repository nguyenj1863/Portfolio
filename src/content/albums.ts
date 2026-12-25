import list from './albums.json';
import art from './albums.art.json';
import { slugOf } from './album-slug';

/**
 * The albums. The list is John's own (albums.json); what belongs to the covers
 * is made from it by `npm run albums`. Eight are marked as featured: those
 * stand in the crate. Both the crate and the gallery go by colour: blue, then
 * violet, red, yellow and green, and the black and white ones last.
 */

export interface Album {
  slug: string;
  title: string;
  artist: string;
  year: number;
  /** its page on Spotify, or a search for it there */
  href: string;
  /** colours out of the cover: the sleeve's edges, its back and what is printed on it, the room (null: a cover without colours), all together */
  edge: string;
  back: string;
  ink: string;
  tint: string | null;
  swatches: string[];
  /** its place on the sheet with all covers, and on the crate's */
  cell: number;
  slot: number;
}

interface Line {
  title: string;
  artist: string;
  year: number;
  spotify?: string;
  featured?: boolean;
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

const LIST = list as Line[];
const CRATE = LIST.filter((a) => a.featured);

export const ALBUMS: Album[] = LIST.map((a, cell) => {
  const slug = slugOf(a);
  const { edge, back, ink, tint, swatches } = art[slug as keyof typeof art];
  return {
    slug,
    title: a.title,
    artist: a.artist,
    year: a.year,
    href: a.spotify ? `https://open.spotify.com/album/${a.spotify}` : `https://open.spotify.com/search/${encodeURIComponent(`${a.title} ${a.artist}`)}`,
    edge,
    back,
    ink,
    tint,
    swatches,
    cell,
    slot: CRATE.indexOf(a),
  };
});
ALBUMS.sort((a, b) => hue(a.tint, a.back) - hue(b.tint, b.back));

/** the ones in the crate, front to back */
export const FEATURED = ALBUMS.filter((a) => a.slot >= 0);

/** the one that is out of it to begin with */
export const FIRST = Math.max(0, FEATURED.findIndex((a) => a.title === 'After Hours'));

/** the covers of the crate, and all of them, on one sheet each (scripts/albums.mjs) */
export const SHEET = { url: '/images/albums/crate.webp', cols: 4, rows: Math.ceil(CRATE.length / 4) };
export const WALL = { url: '/images/albums/all.webp', cols: 8, rows: Math.ceil(LIST.length / 8) };
