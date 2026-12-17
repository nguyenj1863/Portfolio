/**
 * Server-side JSON fetch with a hard timeout and Next's data cache. Errors
 * never include the request URL, which may carry an API key.
 */
export async function fetchJson<T = unknown>(url: string, opts: { revalidate: number; timeoutMs?: number; label: string }): Promise<T> {
  const res = await fetch(url, {
    next: { revalidate: opts.revalidate },
    signal: AbortSignal.timeout(opts.timeoutMs ?? 4000),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`${opts.label} responded ${res.status}`);
  return (await res.json()) as T;
}
