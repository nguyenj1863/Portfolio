'use client';

import { useMusic } from '@/lib/useNowPlaying';

/**
 * What's on the turntable: the current (or last) scrobbled track and this
 * week's top artists, from Last.fm through the site's own API route. Nothing
 * plays; there is no sign-in. If Last.fm is unreachable the section says so
 * and the rest of the page is unaffected.
 */
export function NowSpinning() {
  const music = useMusic();

  if (music === undefined) {
    return <p className="font-light text-muted">Checking what&rsquo;s on the turntable&hellip;</p>;
  }

  const { track, topArtists } = music;
  if (!track && !topArtists.length) {
    return (
      <p className="font-light text-muted">
        I can&rsquo;t reach Last.fm right now, so my listening history is taking a break. The favourites below are always
        here.
      </p>
    );
  }

  return (
    <div className="grid gap-8">
      {track && (
        <div className="card now-card max-w-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={track.image || '/default-song.png'}
            alt=""
            width={64}
            height={64}
            className="now-cover"
            data-spin={track.nowplaying ? '1' : '0'}
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <p className="eyebrow">{track.nowplaying ? 'Listening right now' : 'Last played'}</p>
            <p className="mt-1 truncate font-heading text-lg font-bold tracking-tight" title={track.track}>
              {track.track}
            </p>
            <p className="truncate font-heading font-light" title={track.artist}>
              {track.artist}
              {track.album ? <span className="text-muted"> · {track.album}</span> : null}
            </p>
          </div>
        </div>
      )}
      {topArtists.length > 0 && (
        <div>
          <h3 className="mb-3 font-heading text-lg font-bold tracking-tight">On repeat this week</h3>
          <ul className="flex flex-wrap gap-2" aria-label="Top artists this week">
            {topArtists.map((a) => (
              <li key={a.name}>
                <span className="pill artist-chip">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.image || '/default-artist.png'} alt="" width={20} height={20} loading="lazy" referrerPolicy="no-referrer" />
                  {a.name}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
