/** The private folder for signed contracts in the VictorySync Supabase project, and the branded email that carries them. */
import type { AuditLink } from './auditLink.js';
import type { Who } from './who.js';
import { contractPDF } from './pdf.js';
const STORE = 'https://edsyhtlaqwiicxlzorca.supabase.co/storage/v1/object';
export const TEAM = 'info@victorysync.com';
const auth = () => { const key = process.env.SUPABASE_SECRET_KEY || ''; return { apikey: key, Authorization: `Bearer ${key}` }; };

/** Saves a file, and replaces one only when asked to. False means that a file with this name is already there. */
export async function put(file: string, type: string, body: string | Buffer, folder = 'signed-contracts', replace = false): Promise<boolean> {
  const r = await fetch(`${STORE}/${folder}/${file}`, { method: 'POST', headers: { ...auth(), 'Content-Type': type, 'x-upsert': String(replace) }, body: body as BodyInit, signal: AbortSignal.timeout(9000) });
  if (r.ok) return true;
  const why = await r.text();
  if (r.status === 409 || /duplicate|already exists/i.test(why)) return false;
  throw new Error(`storage ${r.status}`);
}
/** Saves the contract as the PDF the client gets, and as the text it was made from, which the final copy is built on. */
export async function saveContract(file: string, html: string, pdf: Buffer): Promise<boolean> {
  const fresh = await put(file, 'text/html; charset=utf-8', html);
  await put(file.replace(/\.html$/, '.pdf'), 'application/pdf', pdf);
  return fresh;
}
export async function readContract(file: string, folder = 'signed-contracts'): Promise<string> {
  const r = await fetch(`${STORE}/authenticated/${folder}/${file}`, { headers: auth(), signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`storage ${r.status}`);
  return r.text();
}
/** A saved PDF, or null when there is none. */
export async function readFile(file: string): Promise<Buffer | null> {
  const r = await fetch(`${STORE}/authenticated/signed-contracts/${file}`, { headers: auth(), signal: AbortSignal.timeout(9000) });
  if (r.ok) return Buffer.from(await r.arrayBuffer());
  if (r.status === 404 || /not.?found/i.test(await r.text())) return null;
  throw new Error(`storage ${r.status}`);
}
/** How many files a folder inside a private folder holds, up to 100. */
export const count = async (folder: string, inside: string) => (await names(folder, inside, 100)).length;
async function names(folder: string, prefix = '', limit = 1000, column = 'name'): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += limit) {
    const r = await fetch(`${STORE}/list/${folder}`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, limit, offset, sortBy: { column, order: 'desc' } }), signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error(`storage ${r.status}`);
    const page = await r.json() as { name: string }[];
    out.push(...page.map((f) => f.name));
    if (page.length < limit || limit < 1000) return out;
  }
}
export const listContracts = async () => (await names('signed-contracts')).filter((n) => n.endsWith('.html'));

/** Half-price links the team made, so the client list can show who hasn't signed yet. Each file's name holds the business and the last day. */
export async function rememberLink(l: AuditLink): Promise<void> {
  await put(`${l.until}_${Buffer.from(l.company).toString('base64url')}.json`, 'application/json', JSON.stringify(l), 'half-price-links');
}
export const listLinks = async (): Promise<AuditLink[]> => (await names('half-price-links')).flatMap((n) => { const m = n.match(/^(\d{4}-\d{2}-\d{2})_([\w-]+)\.json$/); return m ? [{ until: m[1], company: Buffer.from(m[2], 'base64url').toString() }] : []; });
/** People who filled in their details and went on to the contract. One file for each visit, and going back replaces it. */
export type Draft = { at: string; who: Who; order: Record<string, unknown>; link: string };
const DRAFTS = 'unfinished-sign-ups';
export async function saveDraft(id: string, draft: Draft): Promise<void> { await put(`${id}.json`, 'application/json', JSON.stringify(draft), DRAFTS, true); }
/** The newest 300. */
export async function listDrafts(): Promise<Draft[]> {
  const files = (await names(DRAFTS, '', 300, 'updated_at')).filter((n) => n.endsWith('.json')), out: Draft[] = [];
  for (let i = 0; i < files.length; i += 30) out.push(...await Promise.all(files.slice(i, i + 30).map(async (f) => JSON.parse(await readContract(f, DRAFTS)) as Draft)));
  return out;
}
/** Which emails about unfinished sign ups went out, as `person_2026-12-30`. */
export const listTold = async (): Promise<string[]> => (await names(DRAFTS, 'told', 1000)).map((n) => n.replace(/\.json$/, ''));
export const rememberTold = (name: string) => put(`told/${name}.json`, 'application/json', '{}', DRAFTS);
export { contractPDF };

