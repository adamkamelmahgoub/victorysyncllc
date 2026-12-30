/** /audit-link: a small page for the team, behind the same login as /cms. Makes a half-price sign up link after an audit. */
import { addDays, makeAuditLink, readAuditLink, today } from './_lib/auditLink.js';
import { rememberLink } from './_lib/contracts.js';
import { esc, refuse, teamPage } from './_lib/team.js';

const nice = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

export async function GET(request: Request): Promise<Response> {
  const no = refuse(request);
  if (no) return no;
  const q = new URL(request.url, 'https://www.victorysync.com').searchParams;
  const company = (q.get('company') || '').trim().slice(0, 120), day = q.get('audit') || today();
  const fits = /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today() && addDays(day, 7) >= today();
  let result = '';
  if (company && !fits) result = '<p role="alert"><b>That audit isn’t in the last 7 days</b>, so there’s no half-price link for it.</p>';
  else if (company) {
    const token = makeAuditLink(company, day), link = `https://www.victorysync.com/ads-and-calling?audit=${token}#signup`, made = readAuditLink(token)!;
    // The client list shows who has a link and hasn't signed yet. The link works even if this can't be saved.
    const kept = await rememberLink(made).then(() => true, (error) => { console.error('A half-price link could not be added to the client list', error instanceof Error ? error.message : ''); return false; });
    result = `<section><h2>Link for ${esc(company)}</h2><p>Half-price package setup until the end of ${nice(made.until)}, New Jersey time. Click the box, copy it and send it to them.${kept ? ' They’re on your client list as not signed yet.' : ''}</p><textarea readonly rows="4" aria-label="Half-price link">${esc(link)}</textarea></section>`;
  }
  return teamPage('Half-price link', 'link', `<div class="n"><div><h1>Half-price link after an audit</h1><p>It halves the setup fee of Starter, Scale or Domination for 7 days from the audit. Add-ons stay at full price.</p></div>
<form method="get" action="/audit-link"><label>Business name<input name="company" required maxlength="120" value="${esc(company)}"></label><label>Day of the audit<input type="date" name="audit" required max="${today()}" value="${esc(day)}"></label><button>Make the link</button></form>${result}</div>`,
  '.n{max-width:540px;display:grid;gap:24px}form{display:grid;gap:16px}label{display:grid;gap:6px;font-weight:600}input,textarea{font:inherit;padding:12px;border:1px solid #9aa0b5;border-radius:10px;background:#fff;color:inherit;width:100%}textarea{margin-top:12px;font-size:15px;word-break:break-all;user-select:all}button{font:inherit;font-weight:600;padding:14px;border:0;border-radius:999px;background:#6a48f2;color:#fff;cursor:pointer}');
}
