'use client';

import { useId, useState, type FormEvent } from 'react';
import { useMusic } from '@/lib/useNowPlaying';

/**
 * What John has been listening to (Last.fm through the site's own API route;
 * nothing plays, nothing asks to sign in) and a way to send him something
 * to listen to.
 */
export function Music() {
  const music = useMusic();
  return (
    <div className="music">
      <p className="label">Listening</p>
      {music === undefined ? (
        <p className="music-quiet">Checking what&rsquo;s playing&hellip;</p>
      ) : music.track ? (
        <div className="now">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={music.track.image || '/default-song.png'} alt="" width={48} height={48} referrerPolicy="no-referrer" />
          <div className="now-text">
            <p className="now-state">{music.track.nowplaying ? 'Listening right now' : 'Last played'}</p>
            <p className="now-track" title={music.track.track}>
              {music.track.track}
            </p>
            <p className="now-artist" title={music.track.artist}>
              {music.track.artist}
            </p>
          </div>
        </div>
      ) : (
        <p className="music-quiet">Last.fm isn&rsquo;t answering right now.</p>
      )}
      {music && music.topArtists.length > 0 && (
        <p className="on-repeat">
          <span className="label-inline">On repeat this week:</span> {music.topArtists.slice(0, 4).map((a) => a.name).join(', ')}
        </p>
      )}
      <Recommend />
    </div>
  );
}

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };

function Recommend() {
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const id = useId();

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rec = value.trim();
    if (!rec || status.kind === 'sending') return;
    const trap = (e.currentTarget.elements.namedItem('website') as HTMLInputElement | null)?.value ?? '';
    setStatus({ kind: 'sending' });
    try {
      const res = await fetch('/api/send_recs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listenRec: rec, website: trap }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setValue('');
        setStatus({ kind: 'sent' });
      } else setStatus({ kind: 'error', message: json?.message || 'That didn’t send. Please try again in a bit.' });
    } catch {
      setStatus({ kind: 'error', message: 'That didn’t send. Please check your connection and try again.' });
    }
  };

  return (
    <form className="rec" onSubmit={submit} noValidate>
      <label htmlFor={id}>Recommend me something to listen to</label>
      <div className="rec-row">
        <input
          id={id}
          name="listenRec"
          type="text"
          placeholder="Artist, album or song"
          autoComplete="off"
          maxLength={200}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (status.kind === 'sent' || status.kind === 'error') setStatus({ kind: 'idle' });
          }}
          aria-describedby={`${id}-status`}
        />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="trap" />
        <button type="submit" disabled={status.kind === 'sending' || !value.trim()}>
          {status.kind === 'sending' ? 'Sending…' : 'Send'}
        </button>
      </div>
      <p id={`${id}-status`} role="status" className="rec-status">
        {status.kind === 'sent' && 'Thanks! I’ll give it a listen.'}
        {status.kind === 'error' && status.message}
      </p>
    </form>
  );
}
