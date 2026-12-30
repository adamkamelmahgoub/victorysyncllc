/** /sign-ups: the team's client list, behind the team's sign-in. Who has a link, who filled in their details, who signed, who paid, their contract and their invoices.
 *  It only reads. Orders and payments come from Stripe, contracts from the private storage folder. */
// @ts-expect-error plain JavaScript, no types
import { quote, usd } from '../client/public/ads-and-calling/pricing.js';
// @ts-expect-error plain JavaScript, no types
import { day } from '../client/public/ads-and-calling/contract.js';
import { today } from './_lib/auditLink.js';
import { stripeCall } from './_lib/billing.js';
import { contractPDF, listContracts, listDrafts, listLinks, readContract, readFile } from './_lib/contracts.js';
import { esc, privateHeaders, refuse, teamPage } from './_lib/team.js';

const FILE = /^[a-z0-9-]+\.html$/;
/** Every page of a Stripe list, newest first, up to 1,000. */
async function all(path: string): Promise<any[]> {
  const out: any[] = [];
  for (let after = ''; out.length < 1000;) {
    const list = await stripeCall(`${path}${path.includes('?') ? '&' : '?'}limit=100${after && `&starting_after=${after}`}`);
    out.push(...list.data);
    if (!list.has_more || !list.data.length) break;
    after = list.data.at(-1).id;
  }
  return out;
}
const link = (href: string, text: string) => /^https:\/\/([a-z0-9-]+\.)*stripe\.com\//.test(href || '') ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text;
const INVOICE: Record<string, string> = { paid: 'Paid', open: 'Not paid', draft: 'Not sent yet', void: 'Cancelled', uncollectible: 'Not collected' };

const picks = (q: any): string => [...q.monthly, ...q.setup.filter((l: [string, number]) => l[0].endsWith('one time'))].filter((l: [string, number]) => l[1] > 0).map((l: [string, number]) => esc(l[0])).join('<br>');
const STOPPED = 'Didn’t sign';

type Row = { company: string; person: string; status: string; tone: 'ok' | 'wait' | 'bad' | 'off'; note: string; order: string; files: string; money: string; at: number };

