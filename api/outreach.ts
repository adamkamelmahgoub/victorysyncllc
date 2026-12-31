/** /outreach: the private outreach board. One address signs in with a code sent by email. The database holds who may, and checks every change. */
import { waitUntil } from '@vercel/functions';
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { SESSION, SITE, call, read, sameSite, session, sha, signed, uploadTo } from './_lib/board.js';
import { brandedEmail, mail } from './_lib/contracts.js';
import { esc } from './_lib/team.js';

const PENDING = '__Host-vs_board_code', KINDS = ['video/mp4', 'video/webm', 'video/quicktime'];
const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  // Lets the video maker's voice use more than one processor core.
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless',
  'Content-Security-Policy': `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${SITE}; media-src 'self' blob: ${SITE}; connect-src 'self' blob: ${SITE}; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'` };
const ready = () => Boolean(process.env.SUPABASE_SECRET_KEY && process.env.RESEND_API_KEY);
const seal = (t: string) => createHmac('sha256', process.env.SUPABASE_SECRET_KEY as string).update(`outreach board:${t}`).digest('hex');
const cookie = (name: string, value: string, seconds: number) => `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;

function answer(body: string | null, status = 200, cookies: string[] = [], more: Record<string, string> = {}): Response {
  const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8', ...HEADERS, ...more });
  cookies.forEach((c) => headers.append('Set-Cookie', c));
  return new Response(body, { status, headers });
}
const json = (x: unknown, status = 200, cookies: string[] = []) => answer(JSON.stringify(x), status, cookies, { 'Content-Type': 'application/json; charset=utf-8' });
const top = (title: string) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><link rel="icon" type="image/png" sizes="32x32" href="/vs_favicon_32.png"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="stylesheet" href="/outreach-app/app.css"></head>`;

function door(step: 'email' | 'code', problem = '', status = 200, cookies: string[] = []): Response {
  const no = problem ? `<p class="warnbox" role="alert">${esc(problem)}</p>` : '', field = `<input type="hidden" name="do" value="${step}">`;
  return answer(`${top('Sign in | VictorySync')}<body><main class="door glass"><div class="brand"><img src="/outreach-app/logo.webp" alt="" width="360" height="271">VictorySync</div>${step === 'email'
    ? `<h1>Sign in</h1><p class="dim">Type your email and we’ll send you a code.</p>${no}<form class="form" method="post" action="/outreach">${field}<div class="field"><label for="e">Email</label><input id="e" type="email" name="email" required maxlength="200" autocomplete="email" autofocus></div><button class="btn go">Email me a code</button></form>`
    : `<h1>Enter your code</h1><p class="dim">If that address can open the board, an 8-digit code is on its way. It works for 10 minutes.</p>${no}<form class="form" method="post" action="/outreach">${field}<div class="field"><label for="c">Code from the email</label><input id="c" name="code" required maxlength="12" inputmode="numeric" autocomplete="one-time-code" autofocus></div><button class="btn go">Sign in</button></form><p class="small dim">No email after a minute? <a href="/outreach">Ask for a new code</a>.</p>`}</main></body></html>`, status, cookies);
}
const page = (data: unknown) => `${top('VictorySync outreach')}<body><div id="app"><p class="empty">Loading the board</p></div><script type="application/json" id="data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script><script type="module" src="/outreach-app/make.js"></script><script src="/outreach?app=1" defer></script></body></html>`;

const loader = (said = '', status = 200) => answer(`${top('Fill the board | VictorySync')}<body><main class="door glass"><div class="brand"><img src="/outreach-app/logo.webp" alt="" width="360" height="271">VictorySync</div><h1>Fill the board</h1><p class="dim">Pick the board file. It replaces the lists and keeps everything people marked.</p>${said ? `<p class="warnbox" role="alert">${esc(said)}</p>` : ''}<form class="form" method="post" action="/outreach" enctype="multipart/form-data"><div class="field"><label for="f">Board file</label><input id="f" type="file" name="board" accept="application/json" required></div><button class="btn go">Fill the board</button></form></main></body></html>`, status);