const FONT = "'Mona Sans',-apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif";
/** The website's look, built from tables and inline styles because mail apps drop everything else. Every value must already be escaped. */
export function brandedEmail(o: { title: string; preview: string; body: string[]; rows?: [string, string][]; team?: boolean }): string {
  const p = (t: string) => `<p style="margin:0 0 16px;font:400 16px/1.55 ${FONT};color:#0A0F1E">${t}</p>`;
  const rows = (o.rows || []).map(([a, b]) => `<tr><td style="padding:13px 0;border-top:1px solid #D5D8E3;font:400 15px/1.4 ${FONT};color:#565D74">${a}</td><td align="right" style="padding:13px 0;border-top:1px solid #D5D8E3;font:600 15px/1.4 ${FONT};color:#0A0F1E">${b}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${o.title}</title></head>
<body style="margin:0;padding:0;background:#E4E6EE"><div style="display:none;max-height:0;overflow:hidden">${o.preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#E4E6EE"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="max-width:600px;border-radius:24px;overflow:hidden;background:#FFFFFF">
<tr><td style="padding:24px 32px"><a href="https://www.victorysync.com/" style="text-decoration:none;color:#0A0F1E"><img src="https://www.victorysync.com/vs-logo-email.png" width="40" height="30" alt="" style="vertical-align:middle;border:0"><span style="font:600 20px/30px ${FONT};letter-spacing:-.03em;color:#0A0F1E;vertical-align:middle;padding-left:10px">VictorySync</span></a></td></tr>
<tr><td bgcolor="#0A0F1E" style="padding:40px 32px;background:#0A0F1E;border-bottom:4px solid #6A48F2"><h1 style="margin:0;font:600 32px/1.12 ${FONT};letter-spacing:-.04em;color:#FFFFFF">${o.title}</h1></td></tr>
<tr><td style="padding:32px 32px 16px">${o.body.map(p).join('')}${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border-bottom:1px solid #D5D8E3">${rows}</table>` : ''}${o.team ? '' : p('Questions? Reply to this email or call us at <a href="tel:+17323286846" style="color:#5230D6">(732) 328-6846</a>.')}</td></tr>
<tr><td bgcolor="#F5F6F9" style="padding:22px 32px;background:#F5F6F9;font:400 13px/1.5 ${FONT};color:#565D74">Victory Sync LLC, 11 Brookside Road, Millstone Township, NJ 08510<br><a href="https://www.victorysync.com/" style="color:#5230D6">victorysync.com</a></td></tr>
</table></td></tr></table></body></html>`;
}

/** Goes to the client, with a hidden copy to the team. The same `once` within a day sends one email, not two. */
export async function mailContract(to: string, subject: string, html: string, pdf: Buffer, name: string, once: string): Promise<void> {
  await mail({ to: [to], bcc: [TEAM], subject, html, attachments: [{ filename: name, content: pdf.toString('base64') }] }, once);
}
export async function mail(message: Record<string, unknown>, once: string): Promise<void> {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': once }, signal: AbortSignal.timeout(9000),
    body: JSON.stringify({ from: `Victory Sync <${TEAM}>`, reply_to: TEAM, ...message }) });
  if (!r.ok) throw new Error(`email ${r.status}`);
}
