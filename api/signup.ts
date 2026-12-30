/** Takes a signed order from the sign up page, saves and emails the signed contract, and opens Stripe Checkout.
 *  Needs STRIPE_SECRET_KEY, RESEND_API_KEY and SUPABASE_SECRET_KEY in Vercel. Card details go to Stripe only, never through here. */
import { createHash } from 'node:crypto';
import { readAuditLink, stillOpen } from './_lib/auditLink.js';
import { canBill } from './_lib/billing.js';
import { brandedEmail, contractPDF, mailContract, saveContract } from './_lib/contracts.js';
// The page and this file share one price list and one contract.
// @ts-expect-error plain JavaScript, no types
import { quote, usd } from '../client/public/ads-and-calling/pricing.js';
// @ts-expect-error plain JavaScript, no types
import { contractHTML, INITIALS, VERSION, day, esc, plusDays } from '../client/public/ads-and-calling/contract.js';

const PAGE = '/ads-and-calling';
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
/** Tells the page whether sign up can work, and whether Stripe is in test mode. Never says more about the keys. */
export async function GET(request: Request): Promise<Response> {
  const key = process.env.STRIPE_SECRET_KEY || '';
  const ready = Boolean(key && process.env.RESEND_API_KEY && process.env.SUPABASE_SECRET_KEY) && await canBill();
  const link = ready ? readAuditLink(text(new URL(request.url, 'https://www.victorysync.com').searchParams.get('audit'), 800)) : null;
  return reply(200, { ready, test: ready && /^(sk|rk)_test_/.test(key), link: link && { ...link, open: stillOpen(link) } });
}

