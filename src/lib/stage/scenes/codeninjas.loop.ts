import { clamp01, smooth, win } from './motion.ts';

/**
 * The mechanical classroom's one loop. A shaft runs through three desks and
 * turns once; what stands on each of them follows its cam. So all of it is a
 * function of how far the shaft has turned, u (0..1).
 *
 * Pure and framework-free (tested in tests/classroom.test.mjs). The cams in
 * build_codeninjas.py have their shape from the same numbers.
 */

/** when each moves, in turns of the shaft: first the car, then the rocket, then the robot */
export const CAR = { forth: [0.02, 0.34], back: [0.56, 0.95] } as const;
export const ROCKET = { up: [0.28, 0.42], down: [0.56, 0.72] } as const;
export const ARM = { up: [0.46, 0.56], wave: [0.56, 0.86], down: [0.86, 0.97], times: 3, deep: 0.2 } as const;

/** how far the car has driven, 0..1 of its way */
export const car = (u: number) => smooth(win(u, ...CAR.forth)) * (1 - smooth(win(u, ...CAR.back)));

/** how high the rocket is, 0..1 */
export const rocket = (u: number) => smooth(win(u, ...ROCKET.up)) * (1 - smooth(win(u, ...ROCKET.down)));

/** how far the robot's arm is raised, 0..1: up, three waves, and down */
export const arm = (u: number) => smooth(win(u, ...ARM.up)) * (1 - smooth(win(u, ...ARM.down))) - ARM.deep * (0.5 - 0.5 * Math.cos(2 * Math.PI * ARM.times * win(u, ...ARM.wave)));

/** how long one turn takes (s), and how long it needs to get going and to come to rest */
export const TURN = 3.7;
const EASE = 0.55;

/** how far the shaft has turned, this long after the belt took hold of it: an even speed, with soft ends */
export function turned(t: number) {
  const x = clamp01(t / TURN) * TURN;
  const v = 1 / (TURN - EASE);
  if (x < EASE) return (v * x * x) / (2 * EASE);
  if (x > TURN - EASE) return 1 - (v * (TURN - x) ** 2) / (2 * EASE);
  return v * (x - EASE / 2);
}

/** its speed (turns/s) */
export const turning = (t: number) => (t <= 0 || t >= TURN ? 0 : (turned(t + 0.004) - turned(t - 0.004)) / 0.008);