// The page for a one-time pass, which a scheduled task makes in the database. It shows nothing from the board.
const adding = () => answer(`${top('Add one video | VictorySync')}<body><main class="door glass"><div class="brand"><img src="/outreach-app/logo.webp" alt="" width="360" height="271">VictorySync</div><h1>Add one video</h1><p class="dim" id="said" role="status">Pick the MP4 this pass was made for. A pass works once, for 10 minutes.</p><div class="form"><div class="field"><label for="f">Video</label><input id="f" type="file" accept="video/mp4"></div></div></main><script src="/outreach-app/add.js" defer></script></body></html>`);
// The same for a pass that belongs to one generated video: this page draws it from its scenes and saves it, with no file to pick.
const making = () => answer(`${top('Make one video | VictorySync')}<body><main class="door glass"><div class="brand"><img src="/outreach-app/logo.webp" alt="" width="360" height="271">VictorySync</div><h1>Make one video</h1><p class="dim" id="solo" role="status">Starting</p></main><script type="module" src="/outreach-app/make.js"></script></body></html>`);

async function video(token: string, url: URL): Promise<Response> {
  const id = (url.searchParams.get('video') || '').slice(0, 140), file = await call<string | null>('outreach_video', { p_session: token, p_company: id });
  if (!file || !/^[a-z0-9-]{1,120}$/.test(file)) return answer('Not found', 404);
  const name = `${file}.${url.searchParams.get('poster') ? 'jpg' : 'mp4'}`;
  const at = await signed(name);
  return answer(null, 302, [], { Location: `${at}${url.searchParams.get('download') ? `&download=${encodeURIComponent(name)}` : ''}` });
}

export async function GET(request: Request): Promise<Response> {
  if (!ready()) return door('email', 'This page is not set up yet.', 503);
  const token = session(request), url = new URL(request.url, 'https://www.victorysync.com');
  if (url.searchParams.has('add')) return adding();
  if (url.searchParams.has('make')) return making();
  try {
    if (url.searchParams.has('video')) return token ? await video(token, url) : answer('Sign in first', 401);
    if (!token) return url.searchParams.has('app') ? answer('', 401) : door('email', '', 401);
    if (url.searchParams.has('app')) { const script = await call<string | null>('outreach_app', { p_session: token }); return answer(script || '', script ? 200 : 401, [], { 'Content-Type': 'text/javascript; charset=utf-8' }); }
    const board = await call<Record<string, unknown> | null>('outreach_read', { p_session: token });
    if (!board) return door('email', '', 401, [cookie(SESSION, '', 0)]);
    return url.searchParams.has('fill') || !(board.companies as unknown[]).length ? loader() : answer(page(board));
  } catch (error) {
    console.error('Outreach board', error instanceof Error ? error.message : '');
    return answer(`${top('VictorySync outreach')}<body><main class="door glass"><h1>The board couldn’t load</h1><p class="dim">Your data is safe. <a href="/outreach">Try again</a> in a minute.</p></main></body></html>`, 502);
  }
}

async function fill(request: Request): Promise<Response> {
  const token = session(request);
  if (!token) return door('email', '', 401);
  let file: unknown;
  try { const f = (await request.formData()).get('board'); file = typeof f === 'string' || !f || f.size > 4e6 ? null : JSON.parse(await f.text()); } catch { file = null; }
  if (!file) return loader('That file can’t be read. Pick the board file.', 400);
  const r = await call<{ ok: boolean } | null>('outreach_load', { p_session: token, p: file });
  if (!r) return door('email', '', 401, [cookie(SESSION, '', 0)]);
  return r.ok ? answer(null, 303, [], { Location: '/outreach' }) : loader('That isn’t a board file.', 400);
}

type Change = { type?: unknown; ref?: unknown; data?: Record<string, unknown> };
async function places(file: string): Promise<Response> {
  const [mp4, jpg] = await Promise.all([uploadTo(`${file}.mp4`), uploadTo(`${file}.jpg`)]);
  return json({ ok: true, file, video: mp4, poster: jpg });
}
// One video with a one-time pass and no sign-in. The database decides which company it is for, and checks the file before it counts.
async function withPass(b: Change): Promise<Response> {
  const pass = String(b.data?.pass || ''), size = Number(b.data?.size), no = () => json({ ok: false, said: 'This pass doesn’t work. Each one works once, for 10 minutes. Make a new one.' }, 403);
  if (!/^[0-9a-f]{64}$/.test(pass)) return no();
  if (b.type === 'pass_done') return await call<boolean>('outreach_pass_done', { p_hash: sha(pass) }) ? json({ ok: true }) : no();
  if (!(size >= 1e5 && size <= 30e6) || b.data?.kind !== 'video/mp4') return json({ ok: false, said: 'Only an MP4 up to 30 MB.' }, 400);
  const file = await call<string | null>('outreach_pass_use', { p_hash: sha(pass) });
  return file ? places(file) : no();
}

