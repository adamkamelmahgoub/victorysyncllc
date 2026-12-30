/** POST keeps the business details and the order of someone who goes on to the contract, so the team can help them finish.
 *  GET emails the team about each person who still hasn't signed an hour later. The database calls it every 10 minutes.
 *  The form tells them that we save it. Initials, signatures and payment details are never part of this. */
import { createHash } from 'node:crypto';
import { readAuditLink, stillOpen, today } from './_lib/auditLink.js';
import { stripeCall } from './_lib/billing.js';
import { brandedEmail, listDrafts, listTold, mail, rememberTold, saveDraft, TEAM } from './_lib/contracts.js';
import { about, newJersey, picks } from './_lib/describe.js';
import { esc } from './_lib/team.js';
import { complete, fromOurPage, limiter, readOrder, readWho, text } from './_lib/who.js';
// @ts-expect-error plain JavaScript, no types
import { quote, usd } from '../client/public/ads-and-calling/pricing.js';

const tooMany = limiter(20), HOUR = 3_600_000;
const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  if (!fromOurPage(request)) return reply(403);
  if (!process.env.SUPABASE_SECRET_KEY) return reply(503);
  let input: any;
  try { input = JSON.parse((await request.text()).slice(0, 10_000)); } catch { return reply(400); }
  const id = text(input?.id, 40), who = readWho(input?.who), link = readAuditLink(text(input?.link, 800));
  if (!/^[0-9a-f]{32}$/.test(id) || !complete(who)) return reply(400);
  if (tooMany(request)) return reply(429);
  const order = quote({ ...readOrder(input.order), audit: stillOpen(link) }).order;
  try { await saveDraft(id, { at: new Date().toISOString(), who, order, link: link ? `${link.company}|${link.until}` : '' }); } catch (error) {
    console.error('An unfinished sign up could not be saved', error instanceof Error ? error.message : '');
    return reply(502);
  }
  return reply(204);
}

/** Safe for anyone to call: it says nothing about the people, and each person is emailed about once in 7 days at most. */
export async function GET(): Promise<Response> {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.RESEND_API_KEY || !process.env.SUPABASE_SECRET_KEY) return reply(503);
  try {
    const seen = new Set<string>(), now = Date.now();
    // The newest visit of each address. Someone who is still going back and forth is left alone until an hour after the last time.
    const newest = (await listDrafts()).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).filter((d) => { const m = d.who.email.toLowerCase(); return !seen.has(m) && seen.add(m); });
    const due = newest.filter((d) => { const age = now - Date.parse(d.at); return age >= HOUR && age < 72 * HOUR; });
    if (!due.length) return reply(204);
    const told = await listTold(), person = (d: { who: { email: string } }) => createHash('sha256').update(d.who.email.toLowerCase()).digest('hex').slice(0, 24);
    const open = due.filter((d) => !told.some((t) => t.startsWith(`${person(d)}_`) && now - Date.parse(t.slice(25)) < 7 * 24 * HOUR));
    if (!open.length) return reply(204);
    // Nobody is called unsigned unless Stripe could be asked.
    const signed = new Map<string, number>(), since = Math.floor(Math.min(...open.map((d) => Date.parse(d.at))) / 1000) - 60;
    for (let after = '', more = true; more;) {
      const page = await stripeCall(`checkout/sessions?limit=100&created[gte]=${since}${after && `&starting_after=${after}`}`);
      for (const s of page.data) if (s.metadata?.contract_file) { const m = String(s.customer_email || s.customer_details?.email || '').toLowerCase(); signed.set(m, Math.max(signed.get(m) || 0, Date.parse(s.metadata.signed_at) || 0)); }
      more = page.has_more && page.data.length > 0; after = page.data.at(-1)?.id || '';
    }
    let failed = false;
    for (const d of open) {
      const w = d.who, at = Date.parse(d.at), q = quote(d.order), name = `${person(d)}_${today()}`;
      if ((signed.get(w.email.toLowerCase()) || 0) >= at) continue;
      try {
        await mail({ to: [TEAM], subject: `${w.company} stopped before signing`.replace(/\s+/g, ' ').slice(0, 150), html: brandedEmail({ team: true, title: 'Someone stopped before signing', preview: `${esc(w.name)} from ${esc(w.company)} filled in their details and hasn’t signed.`,
          body: [`<b>${esc(w.name)}</b>, ${esc(w.title)} at <b>${esc(w.company)}</b>, filled in their details on ${newJersey(at)}, New Jersey time, and hasn’t signed.`, `${about(w).join('<br>')}`, 'You can call or email them yourself. Filling in the form isn’t a yes to marketing texts or automated calls.', '<a href="https://www.victorysync.com/sign-ups" style="color:#5230D6">Open your Clients page</a>'],
          rows: [['Phone', esc(w.phone)], ['Email', esc(w.email)], ['Picked', picks(q)], ['Setup', usd(q.today)], ...(q.perMonth ? [['Each month', usd(q.perMonth)]] as [string, string][] : [])] }) }, `stopped-${name}`);
        await rememberTold(name);
      } catch (error) { failed = true; console.error('The team could not be told about an unfinished sign up', error instanceof Error ? error.message : ''); }
    }
    return reply(failed ? 502 : 204);
  } catch (error) {
    console.error('Unfinished sign ups could not be checked', error instanceof Error ? error.message : '');
    return reply(502);
  }
}
