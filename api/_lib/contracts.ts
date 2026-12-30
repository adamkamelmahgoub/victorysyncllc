/** The private folder for signed contracts in the VictorySync Supabase project, and the email that carries them. */
const STORE = 'https://edsyhtlaqwiicxlzorca.supabase.co/storage/v1/object';
const TEAM = 'info@victorysync.com';
const auth = () => { const key = process.env.SUPABASE_SECRET_KEY || ''; return { apikey: key, Authorization: `Bearer ${key}` }; };

/** Saves a contract and never replaces one. False means that a file with this name is already there. */
export async function saveContract(file: string, html: string): Promise<boolean> {
  const r = await fetch(`${STORE}/signed-contracts/${file}`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'text/html; charset=utf-8', 'x-upsert': 'false' }, body: html, signal: AbortSignal.timeout(9000) });
  if (r.ok) return true;
  const why = await r.text();
  if (r.status === 409 || /duplicate|already exists/i.test(why)) return false;
  throw new Error(`storage ${r.status}`);
}
export async function readContract(file: string): Promise<string> {
  const r = await fetch(`${STORE}/authenticated/signed-contracts/${file}`, { headers: auth(), signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`storage ${r.status}`);
  return r.text();
}
/** Goes to the client, with a hidden copy to the team. The same `once` within a day sends one email, not two. */
export async function mailContract(to: string, subject: string, html: string, contract: string, once: string): Promise<void> {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': once }, signal: AbortSignal.timeout(9000), body: JSON.stringify({
    from: `Victory Sync <${TEAM}>`, to: [to], bcc: [TEAM], reply_to: TEAM, subject, html,
    attachments: [{ filename: 'Victory Sync agreement.html', content: Buffer.from(contract).toString('base64') }] }) });
  if (!r.ok) throw new Error(`email ${r.status}`);
}
