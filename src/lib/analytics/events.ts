/**
 * Everything the site tells Microsoft Clarity, by name. Nothing else is sent:
 * no text, no coordinates, nothing about who somebody is.
 *
 * Clarity can't look into a canvas, so what happens on the stage only shows up
 * there as one of these. Pure (tested in tests/analytics.test.mjs).
 */

/** an entry's id (content/stops.ts) and what it is called in an event */
export const PLACES = {
  home: 'home',
  karbon: 'karbon_digital',
  kal: 'kal_polymers',
  guelph: 'university_of_guelph',
  'code-ninjas': 'code_ninjas',
  roblox: 'roblox',
  'study-pet': 'study_pet',
  aasha: 'aasha',
  chromaticity: 'chromaticity',
  greenshift: 'greenshift',
  process: 'behind_site',
  'off-the-clock': 'off_the_clock',
  contact: 'contact',
} as const;
export type PlaceId = keyof typeof PLACES;
type Slug = (typeof PLACES)[PlaceId];

/** where staying says little: on the way in, and in Contact, which has its own actions */
const PASSING: readonly PlaceId[] = ['home', 'contact'];

/** what a visitor does on purpose, and may do again: each time counts */
export const ACTIONS = [
  'email_copied',
  'email_gmail_selected',
  'email_outlook_selected',
  'email_default_selected',
  'linkedin_clicked',
  'github_clicked',
  'project_repository_clicked',
  'project_demo_clicked',
  'project_writeup_clicked',
] as const;

/** worth knowing once per visit */
export const ONCE = [
  'receipt_opened',
  'email_postcard_opened',
  'albums_opened',
  'album_link_clicked',
  'section_revisited',
  'intro_completed',
  'letter_dragged',
  'technology_dragged',
  'technology_clicked',
  'model_interacted',
  'seal_interacted',
  'strawberry_interacted',
  'off_clock_music',
  'off_clock_baking',
  'off_clock_games',
  'mobile_navigation_friction',
  'mobile_drag_conflict',
  'webgl_context_lost',
  'rendering_fallback_used',
] as const;

export type EventName =
  | (typeof ACTIONS)[number]
  | (typeof ONCE)[number]
  | `view_${Slug}`
  | `engaged_${Slug}_15s`
  | `case_study_${Slug}`
  | `case_study_read_${Slug}`;

/** what can be filtered by besides events; the values are from the lists here and nowhere else */
export type TagName = 'campaign_source' | 'campaign_medium' | 'campaign_name' | 'project_link' | 'revisited_section';

export const isPlace = (id: string): id is PlaceId => Object.hasOwn(PLACES, id);
export const stays = (id: PlaceId) => !PASSING.includes(id);
export const often = (e: EventName) => (ACTIONS as readonly string[]).includes(e);

/** the ways to look at Off the Clock (lib/shelf.ts) */
export const INTEREST = { music: 'off_clock_music', food: 'off_clock_baking', making: 'off_clock_games' } as const;

/**
 * Where a shared link was put: ?utm_source=linkedin. Whatever isn't listed is
 * "other", so nothing that somebody writes into an address ends up in a tag.
 * A new place to send the site to is added here.
 */
export const CAMPAIGN = {
  utm_source: ['linkedin', 'github', 'resume', 'cover_letter', 'email', 'devpost', 'indeed', 'handshake', 'glassdoor', 'career_fair', 'rbc', 'td', 'bmo', 'cibc', 'scotiabank', 'manulife', 'sunlife', 'karbon', 'kal'],
  utm_medium: ['social', 'email', 'pdf', 'referral', 'profile', 'post', 'message', 'application', 'qr'],
  utm_campaign: ['internship', 'coop', 'new_grad', 'full_time', 'networking', 'launch'],
} as const;
const CAMPAIGN_TAG = { utm_source: 'campaign_source', utm_medium: 'campaign_medium', utm_campaign: 'campaign_name' } as const;

export function campaignOf(search: string): [TagName, string][] {
  const q = new URLSearchParams(search);
  return (Object.keys(CAMPAIGN) as (keyof typeof CAMPAIGN)[]).flatMap((k): [TagName, string][] => {
    const said = q.get(k);
    if (!said) return [];
    const value = said.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return [[CAMPAIGN_TAG[k], (CAMPAIGN[k] as readonly string[]).includes(value) ? value : 'other']];
  });
}

/** what following a link means, if anything. `written`: it stands on the back of the postcard */
export function linkEvent(href: string, written: boolean): EventName | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol === 'mailto:') return written ? 'email_default_selected' : null;
  const host = url.hostname.replace(/^www\./, '');
  switch (host) {
    case 'mail.google.com':
      return 'email_gmail_selected';
    case 'outlook.office.com':
      return 'email_outlook_selected';
    case 'linkedin.com':
      return 'linkedin_clicked';
    case 'github.com':
      return url.pathname.split('/').filter(Boolean).length > 1 ? 'project_repository_clicked' : 'github_clicked';
    case 'devpost.com':
      return 'project_writeup_clicked';
    case 'youtube.com':
    case 'roblox.com':
      return 'project_demo_clicked';
    case 'open.spotify.com':
      return 'album_link_clicked';
    default:
      return null;
  }
}
