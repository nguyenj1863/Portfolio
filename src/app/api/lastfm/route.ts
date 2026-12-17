import { fetchJson } from '@/lib/server/fetchJson';

/**
 * Recent listening for the site, from Last.fm (plus artist pictures from
 * Deezer). The API key stays on the server. The response is always 200 with
 * an `ok` flag, so a Last.fm outage or a missing key degrades the music
 * widgets quietly instead of breaking the page.
 */
export const dynamic = 'force-dynamic';

const USER = 'nguyenj1863';
const ROOT = 'https://ws.audioscrobbler.com/2.0/';
const TOP_ARTISTS = 12;

type LfmImage = { size: string; '#text': string };
type LfmText = string | { '#text'?: string };
interface RecentTracks {
  recenttracks?: {
    track?: Array<{ name?: string; artist?: LfmText; album?: LfmText; image?: LfmImage[]; '@attr'?: { nowplaying?: string } }>;
  };
  error?: number;
}
interface TopArtists {
  topartists?: { artist?: Array<{ name: string; playcount?: string }> };
  error?: number;
}
interface DeezerSearch {
  data?: Array<{ picture_small?: string }>;
}

const text = (v: LfmText | undefined) => (typeof v === 'string' ? v : (v?.['#text'] ?? ''));

function lastfmUrl(method: string, key: string, params: Record<string, string>) {
  const q = new URLSearchParams({ method, user: USER, api_key: key, format: 'json', ...params });
  return `${ROOT}?${q}`;
}

async function artistPicture(name: string) {
  try {
    const json = await fetchJson<DeezerSearch>(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=1`, {
      revalidate: 60 * 60 * 24 * 7,
      timeoutMs: 2500,
      label: 'Deezer',
    });
    return json.data?.[0]?.picture_small ?? null;
  } catch {
    return null;
  }
}

const headers = { 'Cache-Control': 'no-store' };

export async function GET() {
  const key = process.env.LASTFM_API_KEY;
  if (!key) {
    console.warn('[lastfm] LASTFM_API_KEY is not set; music widgets are disabled.');
    return Response.json({ ok: false, nowplaying: false, track: null, topartists: { artist: [] } }, { headers });
  }

  const [recent, top] = await Promise.allSettled([
    fetchJson<RecentTracks>(lastfmUrl('user.getrecenttracks', key, { limit: '1' }), { revalidate: 15, label: 'Last.fm recent tracks' }),
    fetchJson<TopArtists>(lastfmUrl('user.gettopartists', key, { period: '7day', limit: String(TOP_ARTISTS) }), {
      revalidate: 60 * 30,
      label: 'Last.fm top artists',
    }),
  ]);

  let track = null;
  let nowplaying = false;
  if (recent.status === 'fulfilled' && !recent.value.error) {
    const t = recent.value.recenttracks?.track?.[0];
    if (t?.name) {
      nowplaying = t['@attr']?.nowplaying === 'true';
      const img = (size: string) => t.image?.find((i) => i.size === size)?.['#text'] || null;
      track = {
        name: t.name,
        artist: text(t.artist),
        album: text(t.album),
        image: img('large') || img('medium') || img('extralarge'),
      };
    }
  } else if (recent.status === 'rejected') {
    console.warn('[lastfm]', (recent.reason as Error)?.message);
  } else {
    console.warn('[lastfm] recent tracks error', recent.value.error);
  }

  let artists: { name: string; playcount?: string; image: string | null }[] = [];
  if (top.status === 'fulfilled' && !top.value.error) {
    const list = (top.value.topartists?.artist ?? []).slice(0, TOP_ARTISTS);
    const pictures = await Promise.all(list.map((a) => artistPicture(a.name)));
    artists = list.map((a, i) => ({ name: a.name, playcount: a.playcount, image: pictures[i] }));
  } else if (top.status === 'rejected') {
    console.warn('[lastfm]', (top.reason as Error)?.message);
  }

  return Response.json(
    { ok: !!track || artists.length > 0, nowplaying, track, topartists: { artist: artists } },
    { headers },
  );
}
