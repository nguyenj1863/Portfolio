import type { Fonts } from '../stipple/picture';

/** What the paper was printed with before it was folded: the first program somebody writes, in the four languages. */

type G = CanvasRenderingContext2D;

export const SHEETS = {
  python: ['# first program', 'name = input("Name? ")', 'for i in range(3):', '    print("Hello,", name)'],
  javascript: ['// first program', 'const name = "world";', 'for (let i = 0; i < 3; i++) {', '  console.log(`Hello, ${name}`);', '}'],
  java: ['// first program', 'public class Hello {', '  public static void main(String[] args) {', '    for (int i = 0; i < 3; i++)', '      System.out.println("Hello, world!");', '  }', '}'],
  c: ['/* first program */', '#include <stdio.h>', 'int main(void) {', '  for (int i = 0; i < 3; i++)', '    puts("Hello, world!");', '  return 0;', '}'],
} as const;
export type Language = keyof typeof SHEETS;
export const LANGUAGES = Object.keys(SHEETS) as Language[];

/** each has a quarter of the sheet: how large that is on the paper (m), how high a letter and how far apart the lines are (m) */
export const QUARTER = { w: 0.64, h: 0.32 };
export const TYPE = { size: 0.031, line: 0.043 };
export const PX = 1600;

/** white on black: where there is ink */
export function drawSheet(g: G, fonts: Fonts) {
  const { w, h } = QUARTER;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w * 2 * PX, h * 2 * PX);
  g.fillStyle = '#fff';
  g.font = fonts.mono(500, TYPE.size * PX);
  g.textBaseline = 'alphabetic';
  LANGUAGES.forEach((l, k) => {
    const [x, y] = [(k % 2) * w * PX, Math.floor(k / 2) * h * PX];
    // (a line that is longer than its quarter is cut off there)
    g.save();
    g.beginPath();
    g.rect(x, y, w * PX - 2, h * PX - 2);
    g.clip();
    SHEETS[l].forEach((s, i) => g.fillText(s, x + 2, y + (i + 0.8) * TYPE.line * PX));
    g.restore();
  });
}