async function change(request: Request): Promise<Response> {
  const token = session(request);
  let b: Change;
  try { b = JSON.parse((await request.text()).slice(0, 12000)); } catch { return json({ ok: false, said: 'That can’t be saved. Try again.' }, 400); }
  if (b?.type === 'pass' || b?.type === 'pass_done') return withPass(b);
  if (!token) return json({ ok: false, out: true }, 401);
  const type = String(b.type || ''), ref = String(b.ref || '');
  const r = await call<{ ok: boolean } | null>('outreach_act', { p_session: token, p_type: type, p_ref: ref, p: b.data && typeof b.data === 'object' ? b.data : {} });
  if (!r) return json({ ok: false, out: true }, 401, [cookie(SESSION, '', 0)]);
  if (type === 'sign_out') return json(r, 200, [cookie(SESSION, '', 0)]);
  if (type !== 'upload' || !r.ok) return json(r);
  if (!(Number(b.data?.size) > 0 && Number(b.data?.size) <= 50e6) || !KINDS.includes(String(b.data?.kind))) return json({ ok: false });
  return places(`${ref.slice(0, 60)}-${Date.now().toString(36)}`);
}

export async function POST(request: Request): Promise<Response> {
  if (!sameSite(request)) return new Response('Open the board on victorysync.com and try again.', { status: 403 });
  if (!ready()) return door('email', 'This page is not set up yet.', 503);
  const app = (request.headers.get('content-type') || '').startsWith('application/json');
  let what = '';
  try {
    if (app) return await change(request);
    if ((request.headers.get('content-type') || '').startsWith('multipart/form-data')) return await fill(request);
    const form = Object.fromEntries(new URLSearchParams((await request.text()).slice(0, 4000)));
    what = form.do || '';
    if (what === 'email') {
      const to = (form.email || '').trim().toLowerCase().slice(0, 200), id = randomBytes(16).toString('hex'), code = String(randomInt(0, 1e8)).padStart(8, '0');
      const ip = seal(`ip ${(request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim()}`).slice(0, 24);
      // Sent after the page answers, so nobody can tell from the wait whether an address may sign in.
      if (await call<boolean>('outreach_code_new', { p_email: to, p_id: id, p_hash: seal(`${id} ${code}`), p_ip: ip })) waitUntil(mail({ to: [to], subject: 'Your outreach board code', html: brandedEmail({ team: true, title: 'Your sign-in code', preview: 'Use it to open the outreach board.',
        body: [`<span style="font-size:30px;font-weight:600;letter-spacing:.08em">${code.slice(0, 4)} ${code.slice(4)}</span>`, 'Enter this code on the page where you asked for it. It works once, for 10 minutes.', 'If you didn’t ask for it, ignore this email and don’t give the code to anyone.'] }) }, `board-code-${id}`).catch((e) => console.error('Board code', e instanceof Error ? e.message : '')));
      return door('code', '', 200, [cookie(PENDING, id, 600)]);
    }
    if (what === 'code') {
      const id = read(request, PENDING), token = randomBytes(32).toString('base64url');
      const result = /^[0-9a-f]{32}$/.test(id) ? await call<string>('outreach_code_use', { p_id: id, p_hash: seal(`${id} ${(form.code || '').replace(/\D/g, '')}`), p_session: sha(token) }) : 'over';
      if (result === 'wrong') return door('code', 'That code isn’t right. Check the newest email and try again.', 401);
      if (result !== 'ok') return door('email', 'That code no longer works. Ask for a new one.', 401, [cookie(PENDING, '', 0)]);
      return answer(null, 303, [cookie(SESSION, token, 30 * 86400), cookie(PENDING, '', 0)], { Location: '/outreach' });
    }
    return door('email');
  } catch (error) {
    console.error('Outreach board', what, error instanceof Error ? error.message : '');
    return app ? json({ ok: false, said: 'That wasn’t saved. Try again in a minute.' }, 502) : door(what === 'code' ? 'code' : 'email', 'Something went wrong on our side. Try again in a minute.', 502);
  }
}
