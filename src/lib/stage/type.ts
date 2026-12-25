/**
 * Setting words in the space there is for them. Type grows evenly, so what is
 * measured at one size holds for every other. Trying one size after the next
 * would have the browser make a font for each, which for a headline in a
 * variable font takes longer than a frame.
 */

type Pen = { font: string; measureText(words: string): { width: number } };

/** the size everything is measured at (px) */
const UNIT = 64;

/** how wide words are for each pixel of type size; the pen is left with another font */
export function ems(g: Pen, font: (px: number) => string) {
  const known = new Map<string, number>();
  return (words: string) => {
    let w = known.get(words);
    if (w === undefined) {
      g.font = font(UNIT);
      known.set(words, (w = g.measureText(words).width / UNIT));
    }
    return w;
  };
}

/** words over lines no wider than `wide`; one that is wider still has a line to itself. `after`: where a line may end */
export function wrapWords(text: string, wide: number, width: (words: string) => number, after = ' ') {
  const parts = [''];
  for (const c of text) {
    parts[parts.length - 1] += c;
    if (after.includes(c)) parts.push('');
  }
  const lines: string[] = [];
  let line = '';
  for (const part of parts) {
    if (line && width((line + part).trimEnd()) > wide) {
      lines.push(line.trimEnd());
      line = part;
    } else line += part;
  }
  return [...lines, line.trimEnd()];
}

/** the same in the font the pen has */
export const wrapIn = (g: Pen, text: string, wide: number) => wrapWords(text, wide, (s) => g.measureText(s).width);

/** the largest size from `from` down to `to` at which the lines are narrow enough and `fits` agrees; the smallest if none is */
export function setWords(text: string, em: (words: string) => number, wide: number, [from, to]: readonly [number, number], fits: (lines: number, px: number) => boolean, after?: string) {
  for (let px = from; ; px -= 2) {
    const at = Math.max(to, px);
    const lines = wrapWords(text, wide, (s) => em(s) * at, after);
    if (at === to || (fits(lines.length, at) && lines.every((l) => em(l) * at <= wide))) return { px: at, lines };
  }
}

/** the largest size at which words fit on one line, whole pixels between `from` and `to` */
export const setLine = (words: string, em: (words: string) => number, wide: number, from: number, to: number) => Math.max(to, Math.min(from, Math.floor(wide / em(words))));
