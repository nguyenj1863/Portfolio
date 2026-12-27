import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENTRIES } from '../src/content/stops.ts';
import { ACTIONS, INTEREST, ONCE, PLACES, campaignOf, linkEvent } from '../src/lib/analytics/events.ts';
import { HOST, allowed, readSwitch } from '../src/lib/analytics/rules.ts';
import { Friction } from '../src/lib/analytics/attention.ts';
import { Analytics } from '../src/lib/analytics/clarity.ts';
import { SITE, SOCIALS } from '../src/content/site.ts';
import { WAYS } from '../src/content/mail.ts';

const browser = (o = {}) => ({ host: HOST, automated: false, muted: false, refuses: false, ...o });

/** a session's storage */
const box = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

/** an instance with a Clarity that only writes down what it is told */
function set({ session = box(), t = 1e6, call } = {}) {
  const env = { t, loads: 0, calls: [], session, now: () => env.t, load: () => (env.loads++, call ?? ((...a) => env.calls.push(a))) };
  const a = new Analytics(env);
  const events = () => env.calls.filter((c) => c[0] === 'event').map((c) => c[1]);
  /** `s` seconds pass, looked at once in each */
  const stay = (s, look = {}) => {
    let more = true;
    for (let i = 0; i < s; i++) {
      env.t += 1000;
      more = a.attention.look({ now: env.t, hidden: false, moving: false, covered: false, study: null, ...look });
    }
    return more;
  };
  const on = () => (a.allow(), a.idle());
  return { env, a, events, stay, on, go: (id, study = false) => a.attention.at(id, study, env.t), touch: () => a.attention.touched(env.t) };
}

test('it measures on the site itself and nowhere else', () => {
  assert.equal(HOST, new URL(SITE.url).hostname);
  assert.equal(allowed(browser()), true);
  for (const host of ['localhost', '127.0.0.1', '10.0.0.73', 'john-website-abc123-nguyenj1863s-projects.vercel.app', 'john-website.vercel.app', `x.${HOST}`]) assert.equal(allowed(browser({ host })), false, host);
  assert.equal(allowed(browser({ automated: true })), false);
});

test('John’s switch and the browser’s own signal count', () => {
  assert.equal(allowed(browser({ muted: true })), false);
  assert.equal(allowed(browser({ refuses: true })), false);
});

