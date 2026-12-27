/** the visitor has zoomed the page in: then a finger moves the view, and nothing else */
export const zoomed = () => (globalThis.visualViewport?.scale ?? 1) > 1.02;

/**
 * The size of the window the page is laid out in (px). In Safari on a phone
 * innerWidth and innerHeight become smaller as somebody zooms in, but the page
 * stays as it was.
 */
export function viewSize() {
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  return zoomed() && w && h ? { w, h } : { w: innerWidth, h: innerHeight };
}
