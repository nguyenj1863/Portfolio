/**
 * When a question comes back. The rules are SM-2's, with the numbers Anki made
 * popular and the study pet uses: a missed question returns in ten minutes, a
 * known one after a longer and longer gap, and how hard it felt changes how
 * fast the gaps grow. Pure functions, no clock.
 */
export type Rating = 'again' | 'hard' | 'good' | 'easy';
export const RATINGS: Rating[] = ['again', 'hard', 'good', 'easy'];

export interface Card {
  /** new, being learned (or learned again), or known well enough to wait for days */
  state: 'new' | 'learning' | 'known';
  /** the last gap */
  days: number;
  /** how much longer the next gap gets */
  ease: number;
}

export const FRESH: Card = { state: 'new', days: 0, ease: 2.5 };
/** minutes until a missed question returns */
export const STEP = 10;
const EASIEST = 1.3;
const LONGEST = 365;

/** what a rating does to a question; `days` of 0 means it returns after STEP minutes */
export function rate(card: Card, rating: Rating): { card: Card; days: number } {
  const wait = (days: number, ease = card.ease) => {
    const d = Math.min(LONGEST, Math.max(1, Math.round(days)));
    return { card: { state: 'known' as const, days: d, ease }, days: d };
  };
  if (card.state !== 'known') {
    if (rating === 'again' || rating === 'hard') return { card: { ...card, state: 'learning' }, days: 0 };
    const base = Math.max(1, card.days);
    return wait(rating === 'good' ? base : Math.max(4, base * 2));
  }
  if (rating === 'again') return { card: { state: 'learning', days: 1, ease: Math.max(EASIEST, card.ease - 0.2) }, days: 0 };
  // every answer is worth at least a day more than the one below it
  const hard = Math.max(card.days * 1.2, card.days + 1);
  const good = Math.max(card.days * card.ease, hard + 1);
  if (rating === 'hard') return wait(hard, Math.max(EASIEST, card.ease - 0.15));
  if (rating === 'good') return wait(good);
  return wait(Math.max(card.days * card.ease * 1.3, good + 1), card.ease + 0.15);
}

/** a gap in words */
export function gap(days: number): string {
  if (!days) return `${STEP} min`;
  if (days === 1) return '1 day';
  if (days < 60) return `${days} days`;
  if (days < 365) return `${Math.round(days / 30.4)} months`;
  return '1 year';
}
