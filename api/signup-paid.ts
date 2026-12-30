/** Runs when a client comes back from Stripe. Asks Stripe whether they paid, then adds Victory Sync's signature to the saved contract and emails the final copy.
 *  Also takes Stripe's checkout.session.completed event. Nothing in the request is trusted except the session id, which Stripe confirms. */
// @ts-expect-error plain JavaScript, no types
import { ourSignature } from '../client/public/ads-and-calling/contract.js';
import { mailContract, readContract, saveContract } from './_lib/contracts.js';

const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !process.env.RESEND_API_KEY || !process.env.SUPABASE_SECRET_KEY) return reply(503, { ok: false, reason: 'setup' });
  let id = '';
  try { const input = JSON.parse((await request.text()).slice(0, 200_000)); id = String(input?.session ?? input?.data?.object?.id ?? ''); } catch { /* handled below */ }
  if (!/^cs_[A-Za-z0-9_]{5,200}$/.test(id)) return reply(400, { ok: false, reason: 'invalid' });

  try {
    const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${id}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(9000) });
    if (r.status === 404) return reply(404, { ok: false, reason: 'invalid' });
    if (!r.ok) throw new Error(`stripe ${r.status}`);
    const session = await r.json();
    const file = String(session.metadata?.contract_file || '');
    if (!/^[a-z0-9-]+\.html$/.test(file)) return reply(200, { ok: true, ours: false }); // a payment that didn't start on the sign up page
    if (session.status !== 'complete' || session.payment_status !== 'paid') return reply(409, { ok: false, reason: 'unpaid' });

    const signed = await readContract(file), final = signed.replace(/<tr data-ours>[\s\S]*?<\/tr>/, () => ourSignature(new Date()));
    if (final === signed) throw new Error('no place for the signature');
    const finalFile = file.replace(/\.html$/, '-final.html');
    // Opening the page again later neither signs nor emails twice.
    const kept = (await saveContract(finalFile, final)) ? final : await readContract(finalFile);
    if (Date.now() / 1000 - Number(session.created) < 23 * 3600) await mailContract(String(session.customer_email || session.customer_details?.email), 'Your final agreement with Victory Sync',
      '<p>Hi,</p><p>Thank you, your payment went through. Your final agreement is attached, with both signatures. Please keep it.</p><p>We’ll be in touch within 3 business days to set up our first call. Questions? Reply to this email.</p><p>Victory Sync</p>', kept, `final-${id}`.slice(0, 250));
    return reply(200, { ok: true });
  } catch (error) {
    console.error('A paid order could not be finished', error instanceof Error ? error.message : '');
    return reply(502, { ok: false, reason: 'later' });
  }
}
