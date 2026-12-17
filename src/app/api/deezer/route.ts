import { fetchJson } from '@/lib/server/fetchJson';

/** Artist picture lookup (kept for compatibility; /api/lastfm now includes pictures). */
export async function GET(request: Request) {
  const artist = new URL(request.url).searchParams.get('artist')?.trim() ?? '';
  if (!artist || artist.length > 120) {
    return Response.json({ error: 'Artist name required (max 120 characters).' }, { status: 400 });
  }
  try {
    const json = await fetchJson<{ data?: Array<{ picture_small?: string }> }>(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(artist)}&limit=1`,
      { revalidate: 60 * 60 * 24 * 7, timeoutMs: 2500, label: 'Deezer' },
    );
    return Response.json(
      { picture_small: json.data?.[0]?.picture_small ?? null },
      { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } },
    );
  } catch (e) {
    console.warn('[deezer]', (e as Error).message);
    return Response.json({ picture_small: null });
  }
}
