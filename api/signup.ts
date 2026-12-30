/** Takes a signed order from the sign up page, emails the signed contract, and opens Stripe Checkout.
 *  Needs STRIPE_SECRET_KEY and RESEND_API_KEY in Vercel. Card details go to Stripe only, never through here. */
import { createHash } from 'node:crypto';
// The page and this file share one price list and one contract.
// @ts-expect-error plain JavaScript, no types
import { quote } from '../client/public/ads-and-calling/pricing.js';
// @ts-expect-error plain JavaScript, no types
import { contractHTML, INITIALS, VERSION, esc } from '../client/public/ads-and-calling/contract.js';

const PAGE = '/ads-and-calling';
const TEAM = 'info@victorysync.com';
const recent = new Map<string, number[]>();
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const text = (value: unknown, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const same = (a: string, b: string) => a.toLowerCase().replace(/\s+/g, ' ') === b.toLowerCase().replace(/\s+/g, ' ');

function tooMany(ip: string): boolean {
  const now = Date.now();
  if (recent.size > 5000) recent.clear();
  const hits = (recent.get(ip) || []).filter((t) => now - t < 10 * 60_000);
  hits.push(now);
  recent.set(ip, hits);
  return hits.length > 5;
}
/** Half-price setup: the audit was at most 7 days ago. One day of slack for time zones. */
function auditIsRecent(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const days = (Date.now() - new Date(`${date}T12:00:00Z`).getTime()) / 864e5;
  return days >= -1 && days <= 8;
}

/** Tells the page whether sign up can work, and whether Stripe is in test mode. Never says more about the keys. */
export function GET(): Response {
  const key = process.env.STRIPE_SECRET_KEY || '';
  return reply(200, { ready: Boolean(key && process.env.RESEND_API_KEY), test: /^(sk|rk)_test_/.test(key) });
}

export async function POST(request: Request): Promise<Response> {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const origin = request.headers.get('origin');
  // Some browsers leave Origin out of a same-site request and say so in Sec-Fetch-Site instead.
  const ours = origin ? URL.canParse(origin) && new URL(origin).host === host : request.headers.get('sec-fetch-site') === 'same-origin';
  if (!host || !ours) return reply(403, { ok: false, reason: 'origin' });
  const site = `${request.headers.get('x-forwarded-proto') || 'https'}://${host}`;
  const stripeKey = process.env.STRIPE_SECRET_KEY, mailKey = process.env.RESEND_API_KEY;
  if (!stripeKey || !mailKey) { console.error('Sign up is missing its Stripe or email key'); return reply(503, { ok: false, reason: 'setup' }); }

  let input: any;
  try { input = JSON.parse((await request.text()).slice(0, 20_000)); if (!input || typeof input !== 'object') throw 0; } catch { return reply(400, { ok: false, reason: 'invalid' }); }
  const w = input.who || {};
  const who = { company: text(w.company), state: text(w.state, 60), type: text(w.type, 40), area: text(w.area, 500), name: text(w.name, 120), title: text(w.title, 80), email: text(w.email), phone: text(w.phone, 40), budget: Math.round(Number(w.budget)) || 0 };
  const o = input.order || {};
  // The price is worked out here again. Nothing the browser says about money is used.
  const q = quote({ pkg: text(o.pkg, 20), ans: Array.isArray(o.ans) ? o.ans.map((x: unknown) => text(x, 20)) : [], appt: text(o.appt, 20), revive: text(o.revive, 20), dialer: o.dialer === true, audit: auditIsRecent(text(o.audit, 10)) });
  const initials: string[] = Array.isArray(input.initials) ? input.initials.map((x: unknown) => text(x, 4)) : [];
  const signature = text(input.signature, 120);
  const complete = who.company && who.state && who.type && who.area && who.name && who.title && /^\S+@\S+\.\S+$/.test(who.email) && who.phone.replace(/\D/g, '').length >= 10
    && (!q.ads || who.budget > 0) && !(q.order.pkg === 'scale' && who.budget > 5000);
  const signed = input.agree === true && same(signature, who.name) && initials.length === INITIALS.length && initials.every((x) => x.length >= 2);
  if (!complete || !signed || text(input.version, 40) !== VERSION) return reply(400, { ok: false, reason: 'invalid' });
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  if (tooMany(ip || 'unknown')) return reply(429, { ok: false, reason: 'limit' });

  const at = new Date();
  const body = contractHTML(q.order, who, { initials, name: signature }, at);
  const record = `Signed online by ${esc(signature)} (${esc(who.email)}) on ${at.toISOString()}, from IP address ${esc(ip || 'unknown')}. Contract version ${VERSION}.`;
  const contract = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Marketing services agreement</title><body style="font:16px/1.5 Arial,sans-serif;max-width:44em;margin:2em auto;padding:0 1em">${body}<hr><p>${record}</p></body></html>`;
  const fingerprint = createHash('sha256').update(contract).digest('hex');

  const form = new URLSearchParams({
    mode: 'subscription', customer_email: who.email,
    success_url: `${site}${PAGE}?paid=1`, cancel_url: `${site}${PAGE}#signup`,
    // The setup is charged now. The monthly fee starts 14 days after signing, as the contract says.
    'subscription_data[trial_period_days]': '14',
    'metadata[company]': who.company, 'metadata[signed_by]': signature, 'metadata[signed_at]': at.toISOString(), 'metadata[contract]': `${VERSION} ${fingerprint}`, 'metadata[order]': JSON.stringify(q.order),
    'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'usd', 'line_items[0][price_data][unit_amount]': String(q.perMonth), 'line_items[0][price_data][recurring][interval]': 'month',
    'line_items[0][price_data][product_data][name]': `Monthly fee: ${q.monthly.filter((l: [string, number]) => l[1] > 0).map((l: [string, number]) => l[0]).join(', ')}`.slice(0, 250),
  });
  q.setup.forEach(([name, cents]: [string, number], i: number) => {
    const k = `line_items[${i + 1}]`;
    form.set(`${k}[quantity]`, '1'); form.set(`${k}[price_data][currency]`, 'usd'); form.set(`${k}[price_data][unit_amount]`, String(cents)); form.set(`${k}[price_data][product_data][name]`, name);
  });
  const stripe = (path: string, data: URLSearchParams) => fetch(`https://api.stripe.com/v1/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${stripeKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `${fingerprint}-${path.length}` }, body: data, signal: AbortSignal.timeout(9000) });

  let session: { id: string; url: string };
  try {
    const r = await stripe('checkout/sessions', form);
    session = await r.json();
    if (!r.ok || !session.url) throw new Error(String(r.status));
  } catch (error) { console.error('Stripe did not open a checkout', error instanceof Error ? error.message : ''); return reply(502, { ok: false, reason: 'stripe' }); }

  // No signed copy by email, no payment page: the client must always have the contract they pay for.
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${mailKey}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(9000), body: JSON.stringify({
      from: `Victory Sync <${TEAM}>`, to: [who.email], bcc: [TEAM], reply_to: TEAM, subject: 'Your signed agreement with Victory Sync',
      html: `<p>Hi ${esc(who.name.split(' ')[0])},</p><p>Your signed agreement is attached. Ahmed Mahgoub signs within 2 business days, and we’ll email you the copy with both signatures.</p><p>If you haven’t paid the setup yet, nothing has been charged. Questions? Reply to this email.</p><p>Victory Sync</p>`,
      attachments: [{ filename: 'Victory Sync agreement.html', content: Buffer.from(contract).toString('base64') }] }) });
    if (!r.ok) throw new Error(String(r.status));
  } catch (error) {
    console.error('The signed contract could not be emailed', error instanceof Error ? error.message : '');
    await stripe(`checkout/sessions/${session.id}/expire`, new URLSearchParams()).catch(() => {});
    return reply(502, { ok: false, reason: 'email' });
  }
  return reply(200, { ok: true, url: session.url });
}
