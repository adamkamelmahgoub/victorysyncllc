/** Makes an owner video on the board, one short step at a time, so the page can show real progress. The browser draws and records it for free. */
import { randomBytes } from 'node:crypto';
import { auth, BUCKET, call, sameSite, session, sha, signed, SITE, uploadTo } from './_lib/board.js';
import { check, keyState, write, type About, type Page, type Scene } from './_lib/video-scenes.js';

type Job = { ok: boolean; said?: string; id: string; company: string; status: string; route: string; pages: Page[] | null; scenes: Scene[] | null; step: string; cost: number; file: string | null; spent: number; cap: number; about?: About };
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });

/** Starts the scheduled task on the account right away, when its address and token are set. */
async function wake(id: string): Promise<boolean> {
  const url = process.env.OUTREACH_TASK_URL || '', token = process.env.OUTREACH_TASK_TOKEN || '';
  if (!/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[\w-]+\/fire$/.test(url) || !token) return false;
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'anthropic-version': '2026-10-21', 'Content-Type': 'application/json' }, body: JSON.stringify({ text: `One video waits on the outreach board. Job ${id}.` }), signal: AbortSignal.timeout(9000) }).catch(() => null);
  if (!r?.ok) console.error('Video task', r?.status || 'no answer');
  return Boolean(r?.ok);
}

export async function POST(request: Request): Promise<Response> {
  if (!sameSite(request)) return json({ ok: false, said: 'Open the board on victorysync.com and try again.' }, 403);
  let b: { op?: unknown; id?: unknown; pass?: unknown; size?: unknown };
  try { b = JSON.parse((await request.text()).slice(0, 4000)); } catch { return json({ ok: false }, 400); }
  const pass = /^[0-9a-f]{64}$/.test(String(b?.pass || '')) ? sha(String(b.pass)) : '', op = String(b?.op || ''), id = String(b?.id || '').slice(0, 140), token = pass ? '' : session(request);
  if (!token && !pass) return json({ ok: false, out: true }, 401);
  const ask = (o: string, p: Record<string, unknown> = {}, at = id) => call<Job | null>('outreach_job', { p_session: token, p_pass: pass, p_op: o, p_id: at, p });
  const gone = () => json(pass ? { ok: false, said: 'This pass doesn’t work any more. Make a new one.' } : { ok: false, out: true }, pass ? 403 : 401);
  const show = async (j: Job) => {
    const pages = await Promise.all((j.pages || []).map(async (p) => ({ ad: p.ad, url: p.url, w: p.w, h: p.h, lines: p.lines, src: await signed(p.file) })));
    return json({ ok: true, id: j.id, company: j.company, status: j.status, route: j.route, step: j.step, said: j.said, cost: j.cost, spent: j.spent, cap: j.cap, name: j.about?.n, scenes: j.status === 'drawing' ? j.scenes : null, pages: j.status === 'drawing' ? pages : [], pictures: pages.length });
  };
  try {
    if (op === 'list' || op === 'stop') { const r = await ask(op); return r ? json(r) : gone(); }
    if (op === 'done') { const r = await ask('done'); return r ? json(r) : gone(); }
    if (op === 'place') {
      if (!(Number(b.size) >= 1e5 && Number(b.size) <= 30e6)) return json({ ok: false, said: 'The video came out too big to save.' }, 400);
      const r = await ask('place');
      if (!r?.ok || !r.file) return r ? json(r) : gone();
      const [video, poster] = await Promise.all([uploadTo(`${r.file}.mp4`), uploadTo(`${r.file}.jpg`)]);
      return json({ ok: true, video, poster });
    }
    if (op === 'start') { const r = await ask('start'); return !r ? gone() : r.ok ? show(r) : json(r); }

    const j = await ask('get', { full: 1 });
    if (!j) return gone();
    if (!j.ok || !j.about) return json(j);
    if (op === 'get') {
      // Scenes that Claude wrote through the account pass the same check before they are drawn.
      if (j.status === 'drawing') { const wrong = check(j.scenes, j.about, j.pages || []); if (wrong) { const f = await ask('save', { status: 'waiting', said: `The scenes didn’t pass the check: ${wrong}` }); return f ? show(f) : gone(); } }
      return show(j);
    }
    if (op === 'key') return json({ ok: true, key: await keyState() });
    if (op === 'pictures') {
      if (j.pages) return show(j);
      const key = randomBytes(6).toString('hex');
      const { pictures } = await import('./_lib/video-pictures.js');
      const { pages, missed } = await pictures(j.about, async (n, jpg) => {
        const file = `pages-${j.id}-${key}-${n}.jpg`;
        const r = await fetch(`${SITE}/storage/v1/object/${BUCKET}/${file}`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'image/jpeg' }, body: jpg as BodyInit, signal: AbortSignal.timeout(15_000) });
        if (!r.ok) throw new Error(`picture ${r.status}`);
        return file;
      });
      // No picture at all is usually a slow moment, so the first time it asks for another try. The second time the video goes on with words only.
      if (!pages.length && !j.step.startsWith('Missed')) { await ask('save', { step: `Missed: ${missed}` }); return json({ ok: false, again: true, said: 'Their website didn’t open. Press Try again.' }); }
      const r = await ask('save', { pages, step: missed ? `Missed: ${missed}` : '', status: j.route === 'account' ? 'waiting' : 'writing' });
      return r ? show(r) : gone();
    }
    if (op === 'write' && token) {
      if (j.status !== 'writing') return show(j);
      const got = j.spent + 0.3 > j.cap ? { scenes: null, cost: 0, out: `This month’s $${j.cap} for the API is used up.` } : await write(j.about, j.pages || []);
      if (got.scenes) { const r = await ask('save', { scenes: got.scenes, status: 'drawing', cost: got.cost, said: '' }); return r ? show(r) : gone(); }
      if (!('out' in got) || !got.out) {
        // When a page shows that the script is wrong, this video ends here, so the next press takes new pictures instead of asking again about the old ones.
        const said = ('said' in got && got.said) || 'Press Try again.', over = said.startsWith('Don’t send');
        await ask('save', { cost: got.cost, said, ...(over ? { status: 'failed' } : {}) });
        return json({ ok: false, again: true, said });
      }
      const told = await wake(j.id), r = await ask('save', { status: 'waiting', route: 'account', cost: got.cost, said: `${got.out} Claude on your account ${told ? 'is starting on it now.' : 'takes it at its next run.'}` });
      return r ? show(r) : gone();
    }
    return json({ ok: false }, 400);
  } catch (error) {
    console.error('Outreach video', op, error instanceof Error ? error.message : '');
    return json({ ok: false, again: true, said: op === 'pictures' ? 'Their website couldn’t be opened. Press Try again.' : 'That didn’t work. Press Try again.' }, 502);
  }
}
