/**
 * Puts text on the visitor's clipboard and says whether that worked. Where
 * there is no clipboard (an old browser, a page without https) it goes the way
 * it was always done, from a field beside `near`.
 */
export async function copyText(text: string, near: HTMLElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const had = document.activeElement as HTMLElement | null;
    const t = document.createElement('textarea');
    t.value = text;
    t.style.cssText = 'position:fixed;opacity:0';
    (near ?? document.body).append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    had?.focus({ preventScroll: true });
    return ok;
  }
}
