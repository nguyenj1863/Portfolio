'use client';

import { useContext, useRef, type ReactNode } from 'react';
import { LayoutRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';

/**
 * Keeps rendering the route tree as it was when this component mounted, so a
 * page can stay on screen while it glides out after the URL has already
 * changed. (The App Router renders layout children from context; holding on
 * to the old element alone would render the new route.)
 *
 * This reads a Next.js internal (pinned to the version in package.json). If a
 * future upgrade removes it, the only loss is the exit glide: the old page
 * would disappear immediately instead.
 */
export function FrozenRouter({ children }: { children: ReactNode }) {
  const context = useContext(LayoutRouterContext);
  const frozen = useRef(context).current;
  if (!frozen) return <>{children}</>;
  return <LayoutRouterContext.Provider value={frozen}>{children}</LayoutRouterContext.Provider>;
}
