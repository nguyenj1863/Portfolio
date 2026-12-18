'use client';
import { useSyncExternalStore } from 'react';

export interface Track {
  artist: string;
  track: string;
  album?: string;
  image?: string | null;
  nowplaying: boolean;
}

export interface TopArtist {
  name: string;
  playcount?: string;
  image?: string | null;
}

export interface MusicData {
  track: Track | null;
  topArtists: TopArtist[];
  ok: boolean;
}

/**
 * One shared poll of /api/lastfm for every component that shows music.
 * Polls only while the tab is visible. `undefined` means "not loaded yet".
 */
let data: MusicData | undefined;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
const POLL_MS = 20000;

async function poll() {
  timer = null;
  if (typeof document !== 'undefined' && document.hidden) {
    schedule();
    return;
  }
  try {
    const res = await fetch('/api/lastfm', { cache: 'no-store' });
    const json = await res.json();
    const t = json?.track;
    data = {
      ok: !!json?.ok,
      track: t?.name
        ? {
            artist: t.artist?.['#text'] ?? t.artist ?? '',
            track: t.name,
            album: t.album?.['#text'] ?? t.album,
            image: t.image ?? null,
            nowplaying: !!json.nowplaying,
          }
        : null,
      topArtists: json?.topartists?.artist ?? [],
    };
  } catch {
    data = { ok: false, track: null, topArtists: data?.topArtists ?? [] };
  }
  listeners.forEach((l) => l());
  schedule();
}

function schedule() {
  if (!timer && listeners.size) timer = setTimeout(poll, POLL_MS);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (data === undefined && !timer) timer = setTimeout(poll, 0);
  else schedule();
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}

/** the last poll's result for code outside React (the studio); undefined until a poll has answered */
export function peekMusic() {
  return data;
}

export function useMusic() {
  return useSyncExternalStore(subscribe, () => data, () => undefined);
}
