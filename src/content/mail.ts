import { SOCIALS } from './site.ts';

/**
 * The address, and the ways to write to it: they stand on the back of the
 * postcard (components/site/Postcard.tsx). None of them sends anything. Each
 * opens an empty message to this address.
 */
export const EMAIL = SOCIALS.find((s) => s.key === 'email')!.href.replace('mailto:', '');

const to = encodeURIComponent(EMAIL);

export const WAYS = [
  { id: 'gmail', label: 'Gmail', href: `https://mail.google.com/mail/?view=cm&fs=1&to=${to}` },
  // (signs in work and personal accounts alike; outlook.live.com shows whoever is signed out an advertisement)
  { id: 'outlook', label: 'Outlook', href: `https://outlook.office.com/mail/deeplink/compose?to=${to}` },
  { id: 'app', label: 'Default mail app', href: `mailto:${EMAIL}` },
] as const;