test('the page asks nobody, and never tells Clarity that somebody has agreed', () => {
  assert.doesNotMatch(fs.readFileSync('src/lib/analytics/clarity.ts', 'utf8'), /'consent/);
});

test('the switch in the address goes, and the rest of the address stays as it was', () => {
  const at = `https://${HOST}/aasha`;
  assert.deepEqual(readSwitch(`${at}?utm_source=a%20b&analytics=off&nogl#x`), { set: 'off', clean: `${at}?utm_source=a%20b&nogl#x` });
  assert.deepEqual(readSwitch(`${at}?analytics=on`), { set: 'on', clean: at });
  assert.deepEqual(readSwitch(`${at}?analytics=maybe`), { set: null, clean: at });
  assert.deepEqual(readSwitch(`${at}?x=1`), { set: null, clean: `${at}?x=1` });
});

test('Clarity is loaded once, when the page has a moment, and only where it may be', () => {
  const { env, a, events } = set();
  a.track('letter_dragged');
  a.idle();
  assert.equal(env.loads, 0);
  a.allow();
  a.allow();
  a.idle();
  assert.equal(env.loads, 1);
  assert.deepEqual(events(), []);
  a.track('letter_dragged');
  assert.deepEqual(events(), ['letter_dragged']);
});

test('what happens before it has loaded is said afterwards', () => {
  const { a, events } = set();
  a.allow();
  a.track('intro_completed');
  assert.deepEqual(events(), []);
  a.idle();
  assert.deepEqual(events(), ['intro_completed']);
});

test('a Clarity that throws, or won’t load, or a storage that refuses, stops nothing', () => {
  const broken = () => {
    throw new Error('blocked');
  };
  const one = set({ call: broken });
  one.on();
  one.a.track('email_copied');
  const two = set({ session: { getItem: broken, setItem: broken, removeItem: broken } });
  two.env.load = broken;
  two.on();
  two.go('aasha');
  two.touch();
  two.stay(20);
  const none = set({ session: null });
  none.on();
  none.a.track('letter_dragged');
  none.a.track('letter_dragged');
  assert.deepEqual(none.events(), ['letter_dragged']);
});

test('an entry has been seen after two seconds at rest in front of somebody', () => {
  const { events, stay, on, go } = set();
  on();
  go('aasha');
  stay(5, { moving: true });
  stay(1);
  assert.deepEqual(events(), []);
  stay(1);
  assert.deepEqual(events(), ['view_aasha']);
  stay(5);
  assert.deepEqual(events(), ['view_aasha']);
});

test('what a long journey passes, and what is left at once, has not been seen', () => {
  const { events, stay, on, go } = set();
  on();
  go('home');
  stay(3);
  // the row only ever says where it is going
  go('contact');
  stay(2, { moving: true });
  stay(3);
  for (const id of ['off-the-clock', 'process', 'greenshift']) {
    go(id);
    stay(1);
  }
  assert.deepEqual(events(), ['view_home', 'view_contact']);
});

test('being told the same place again, as by a turned phone, changes nothing', () => {
  const { events, stay, on, go } = set();
  on();
  go('aasha');
  stay(1);
  go('aasha');
  stay(1);
  go('aasha');
  stay(4);
  assert.deepEqual(events(), ['view_aasha']);
});

test('coming back is one event of its own, and a reload is not coming back', () => {
  const session = box();
  const { env, events, stay, on, go } = set({ session });
  on();
  for (const id of ['aasha', 'roblox', 'aasha', 'roblox']) {
    go(id);
    stay(3);
  }
  assert.deepEqual(events(), ['view_aasha', 'view_roblox', 'section_revisited']);
  assert.deepEqual(env.calls.find((c) => c[0] === 'set'), ['set', 'revisited_section', 'aasha']);
  const again = set({ session, t: env.t + 5000 });
  again.on();
  again.go('roblox');
  again.stay(5);
  assert.deepEqual(again.events(), []);
  // after half an hour it is another visit, for Clarity too
  const later = set({ session, t: env.t + 31 * 60_000 });
  later.on();
  later.go('roblox');
  later.stay(3);
  assert.deepEqual(later.events(), ['view_roblox']);
});

test('fifteen seconds count only while somebody can be there', () => {
  const { events, stay, on, go, touch } = set();
  on();
  go('aasha');
  touch();
  stay(8);
  stay(60, { hidden: true });
  stay(20, { covered: true });
  assert.deepEqual(events(), ['view_aasha']);
  touch();
  // elsewhere for a while: what was spent here is not lost
  go('roblox');
  stay(3);
  go('aasha');
  stay(6);
  assert.ok(!events().includes('engaged_aasha_15s'));
  stay(2);
  assert.equal(events().filter((e) => e === 'engaged_aasha_15s').length, 1);
  stay(30);
  assert.equal(events().filter((e) => e === 'engaged_aasha_15s').length, 1);
});

test('a page that was opened and left alone has held nobody, and one that is read without a move has', () => {
  const { events, stay, on, go, touch } = set();
  on();
  go('kal');
  stay(600);
  assert.deepEqual(events(), ['view_kal_polymers']);
  const reader = set();
  reader.on();
  reader.go('kal');
  reader.stay(40);
  reader.touch();
  reader.stay(1);
  assert.deepEqual(reader.events(), ['view_kal_polymers', 'engaged_kal_polymers_15s']);
  assert.ok(touch);
});

test('a page that stood still for long counts for one look, and the looking ends when there is nothing left to learn', () => {
  const { env, a, events, stay, on, go, touch } = set();
  on();
  go('aasha');
  touch();
  env.t += 50_000;
  a.attention.look({ now: env.t, hidden: false, moving: false, covered: false, study: null });
  assert.deepEqual(events(), []);
  touch();
  assert.equal(stay(20), false);
  go('contact');
  assert.equal(stay(3), false);
});

test('a case study is opened once, and read when it was long, scrolled to its end, and took some time', () => {
  const { events, stay, on, go, touch } = set();
  on();
  go('aasha', true);
  touch();
  stay(5, { study: { share: 1, long: 1.1 } });
  stay(5, { study: { share: 0.95, long: 6 } });
  go('aasha', true);
  assert.deepEqual(events(), ['case_study_aasha']);
  stay(12, { study: { share: 0.5, long: 6 } });
  assert.ok(!events().includes('case_study_read_aasha'));
  stay(1, { study: { share: 0.92, long: 6 } });
  assert.deepEqual(events(), ['case_study_aasha', 'engaged_aasha_15s', 'case_study_read_aasha']);
  go('aasha');
  go('aasha', true);
  stay(30, { study: { share: 0.92, long: 6 } });
  assert.equal(events().length, 3);
  go('off-the-clock', true);
  assert.equal(events().at(-1), 'albums_opened');
});

test('a short case study is not read by being open', () => {
  const { events, stay, on, go, touch } = set();
  on();
  go('chromaticity', true);
  touch();
  stay(40, { study: { share: 1, long: 1.2 } });
  assert.ok(!events().some((e) => e.startsWith('case_study_read')));
});

test('an action counts each time, but not twice for one press', () => {
  const { env, a, events, on } = set();
  on();
  a.track('email_copied');
  env.t += 300;
  a.track('email_copied');
  env.t += 5000;
  a.track('email_copied');
  a.track('model_interacted');
  env.t += 5000;
  a.track('model_interacted');
  assert.deepEqual(events(), ['email_copied', 'email_copied', 'model_interacted']);
});

test('one swipe that springs back is no trouble, three in a row are', () => {
  const said = [];
  const f = new Friction((e) => said.push(e));
  f.swipe(false, -40, 0);
  f.swipe(false, -40, 1000);
  f.swipe(true, -200, 2000);
  f.swipe(false, -40, 3000);
  f.swipe(false, 10, 3200);
  f.swipe(false, -40, 4000);
  f.swipe(false, -40, 30_000);
  assert.deepEqual(said, []);
  f.swipe(false, -40, 31_000);
  f.swipe(false, -40, 32_000);
  assert.deepEqual(said, ['mobile_navigation_friction']);
});

test('letters that catch what looks like swipes are trouble, a calm drag and a mouse are not', () => {
  const said = [];
  const f = new Friction((e) => said.push(e));
  const swipe = { dx: 5, dy: -120, ms: 180, touch: true };
  for (const o of [{ ms: 900 }, { dx: 200 }, { touch: false }, { dy: -30 }]) for (let i = 0; i < 4; i++) f.drag({ ...swipe, ...o }, i * 100);
  assert.deepEqual(said, []);
  for (let i = 0; i < 3; i++) f.drag(swipe, 1000 + i * 800);
  assert.deepEqual(said, ['mobile_drag_conflict']);
});

test('links are told apart, and only listed campaigns become a tag', () => {
  assert.deepEqual(WAYS.map((w) => linkEvent(w.href, true)), ['email_gmail_selected', 'email_outlook_selected', 'email_default_selected']);
  assert.deepEqual(SOCIALS.map((s) => linkEvent(s.href, false)), [null, 'linkedin_clicked', 'github_clicked']);
  const links = ENTRIES.flatMap((e) => e.links ?? []);
  assert.ok(links.length > 5);
  for (const l of links) assert.match(linkEvent(l.href, false) ?? `none for ${l.href}`, /^project_(repository|demo|writeup)_clicked$/);
  assert.equal(linkEvent('/aasha', false), null);
  assert.deepEqual(campaignOf('?utm_source=LinkedIn&utm_medium=social&utm_campaign=New-Grad'), [['campaign_source', 'linkedin'], ['campaign_medium', 'social'], ['campaign_name', 'new_grad']]);
  assert.deepEqual(campaignOf('?utm_source=jane.doe@example.com&id=77'), [['campaign_source', 'other']]);
  assert.deepEqual(campaignOf(''), []);
});

test('every entry has a name, every name is in snake_case, and nobody goes round the one file that talks to Clarity', () => {
  assert.deepEqual(ENTRIES.map((e) => e.id).sort(), Object.keys(PLACES).sort());
  for (const n of [...Object.values(PLACES), ...ACTIONS, ...ONCE, ...Object.values(INTEREST)]) assert.match(n, /^[a-z0-9]+(_[a-z0-9]+)*$/);
  assert.equal(new Set([...ACTIONS, ...ONCE]).size, ACTIONS.length + ONCE.length);
  const files = fs.readdirSync('src', { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  const direct = files.filter((f) => /window\.clarity|w\.clarity|clarity\.ms/.test(fs.readFileSync(`src/${f}`, 'utf8')));
  assert.deepEqual(direct.map((f) => f.replaceAll('\\', '/')), ['lib/analytics/clarity.ts']);
});
