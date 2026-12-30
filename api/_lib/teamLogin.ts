/** Signing in to the team's private pages with a code sent by email. Needs SUPABASE_SECRET_KEY and RESEND_API_KEY.
 *  The browser holds signed cookies. The private folder "sign-ins" counts codes sent and tries, so a code can't be guessed or used twice. */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { brandedEmail, count, mail, put } from './contracts.js';

/** SHA-256 of each address that may sign in, in lower case. This repository is public, so the addresses aren't written here. */
const ALLOWED = ['935eec9ac7602ceb461a68d6057ffeffa0734c739f4791a1179746d9ed990f51'];
const FOLDER = 'sign-ins', TRIES = 5, SENDS_AN_HOUR = 10, CODE_MINUTES = 10, SIGNED_IN_HOURS = 12;
export const SESSION = '__Host-vs_team', PENDING = '__Host-vs_code';
export const PAGES = ['/sign-ups', '/audit-link'];

const sign = (purpose: string, text: string) => createHmac('sha256', process.env.SUPABASE_SECRET_KEY as string).update(`team ${purpose}:${text}`).digest('base64url');
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const cookie = (name: string, value: string, seconds: number) => `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;
export const forget = (name: string) => cookie(name, '', 0);
function read(request: Request, name: string): string {
  const all = (request.headers.get('cookie') || '').split(';').map((c) => c.trim()).filter((c) => c.startsWith(`${name}=`));
  return all.length === 1 ? all[0].slice(name.length + 1) : '';
}
export const ready = () => Boolean(process.env.SUPABASE_SECRET_KEY && process.env.RESEND_API_KEY);

export function signedIn(request: Request): boolean {
  const [until, id, mark, extra] = read(request, SESSION).split('.');
  return Boolean(ready() && until && id && mark && extra === undefined && same(mark, sign('session', `${until}.${id}`)) && Number(until) > Date.now());
}

/** Emails a code when the address may sign in. The answer is the same for any other address, so nobody can find out which one works. */
export async function sendCode(address: string): Promise<{ cookie: string } | 'later'> {
  const id = randomBytes(16).toString('hex'), until = Date.now() + CODE_MINUTES * 60_000, to = address.trim().toLowerCase();
  const code = String(randomInt(0, 1e8)).padStart(8, '0');
  if (ALLOWED.includes(createHash('sha256').update(to).digest('hex'))) {
    const hour = `sent-${new Date().toISOString().slice(0, 13)}`, sent = await count(FOLDER, hour);
    // Two at the same moment want the same place, and only one gets it. So the limit holds.
    if (sent >= SENDS_AN_HOUR || !(await put(`${hour}/${sent + 1}.json`, 'application/json', '{}', FOLDER))) return 'later';
    await mail({ to: [to], subject: 'Your VictorySync client page code', html: brandedEmail({ team: true, title: 'Your sign-in code', preview: 'Use it to open your private client pages.',
      body: [`<span style="font-size:30px;font-weight:600;letter-spacing:.08em">${code.slice(0, 4)} ${code.slice(4)}</span>`, `Enter this code on the page where you asked for it. It works once, for ${CODE_MINUTES} minutes.`, 'If you didn’t ask for it, ignore this email and don’t give the code to anyone.'] }) }, `team-code-${id}`);
  }
  return { cookie: cookie(PENDING, `${until}.${id}.${sign('code', `${until}.${id}.${code}`)}`, CODE_MINUTES * 60) };
}

/** The cookie that keeps them signed in, or why the code didn't work. */
export async function checkCode(request: Request, given: string): Promise<{ cookie: string } | 'wrong' | 'over'> {
  const [until, id, mark, extra] = read(request, PENDING).split('.');
  if (!until || !/^[0-9a-f]{32}$/.test(id || '') || !mark || extra !== undefined || !(Number(until) > Date.now())) return 'over';
  // Every try takes one of five places before the code is looked at.
  let place = 0;
  for (let n = 1; n <= TRIES && !place; n++) if (await put(`tries/${id}-${n}.json`, 'application/json', '{}', FOLDER)) place = n;
  if (!place) return 'over';
  if (!same(mark, sign('code', `${until}.${id}.${given.replace(/\D/g, '')}`))) return place === TRIES ? 'over' : 'wrong';
  if (!(await put(`used/${id}.json`, 'application/json', '{}', FOLDER))) return 'over';
  const session = `${Date.now() + SIGNED_IN_HOURS * 3_600_000}.${randomBytes(12).toString('hex')}`;
  return { cookie: cookie(SESSION, `${session}.${sign('session', session)}`, SIGNED_IN_HOURS * 3600) };
}
