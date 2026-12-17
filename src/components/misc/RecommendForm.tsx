'use client';

import { useId, useState, type FormEvent } from 'react';

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };

/** Sends a listening recommendation to John by email (server-side; no account needed). */
export function RecommendForm() {
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const id = useId();

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rec = value.trim();
    if (!rec || status.kind === 'sending') return;
    const form = e.currentTarget;
    const trap = (form.elements.namedItem('website') as HTMLInputElement | null)?.value ?? '';
    setStatus({ kind: 'sending' });
    try {
      const res = await fetch('/api/send_recs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listenRec: rec, website: trap }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setValue('');
        setStatus({ kind: 'sent' });
      } else {
        setStatus({ kind: 'error', message: json?.message || 'That didn’t send. Please try again in a bit.' });
      }
    } catch {
      setStatus({ kind: 'error', message: 'That didn’t send. Please check your connection and try again.' });
    }
  };

  return (
    <form onSubmit={submit} className="grid max-w-xl gap-3" noValidate>
      <label htmlFor={id} className="font-heading font-light">
        Tell me what to listen to:
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <input
          id={id}
          name="listenRec"
          type="text"
          className="field flex-1"
          placeholder="Artist, album, song…"
          autoComplete="off"
          maxLength={200}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (status.kind !== 'idle' && status.kind !== 'sending') setStatus({ kind: 'idle' });
          }}
          aria-describedby={`${id}-status`}
        />
        {/* hidden from people; bots tend to fill it */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <button type="submit" className="pill" disabled={status.kind === 'sending' || !value.trim()}>
          {status.kind === 'sending' ? 'Sending…' : 'Send!'}
        </button>
      </div>
      <p id={`${id}-status`} role="status" className="min-h-[1.5em] font-heading text-sm font-light">
        {status.kind === 'sent' && 'Thanks! I’ll give it a listen.'}
        {status.kind === 'error' && status.message}
      </p>
    </form>
  );
}
