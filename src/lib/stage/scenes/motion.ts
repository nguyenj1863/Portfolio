/**
 * Small tools for authored motion: easing and time windows. A scene writes its
 * choreography as functions of a time, so any moment of it can be shown
 * directly (an entrance that starts half way, the finished picture).
 */

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0..1 progress of t through the window [a, b] */
export const win = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const smooth = (x: number) => x * x * (3 - 2 * x);
export const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeIn = (x: number) => x * x * x;
/** overshoots the end a little, then settles (anticipated arrival) */
export const backOut = (x: number, s = 1.7) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
