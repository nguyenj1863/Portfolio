/**
 * Quality tiers. Point counts are prefixes of the baked targets (any prefix is
 * an evenly spread subset), so every tier keeps the same silhouettes.
 * Measured numbers live in docs/PERFORMANCE.md; the stage also lowers its
 * pixel ratio at runtime if frames stay slow.
 */
export type TierName = 'low' | 'medium' | 'high';

export interface Tier {
  name: TierName;
  points: number;
  pointSize: number;
  maxDpr: number;
  antialias: boolean;
}

export const TIERS: Record<TierName, Tier> = {
  low: { name: 'low', points: 8192, pointSize: 2.3, maxDpr: 1.5, antialias: false },
  medium: { name: 'medium', points: 12288, pointSize: 2.0, maxDpr: 1.75, antialias: true },
  high: { name: 'high', points: 16384, pointSize: 1.8, maxDpr: 2, antialias: true },
};

export function pickTier(): TierName {
  if (typeof window === 'undefined') return 'medium';
  const forced = new URLSearchParams(window.location.search).get('quality');
  if (forced === 'low' || forced === 'medium' || forced === 'high') return forced;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 8;
  if (coarse || cores <= 4 || memory <= 4) return 'low';
  if (cores >= 8 && window.innerWidth >= 1280) return 'high';
  return 'medium';
}
