/** Finishes a paid order: starts the monthly fee, adds Victory Sync's signature to the saved contract and emails the final copy.
 *  POST runs when a client comes back from Stripe. GET runs once a day and finishes the orders of clients who closed the page after paying.
 *  Nothing in the request is trusted except the session id, which Stripe confirms. */
// @ts-expect-error plain JavaScript, no types
import { day, esc, ourSignature } from '../client/public/ads-and-calling/contract.js';
import { startMonthly, stripeCall } from './_lib/billing.js';
import { brandedEmail, contractPDF, mail, mailContract, readContract, saveContract, TEAM } from './_lib/contracts.js';

const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const ours = (session: any) => /^[a-z0-9-]+\.html$/.test(String(session.metadata?.contract_file || ''));
const paid = (session: any) => session.status === 'complete' && session.payment_status === 'paid';

async function finish(session: any): Promise<void> {
  const m = session.metadata, file = String(m.contract_file);
  // Each half is marked in Stripe once it's done, so one that failed is tried again without repeating the other.
  const mark = (what: string) => stripeCall(`checkout/sessions/${session.id}`, { [`metadata[${what}]`]: new Date().toISOString() });
  if (!m.billed) try { await startMonthly(session); await mark('billed'); } catch (error) {
    console.error('A monthly fee could not be started', error instanceof Error ? error.message : '');
    await mail({ to: [TEAM], subject: `Set up the monthly fee for ${String(m.company).slice(0, 80)}`, html: brandedEmail({ team: true, title: 'A monthly fee needs you', preview: 'We couldn’t start it in Stripe.', body: [`${esc(m.company)} paid their setup, but Stripe didn’t let us start their monthly fee of $${(Number(m.monthly_cents) / 100).toLocaleString('en-US')}, first due ${day(Number(m.first_monthly) * 1000)}.`, 'We try again every day. If you get this email again tomorrow, start it by hand in Stripe.'] }) }, `monthly-${session.id}-${new Date().toISOString().slice(0, 10)}`).catch(() => {});
  }
  if (m.mailed) return;
  const signed = await readContract(file), final = signed.replace(/<tr data-ours>[\s\S]*?<\/tr>/, () => ourSignature(new Date()));
  if (final === signed) throw new Error('no place for the signature');
  const about = { company: String(m.company), date: day(m.signed_at), status: 'Signed by both' }, finalFile = file.replace(/\.html$/, '-final.html');
  // Doing this again later neither signs nor emails twice.
  let kept = final, pdf = await contractPDF(final, about);
  if (!(await saveContract(finalFile, final, pdf))) { kept = await readContract(finalFile); pdf = await contractPDF(kept, about); }
  await mailContract(String(session.customer_email || session.customer_details?.email), 'Your final contract with Victory Sync', brandedEmail({ title: 'You’re all set', preview: 'Attached is the final copy of your contract.',
    body: [`Hi ${esc(String(m.signed_by || '').split(' ')[0]) || 'there'},`, 'Your payment is completed. Attached is the final copy of your contract, signed by both of us.', 'We’ll be in touch within 3 business days to set up our first call.'] }), pdf, 'Victory Sync contract, final copy.pdf', `final-${session.id}`.slice(0, 250));
  await mark('mailed');
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.RESEND_API_KEY || !process.env.SUPABASE_SECRET_KEY) return reply(503, { ok: false, reason: 'setup' });
  let id = '';
  try { const input = JSON.parse((await request.text()).slice(0, 200_000)); id = String(input?.session ?? input?.data?.object?.id ?? ''); } catch { /* handled below */ }
  if (!/^cs_[A-Za-z0-9_]{5,200}$/.test(id)) return reply(400, { ok: false, reason: 'invalid' });
  try {
    let session: any;
    try { session = await stripeCall(`checkout/sessions/${id}`); } catch (error) { if (/ 404$/.test(String(error))) return reply(404, { ok: false, reason: 'invalid' }); throw error; }
    if (!ours(session)) return reply(200, { ok: true, ours: false }); // a payment that didn't start on the sign up page
    if (!paid(session)) return reply(409, { ok: false, reason: 'unpaid' });
    await finish(session);
    return reply(200, { ok: true });
  } catch (error) {
    console.error('A paid order could not be finished', error instanceof Error ? error.message : '');
    return reply(502, { ok: false, reason: 'later' });
  }
}

export async function GET(request: Request): Promise<Response> {
  if (!/^vercel-cron\//.test(request.headers.get('user-agent') || '')) return reply(404, { ok: false });
  if (!process.env.STRIPE_SECRET_KEY || !process.env.RESEND_API_KEY || !process.env.SUPABASE_SECRET_KEY) return reply(503, { ok: false, reason: 'setup' });
  let finished = 0, failed = 0, after = '';
  const since = Math.floor(Date.now() / 1000) - 21 * 86400;
  do {
    const list = await stripeCall(`checkout/sessions?limit=100&status=complete&created[gte]=${since}${after && `&starting_after=${after}`}`);
    for (const s of list.data) if (ours(s) && paid(s) && !(s.metadata.billed && s.metadata.mailed)) try { await finish(s); finished++; } catch (error) { failed++; console.error('A paid order could not be finished', error instanceof Error ? error.message : ''); }
    after = list.has_more ? list.data.at(-1).id : '';
  } while (after);
  return reply(200, { ok: !failed, finished, failed });
}