export async function GET(request: Request): Promise<Response> {
  const no = refuse(request);
  if (no) return no;
  const asked = new URL(request.url, 'https://www.victorysync.com').searchParams.get('contract');
  if (asked !== null) return contract(asked);

  // One source that doesn't answer never hides the others.
  const missing: string[] = [];
  let blocked = false; // the Stripe key works but may not read this
  const get = async <T,>(what: string, work: Promise<T[]>): Promise<T[]> => { try { return await work; } catch (error) { missing.push(what); blocked ||= /^Error: stripe .* 40[13]$/.test(String(error)); console.error('Client list', what, error instanceof Error ? error.message : ''); return []; } };
  const live = Boolean(process.env.STRIPE_SECRET_KEY);
  const [sessions, subs, invoices, files, links, drafts] = await Promise.all([
    get('orders and payments', live ? all('checkout/sessions') : Promise.reject(new Error('no Stripe key'))), get('monthly fees', live ? all('subscriptions?status=all') : Promise.resolve([])),
    get('invoices', live ? all('invoices') : Promise.resolve([])), get('contracts', listContracts()), get('half-price links', listLinks()), get('people who didn’t sign', listDrafts()),
  ]);
  const have = new Set(files), shown = new Set<string>(), used = new Set<string>();
  const papers = (file: string) => [[file, 'Signed by client'], [file.replace(/\.html$/, '-final.html'), 'Final, signed by both']].filter(([f]) => have.has(f)).map(([f, t]) => `<a href="/sign-ups?contract=${encodeURIComponent(f)}" target="_blank">${t}</a>`).reverse().join('<br>') || 'Not found';

  const rows: Row[] = [];
  for (const s of sessions) {
    const m = s.metadata || {}, file = String(m.contract_file || '');
    if (!FILE.test(file)) continue; // not from the sign up page
    shown.add(file); if (m.link) used.add(m.link);
    const paid = s.status === 'complete' && s.payment_status === 'paid', sub = subs.find((x) => x.customer === s.customer && s.customer);
    const theirs = s.customer ? invoices.filter((i) => i.customer === s.customer && i.total > 0) : [];
    const late = theirs.find((i) => i.status === 'open'), monthly = Number(m.monthly_cents) || 0, first = Number(m.first_monthly) * 1000;
    let status = 'Signed, not paid', tone: Row['tone'] = 'wait', note = '';
    if (paid) {
      [status, tone] = ['Signed and paid', 'ok'];
      if (sub?.status === 'canceled') [status, tone, note] = ['Cancelled', 'off', sub.canceled_at ? `On ${day(sub.canceled_at * 1000)}` : ''];
      else if (late || ['past_due', 'unpaid'].includes(sub?.status)) [status, tone, note] = ['Monthly fee not paid', 'bad', late ? `Due ${day((late.due_date || late.created) * 1000)}` : ''];
      else if (monthly && !sub && !missing.includes('monthly fees')) [status, tone, note] = ['Paid, monthly fee not started', 'bad', 'We try again every day. info@ gets an email if it fails.'];
      else if (first > Date.now()) note = `First monthly fee on ${day(first)}`;
    } else if (s.status === 'open') note = `They can still pay until ${new Date(s.expires_at * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}, New Jersey time`;
    else if (s.status === 'complete') note = 'Their bank is still sending the payment';
    else note = 'The payment page ended. They need to sign up again.';
    let order = 'Not recorded';
    try { order = picks(quote(JSON.parse(m.order))); } catch { /* an order without details */ }
    const money = [`<li><span>Setup, ${usd(s.amount_total || 0)}</span><span>${paid ? `Paid ${day(s.created * 1000)}` : 'Not paid'}</span></li>`,
      ...theirs.map((i) => `<li><span>${link(i.hosted_invoice_url, `${day(i.created * 1000)}, ${usd(i.total)}`)}</span><span>${INVOICE[i.status] || esc(i.status)}</span></li>`)].join('');
    rows.push({ company: esc(m.company || 'No name'), person: [m.signed_by, s.customer_email || s.customer_details?.email, m.phone].filter(Boolean).map(esc).join('<br>'), status, tone, note, at: Date.parse(m.signed_at) || s.created * 1000,
      order: `${order}${monthly ? `<br><b>${usd(monthly)} a month</b>` : ''}`, files: papers(file), money: `<ul>${money}</ul>${s.customer ? link(`https://dashboard.stripe.com/${s.livemode ? '' : 'test/'}customers/${s.customer}`, 'Open in Stripe') : ''}` });
  }
  // A contract whose Stripe order can't be read still shows.
  for (const f of files) if (!f.endsWith('-final.html') && !shown.has(f)) rows.push({ company: esc(f.slice(11, -18).replace(/-/g, ' ')), person: '', status: 'Signed', tone: 'wait', note: 'We couldn’t read their payment', order: '', files: papers(f), money: '', at: Date.parse(`${f.slice(0, 10)}T17:00:00Z`) });
  // People who filled in their details and stopped. The newest visit of each address, unless they signed after it.
  const seen = new Set<string>(), signedAt = (mail: string) => Math.max(0, ...sessions.filter((s) => s.metadata?.contract_file && String(s.customer_email || s.customer_details?.email || '').toLowerCase() === mail).map((s) => Date.parse(s.metadata.signed_at) || 0));
  for (const d of drafts.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const w = d.who, mail = w.email.toLowerCase(), at = Date.parse(d.at);
    if (seen.has(mail)) continue;
    seen.add(mail);
    if (d.link) used.add(d.link);
    if (signedAt(mail) >= at) continue;
    const q = quote(d.order), unsure = missing.includes('orders and payments'), when = new Date(at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    rows.push({ company: esc(w.company), person: [`${w.name}, ${w.title}`, w.email, w.phone, `${w.type[0].toUpperCase()}${w.type.slice(1)} in ${w.state}`, `Works in ${w.area}`, w.budget ? `Ad budget ${usd(w.budget * 100)} a month` : ''].filter(Boolean).map(esc).join('<br>'),
      status: unsure ? 'Filled in details' : STOPPED, tone: 'off', note: `${unsure ? 'We couldn’t check if they signed.' : 'Filled in their details and stopped at the contract.'}<br>${when}, New Jersey time`,
      order: `${picks(q)}${q.perMonth ? `<br><b>${usd(q.perMonth)} a month</b>` : ''}`, files: '', money: `<ul><li><span>Setup, ${usd(q.today)}</span><span>Not paid</span></li></ul>`, at });
  }
  for (const l of links) if (!used.has(`${l.company}|${l.until}`)) rows.push({ company: esc(l.company), person: '', status: 'Not signed yet', tone: 'off', note: l.until >= today() ? `Half-price link works until ${day(`${l.until}T17:00:00Z`)}` : `Half-price link ended ${day(`${l.until}T17:00:00Z`)}`, order: '', files: '', money: '', at: Date.parse(l.until) - 7 * 864e5 });
  rows.sort((a, b) => b.at - a.at);

  const count = (t: string) => rows.filter((r) => r.status.startsWith(t)).length, tell = [[count('Signed and paid'), 'signed and paid'], [count('Signed, not paid'), 'signed but not paid'], [count(STOPPED), 'filled in their details but didn’t sign'], [count('Not signed'), 'not signed yet'], [rows.filter((r) => r.tone === 'bad').length, 'with a payment problem']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`);
  const cell = (name: string, html: string) => `<td data-l="${name}">${html || '<span class="none">None yet</span>'}</td>`;
  const table = rows.length ? `<table><thead><tr><th>Client</th><th>Status</th><th>Order</th><th>Contract</th><th>Payments and invoices</th></tr></thead><tbody>${rows.map((r) => `<tr><th scope="row"><b>${r.company}</b>${r.person ? `<span>${r.person}</span>` : ''}</th><td data-l="Status"><b class="s ${r.tone}">${r.status}</b><span class="d">${!r.status.startsWith('Signed') && !r.files ? '' : `Signed ${day(r.at)}<br>`}${r.note}</span></td>${cell('Order', r.order)}${cell('Contract', r.files)}${cell('Payments and invoices', r.money)}</tr>`).join('')}</tbody></table>` : missing.length ? '' : '<p>Nobody yet. People show here once they fill in their details, or when you make a half-price link for them.</p>';
  return teamPage('Clients', 'clients', `<h1>Clients</h1><p class="sum">${tell.join(', ')}</p>${missing.length ? `<p class="miss" role="alert"><b>We couldn’t load ${esc(missing.join(', '))}.</b> ${blocked ? 'The website’s Stripe key isn’t allowed to read this. In Stripe, open Developers, then API keys, and give it read access to checkout sessions, subscriptions and invoices.' : 'Reload this page in a minute.'}</p>` : ''}${table}<p class="foot">People show here once they fill in their details and go on to the contract, or when you make a half-price link for them. Someone who leaves before that isn’t recorded. Filling in the form isn’t a yes to marketing texts or automated calls.</p>`,
  `.sum{color:var(--mute);font-size:18px}.miss{background:#fff;border-left:4px solid #b3261e;padding:14px 18px}.foot{color:var(--mute);margin-top:22px;max-width:70ch}table{width:100%;border-collapse:collapse;background:#fff;border-radius:20px;overflow:hidden;margin-top:28px;font-size:15px}th,td{text-align:left;vertical-align:top;padding:20px;border-top:1px solid var(--line);font-weight:400}thead th{border:0;color:var(--mute);font-weight:600;padding-block:14px;font-size:14px}tbody th{width:22%;overflow-wrap:anywhere}tbody th b{display:block;font-size:17px;font-weight:600;letter-spacing:-.02em}tbody th span,.d,.none{color:var(--mute)}.d{display:block;margin-top:6px;max-width:30ch}.s{display:inline-block;font-weight:600}.s::before{content:"";display:inline-block;width:9px;height:9px;border-radius:9px;margin-right:8px;background:currentColor}.ok{color:#12704a}.wait{color:#8a5300}.bad{color:#b3261e}.off{color:var(--mute)}ul{list-style:none;margin:0 0 8px;padding:0}li{display:flex;justify-content:space-between;gap:16px;padding:3px 0}li span+span{color:var(--mute);white-space:nowrap}
@media(max-width:900px){thead{display:none}table,tbody,tr,th,td{display:block;width:100%!important}table{background:none;border-radius:0}tr{background:#fff;border-radius:20px;padding:8px 0;margin-bottom:14px}th,td{border:0;padding:10px 20px}td[data-l]::before{content:attr(data-l);display:block;color:var(--mute);font-size:14px;font-weight:600}td:has(.none){display:none}}`);
}

/** The contract as a PDF. The first contracts were saved without one, so it can also be made from the saved text. */
async function contract(file: string): Promise<Response> {
  if (!FILE.test(file)) return new Response('No such contract.', { status: 404, headers: privateHeaders });
  try {
    let pdf = await readFile(file.replace(/\.html$/, '.pdf'));
    if (!pdf) {
      const html = await readContract(file), company = html.match(/\(“Victory Sync”, “we”\), and <b>(.*?)<\/b>/)?.[1].replace(/&(amp|lt|gt|quot|#39);/g, (_, k: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[k] as string) || 'Client';
      pdf = await contractPDF(html, { company, date: day(`${file.slice(0, 10)}T17:00:00Z`), status: file.endsWith('-final.html') ? 'Signed by both' : 'Signed by client' });
    }
    return new Response(new Uint8Array(pdf), { headers: { ...privateHeaders, 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${file.replace(/\.html$/, '.pdf')}"` } });
  } catch (error) {
    console.error('A contract could not be opened', error instanceof Error ? error.message : '');
    return new Response('We couldn’t open that contract. Try again in a minute.', { status: 502, headers: privateHeaders });
  }
}
