/** Keeps the business details and the order of someone who goes on to the contract, so the team can help them finish.
 *  The page says so above the button. Initials, signatures and payment details are never part of this. */
import { readAuditLink, stillOpen } from './_lib/auditLink.js';
import { saveDraft } from './_lib/contracts.js';
import { complete, fromOurPage, limiter, readOrder, readWho, text } from './_lib/who.js';
// @ts-expect-error plain JavaScript, no types
import { quote } from '../client/public/ads-and-calling/pricing.js';

const tooMany = limiter(20);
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
