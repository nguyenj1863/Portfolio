'use client';

import dynamic from 'next/dynamic';

// Development-only stage tools (free camera, model placement, perf HUD).
// The import is dead code in production builds, so none of it ships.
const StageTools =
  process.env.NODE_ENV !== 'production'
    ? dynamic(() => import('./StageTools').then((m) => m.StageTools), { ssr: false })
    : () => null;

export function DevTools() {
  return <StageTools />;
}
