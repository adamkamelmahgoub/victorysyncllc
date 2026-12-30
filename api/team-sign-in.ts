/** Where the team's private pages send their sign-in forms. Asks for a code, checks it, and signs out. */
import { signInPage } from './_lib/team.js';
import { checkCode, forget, PAGES, PENDING, ready, sendCode, SESSION } from './_lib/teamLogin.js';

const go = (to: string, cookies: string[] = []) => { const headers = new Headers({ Location: to, 'Cache-Control': 'no-store' }); cookies.forEach((c) => headers.append('Set-Cookie', c)); return new Response(null, { status: 303, headers }); };

export const GET = () => go(PAGES[0]);

export async function POST(request: Request): Promise<Response> {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host'), origin = request.headers.get('origin') || '', from = request.headers.get('sec-fetch-site');
  if (!host || !(from ? from === 'same-origin' : URL.canParse(origin) && new URL(origin).host === host)) return new Response('Open the page on victorysync.com and try again.', { status: 403 });
  const form = new URLSearchParams((await request.text()).slice(0, 2000)), step = form.get('step');
  const next = PAGES.includes(form.get('next') || '') ? form.get('next') as string : PAGES[0];
  if (step === 'out') return go(next, [forget(SESSION), forget(PENDING)]);
  if (!ready()) return signInPage(next, 'email', 'This page is not set up yet.', 503);
  try {
    if (step === 'email') {
      const sent = await sendCode(form.get('email') || '');
      if (sent === 'later') return signInPage(next, 'email', 'Too many codes were asked for. Try again in an hour.', 429);
      return signInPage(next, 'code', '', 200, [sent.cookie]);
    }
    if (step === 'code') {
      const result = await checkCode(request, form.get('code') || '');
      if (result === 'wrong') return signInPage(next, 'code', 'That code isn’t right. Check the newest email and try again.', 401);
      if (result === 'over') return signInPage(next, 'email', 'That code no longer works. Ask for a new one.', 401, [forget(PENDING)]);
      return go(next, [result.cookie, forget(PENDING)]);
    }
  } catch (error) {
    console.error('Team sign-in', step, error instanceof Error ? error.message : '');
    return signInPage(next, step === 'code' ? 'code' : 'email', step === 'code' ? 'We couldn’t check the code. Try again in a minute.' : 'We couldn’t send the code. Try again in a minute.', 502);
  }
  return go(next);
}
