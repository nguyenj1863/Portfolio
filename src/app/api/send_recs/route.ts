import nodemailer from 'nodemailer';

/**
 * Emails a music recommendation to John. Credentials live in EMAIL_USER and
 * EMAIL_PASS on the server only. Input is plain text, length-limited, and the
 * route is lightly rate-limited per address (best effort on serverless).
 */
const MAX_LEN = 200;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: 'Invalid request.' }, { status: 400 });
  }
  const { listenRec, website } = (body ?? {}) as { listenRec?: unknown; website?: unknown };

  // honeypot: pretend success so bots learn nothing
  if (typeof website === 'string' && website.trim()) return Response.json({ message: 'Thanks!' });

  const rec = typeof listenRec === 'string' ? listenRec.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
  if (!rec) return Response.json({ message: 'Please type a recommendation first.' }, { status: 400 });
  if (rec.length > MAX_LEN) return Response.json({ message: `Please keep it under ${MAX_LEN} characters.` }, { status: 400 });

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (limited(ip)) return Response.json({ message: 'That’s a lot of recommendations! Try again in a few minutes.' }, { status: 429 });

  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  if (!user || !pass) {
    console.warn('[send_recs] EMAIL_USER / EMAIL_PASS are not set.');
    return Response.json({ message: 'Recommendations are switched off right now.' }, { status: 503 });
  }

  try {
    const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
    await transporter.sendMail({
      from: user,
      to: user,
      subject: 'New listening recommendation',
      text: `What to listen to: ${rec}`,
    });
    return Response.json({ message: 'Thanks!' });
  } catch (e) {
    console.error('[send_recs] send failed:', (e as Error).message);
    return Response.json({ message: 'That didn’t send. Please try again in a bit.' }, { status: 502 });
  }
}