export async function POST(request: Request): Promise<Response> {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const origin = request.headers.get('origin');
  // Some browsers leave Origin out of a same-site request and say so in Sec-Fetch-Site instead.
  const ours = origin ? URL.canParse(origin) && new URL(origin).host === host : request.headers.get('sec-fetch-site') === 'same-origin';
  if (!host || !ours) return reply(403, { ok: false, reason: 'origin' });
  const site = `${request.headers.get('x-forwarded-proto') || 'https'}://${host}`;
  const stripeKey = process.env.STRIPE_SECRET_KEY, mailKey = process.env.RESEND_API_KEY, saveKey = process.env.SUPABASE_SECRET_KEY;
  if (!stripeKey || !mailKey || !saveKey) { console.error('Sign up is missing its Stripe, email or storage key'); return reply(503, { ok: false, reason: 'setup' }); }

  let input: any;
  try { input = JSON.parse((await request.text()).slice(0, 20_000)); if (!input || typeof input !== 'object') throw 0; } catch { return reply(400, { ok: false, reason: 'invalid' }); }
  const w = input.who || {};
  const who = { company: text(w.company), state: text(w.state, 60), type: text(w.type, 40), area: text(w.area, 500), name: text(w.name, 120), title: text(w.title, 80), email: text(w.email), phone: text(w.phone, 40), budget: Math.round(Number(w.budget)) || 0 };
  const o = input.order || {};
  const token = text(input.link, 800), link = readAuditLink(token), half = stillOpen(link);
  // They were shown the half price. Don't charge them the full one without asking.
  if (token && !half) return reply(409, { ok: false, reason: 'link' });
  // The price is worked out here again. Nothing the browser says about money is used.
  const q = quote({ pkg: text(o.pkg, 20), ans: Array.isArray(o.ans) ? o.ans.map((x: unknown) => text(x, 20)) : [], appt: text(o.appt, 20), revive: text(o.revive, 20), dialer: o.dialer === true, audit: half });
  const initials: string[] = Array.isArray(input.initials) ? input.initials.map((x: unknown) => text(x, 4)) : [];
  const signature = text(input.signature, 120);
  const complete = q.today > 0 && who.company && who.state && who.type && who.area && who.name && who.title && /^\S+@\S+\.\S+$/.test(who.email) && who.phone.replace(/\D/g, '').length >= 10
    && (!q.ads || who.budget > 0) && !(q.order.pkg === 'scale' && who.budget > 5000);
  const signed = input.agree === true && same(signature, who.name) && initials.length === INITIALS.length && initials.every((x) => x.length >= 2);
  if (!complete || !signed || text(input.version, 40) !== VERSION) return reply(400, { ok: false, reason: 'invalid' });
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  if (tooMany(ip || 'unknown')) return reply(429, { ok: false, reason: 'limit' });

  const at = new Date();
  const body = contractHTML(q.order, who, { initials, name: signature }, at);
  const record = `Signed online by ${esc(signature)} (${esc(who.email)}) on ${at.toISOString()}, from IP address ${esc(ip || 'unknown')}. Contract version ${VERSION}.${half ? ` Half-price package setup from the link made for ${esc(link.company)}, good until ${link.until}.` : ''}`;
  const contract = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Marketing services agreement</title><body style="font:16px/1.5 Arial,sans-serif;max-width:44em;margin:2em auto;padding:0 1em">${body}<hr><p>${record}</p></body></html>`;
  const fingerprint = createHash('sha256').update(contract).digest('hex');

  const file = `${at.toISOString().slice(0, 10)}-${who.company.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'client'}-${fingerprint.slice(0, 12)}.html`;

  // The setup is charged now, and the card is kept for the monthly fee, which signup-paid starts 14 days after signing.
  // It isn't a Stripe trial, because Stripe would call those 14 days free.
  const first = plusDays(at, 14);
  const form = new URLSearchParams({
    mode: 'payment', customer_email: who.email, customer_creation: 'always',
    success_url: `${site}${PAGE}?paid={CHECKOUT_SESSION_ID}`, cancel_url: `${site}${PAGE}${half ? `?audit=${encodeURIComponent(token)}` : ''}#signup`,
    'metadata[company]': who.company, 'metadata[signed_by]': signature, 'metadata[signed_at]': at.toISOString(), 'metadata[contract]': `${VERSION} ${fingerprint}`, 'metadata[contract_file]': file, 'metadata[order]': JSON.stringify(q.order).slice(0, 500),
    'metadata[phone]': who.phone, ...(half && { 'metadata[link]': `${link!.company}|${link!.until}` }),
    'payment_intent_data[description]': `Setup for ${who.company}`.slice(0, 500),
  });
  if (q.perMonth) {
    const fee = `Monthly fee: ${q.monthly.filter((l: [string, number]) => l[1] > 0).map((l: [string, number]) => l[0]).join(', ')}`.slice(0, 250);
    form.set('payment_intent_data[setup_future_usage]', 'off_session');
    form.set('metadata[monthly_cents]', String(q.perMonth)); form.set('metadata[monthly_name]', fee); form.set('metadata[first_monthly]', String(Math.floor(first.getTime() / 1000)));
    form.set('custom_text[submit][message]', `You pay ${usd(q.today)} for setup today. Your monthly fee of ${usd(q.perMonth)} is charged to this payment method on ${day(first)}, and every month after that until you cancel.`);
  }
  q.setup.forEach(([name, cents]: [string, number], i: number) => {
    const k = `line_items[${i}]`;
    form.set(`${k}[quantity]`, '1'); form.set(`${k}[price_data][currency]`, 'usd'); form.set(`${k}[price_data][unit_amount]`, String(cents)); form.set(`${k}[price_data][product_data][name]`, name);
  });
  const stripe = (path: string, data: URLSearchParams) => fetch(`https://api.stripe.com/v1/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${stripeKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `${fingerprint}-${path.length}` }, body: data, signal: AbortSignal.timeout(9000) });

  if (q.perMonth && !(await canBill())) return reply(503, { ok: false, reason: 'setup' });
  let session: { id: string; url: string };
  try {
    const r = await stripe('checkout/sessions', form);
    session = await r.json();
    if (!r.ok || !session.url) throw new Error(String(r.status));
  } catch (error) { console.error('Stripe did not open a checkout', error instanceof Error ? error.message : ''); return reply(502, { ok: false, reason: 'stripe' }); }

  // No saved copy, no payment page. It never replaces a file that is already there.
  const close = () => stripe(`checkout/sessions/${session.id}/expire`, new URLSearchParams()).catch(() => {});
  const pdf = await contractPDF(contract, { company: who.company, date: day(at), status: 'Waiting for payment' });
  try { if (!(await saveContract(file, contract, pdf))) throw new Error('that file already exists'); } catch (error) {
    console.error('The signed contract could not be saved', error instanceof Error ? error.message : '');
    await close();
    return reply(502, { ok: false, reason: 'save' });
  }
  // No signed copy by email, no payment page: the client must always have the contract they pay for.
  try {
    await mailContract(who.email, 'Your contract with Victory Sync', brandedEmail({ title: 'Your contract', preview: 'Attached is your contract with Victory Sync.',
      body: [`Hi ${esc(who.name.split(' ')[0])},`, 'Attached is your contract. Once your payment is completed, you’ll receive the final copy.'],
      rows: [['Due today', usd(q.today)], ...(q.perMonth ? [['Each month', usd(q.perMonth)], ['First monthly fee', day(first)]] as [string, string][] : [])] }), pdf, 'Victory Sync contract.pdf', `signed-${fingerprint}`);
  } catch (error) {
    console.error('The signed contract could not be emailed', error instanceof Error ? error.message : '');
    await close();
    return reply(502, { ok: false, reason: 'email' });
  }
  return reply(200, { ok: true, url: session.url });
}
