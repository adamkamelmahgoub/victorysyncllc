// The Generate video button: runs each step, shows where it is, and can pick a job up again after a reload.
const film = () => import('./draw.js');

const API = '/api/outreach-video', jobs = new Map(), line = [];
const STEPS = [['pictures', 'Take pictures of their website'], ['writing', 'Claude plans the scenes'], ['voice', 'Load the voice'], ['saying', 'Record the voiceover'], ['drawing', 'Draw the video'], ['saving', 'Save it to the board']];
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const solo = document.getElementById('solo');
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
let busy = null, onDone = () => {}, onOut = () => {}, name = (id) => id, worker, asks = new Map(), count = 0, money = null;

async function ask(op, id, more = {}, pass) {
  let r; try { r = await (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, id, ...(pass ? { pass } : {}), ...more }) })).json(); } catch { throw new Error('No connection. Press Try again.'); }
  if (r.out) { onOut(); throw new Error('Sign in again first.'); }
  if ('spent' in r) money = { spent: Number(r.spent), cap: Number(r.cap) };
  if (!r.ok) throw new Error(r.said || 'That didn’t work. Press Try again.');
  return r;
}
function speak(message, onLoad, onPart) {
  if (!worker) { worker = new Worker('/outreach-app/voice.js', { type: 'module' });
    worker.onmessage = ({ data }) => { if ('load' in data) return asks.forEach((a) => a.onLoad?.(data.load)); const a = asks.get(data.n); if (!a) return; if ('part' in data) return a.onPart?.(data.part, data.of); asks.delete(data.n); data.error ? a.no(new Error(data.error)) : a.yes(data); };
    worker.onerror = () => { asks.forEach((a) => a.no(new Error('voice'))); asks.clear(); worker = null; }; }
  return new Promise((yes, no) => { const n = ++count; asks.set(n, { yes, no, onLoad, onPart }); worker.postMessage({ n, ...message }); });
}

function set(j, more) { Object.assign(j, more); paint(j.company); }
async function run(company, pass) {
  const j = jobs.get(company) || { company }; jobs.set(company, j); busy = company; j.stop = false;
  // A second press starts a new turn, so an older one that wakes up later stops by itself.
  const turn = j.turn = (j.turn || 0) + 1, mine = () => j.turn === turn;
  set(j, { state: 'on', step: 'pictures', part: null, said: '' });
  const quit = () => { if (j.stop || !mine()) throw new Error('stopped'); };
  try {
    if (!(await (await film()).able()).video) throw new Error('This browser can’t record video. Use Chrome or Edge on a computer.');
    let r = await ask(pass ? 'get' : 'start', pass ? '' : company, {}, pass); j.id = r.id;
    // The first time, the voice is a download of about 110 MB, so it starts while Claude works.
    if (r.status !== 'waiting') speak({}, (p) => { j.loaded = p; if (j.step === 'voice') set(j, { part: p }); }).then(() => { j.loaded = 1; }, () => {});
    if (r.status === 'pictures') { r = await ask('pictures', r.id, {}, pass); quit(); }
    set(j, { pictures: r.pictures, step: 'writing' });
    if (r.status === 'writing' && !pass) { r = await ask('write', r.id); quit(); }
    if (pass && r.status === 'waiting') j.key = (await ask('key', r.id, {}, pass).catch(() => null))?.key;
    while (r.status === 'waiting') { set(j, { state: 'wait', said: r.said || r.step || 'Claude on your account takes this one at its next run.' }); await nap(pass ? 5000 : 15000); quit(); r = await ask('get', r.id, {}, pass); }
    if (r.status === 'done') { set(j, { state: 'done' }); return finish(j, null, pass); }
    if (r.status !== 'drawing') throw new Error(r.said || 'This one was stopped. Press Try again.');
    set(j, { state: 'on', step: 'voice', part: j.loaded ?? 0, said: '' });
    const scenes = r.scenes; let voice;
    try { await speak({}, (p) => set(j, { part: p })); quit(); voice = await speak({ say: scenes.map((s) => s.say) }, null, (i, n) => set(j, { step: 'saying', part: i / n, note: n > 1 ? `${i + 1} of ${n}` : '' })); quit(); }
    catch (e) { if (e.message === 'stopped') throw e; console.error('Voice', e.message); throw new Error('The voice couldn’t load. Check the connection and press Try again. It costs nothing more.'); }
    const pages = await Promise.all(r.pages.map(async (p) => ({ ...p, image: await createImageBitmap(await (await fetch(p.src)).blob()) })));
    set(j, { step: 'drawing', part: 0, note: '' });
    const made = await (await film()).make({ scenes, pages, voice, onStep: (part) => set(j, { part }), stopped: () => j.stop || !mine() });
    set(j, { step: 'saving', part: null });
    const at = await ask('place', r.id, { size: made.video.size }, pass), put = async (u, b, k) => { if (!(await fetch(u, { method: 'PUT', headers: { 'Content-Type': k, 'x-upsert': 'true' }, body: b })).ok) throw new Error('The video wasn’t saved. Press Try again. It costs nothing more.'); };
    await put(at.video, made.video, 'video/mp4'); if (made.poster) await put(at.poster, made.poster, 'image/jpeg');
    const end = await ask('done', r.id, {}, pass);
    set(j, { state: 'done', cost: r.cost, seconds: Math.round(made.seconds) }); finish(j, end.entry, pass);
  } catch (e) {
    if (!mine()) return;
    // Another window may have finished the same video first.
    if (j.id && e.message !== 'stopped' && (await ask('get', j.id, {}, pass).catch(() => null))?.status === 'done') { set(j, { state: 'done' }); finish(j, null, pass); }
    else set(j, e.message === 'stopped' ? { state: 'off', said: '' } : { state: 'bad', said: e.message }); }
  finally { if (mine() && busy === company) busy = null; if (!pass && line.length) run(line.shift()); }
}
function finish(j, entry, pass) { if (!pass) onDone(j.company, entry, `Video ready for ${name(j.company)}. Watch it before you send it.`); }

function start(company) {
  const j = jobs.get(company); if (j && ['on', 'wait', 'line'].includes(j.state)) return;
  if (busy && jobs.get(busy)?.state === 'on') { line.push(company); jobs.set(company, { company }); return set(jobs.get(company), { state: 'line' }); }
  run(company);
}
async function stop(company) { const j = jobs.get(company); if (!j) return; j.stop = true; const i = line.indexOf(company); if (i >= 0) line.splice(i, 1); if (j.id) ask('stop', j.id).catch(() => {}); set(j, { state: 'off' }); }

const ring = (p) => `<span class="mk-bar"${p === null ? ' data-roll' : ''} role="progressbar" aria-valuemin="0" aria-valuemax="100"${p === null ? '' : ` aria-valuenow="${Math.round(p * 100)}"`}><i style="width:${p === null ? 35 : Math.round(p * 100)}%"></i></span>`;
function inside(company, has) {
  const j = jobs.get(company) || { state: 'off' }, go = (t) => `<button class="btn ${has ? 'sm' : 'go'}" data-make="${esc(company)}">${t}</button>`;
  const cost = money && money.spent > 0 ? `<p class="small dim">API this month: $${money.spent.toFixed(2)} of $${money.cap}.</p>` : '';
  if (j.state === 'off') return `<div class="act" style="margin:0">${go(has ? 'Generate one with a voiceover' : 'Generate video')}</div><p class="small dim">Claude plans it from the script and their real pages, and a voice reads it.${has ? ' The video you have stays until the new one is ready.' : ''}</p>${cost}`;
  if (j.state === 'line') return `<p><b>In line.</b> It starts when the one before it is ready.</p><div class="act"><button class="btn sm" data-make-stop="${esc(company)}">Take it out</button></div>`;
  if (j.state === 'done') return `<p><b>The new video is ready.</b> Watch it once before you send it.${j.cost ? ` It cost $${Number(j.cost).toFixed(2)}.` : ''}</p><div class="act">${go('Make another')}</div>${cost}`;
  const at = STEPS.findIndex((s) => s[0] === j.step);
  return `<ol class="mk">${STEPS.map(([, t], i) => `<li data-at="${i < at ? 'past' : i === at ? j.state : 'next'}"><span>${t}${i === at && j.note ? `, ${esc(j.note)}` : ''}${i === at && j.state === 'on' && j.part ? ` ${Math.round(j.part * 100)}%` : ''}</span>${i === at && j.state === 'on' ? ring(j.part) : ''}</li>`).join('')}</ol>
  ${j.state === 'wait' ? `<p class="warnbox">${esc(j.said)}</p><p class="small dim">You can close this page. Open it again later and the video finishes here.</p>` : j.state === 'bad' ? `<p class="warnbox" role="alert">${esc(j.said)}</p>` : '<p class="small dim">Keep this page open. You can look at other parts of the board meanwhile.</p>'}
  <div class="act">${j.state === 'bad' ? `<button class="btn go" data-make="${esc(company)}">Try again</button>` : ''}<button class="btn sm" data-make-stop="${esc(company)}">Stop</button></div>${cost}`;
}
function paint(company) {
  document.querySelectorAll('[data-makebox]').forEach((el) => { if (el.dataset.makebox === company) el.innerHTML = inside(company, el.dataset.has === '1'); });
  if (solo) return; let d = document.getElementById('mkdock'); const j = jobs.get(company);
  const shown = [...document.querySelectorAll('[data-makebox]')].some((el) => el.dataset.makebox === company);
  if (!d) { d = document.createElement('button'); d.id = 'mkdock'; d.className = 'mk-dock'; document.body.append(d); }
  d.hidden = shown || j?.state !== 'on'; d.dataset.co = company; const s = STEPS.find((q) => q[0] === j?.step);
  d.innerHTML = s ? `<b>${esc(name(company))}</b><span>${s[1]}${j.part ? ` ${Math.round(j.part * 100)}%` : ''}</span>` : '';
}

window.VSMake = {
  box: (company, has) => `<div class="makebox" data-makebox="${esc(company)}" data-has="${has ? 1 : 0}">${inside(company, has)}</div>`,
  start, stop, repaint: () => { if (busy) paint(busy); }, state: (c) => jobs.get(c)?.state,
  setup(o) { onDone = o.onDone; onOut = o.onOut; name = o.name; ask('list', '').then((r) => { for (const x of r.jobs) if (!jobs.has(x.company)) { if (['waiting', 'drawing'].includes(x.status)) run(x.company); } }).catch(() => {}); },
};
addEventListener('beforeunload', (e) => { if (busy && jobs.get(busy)?.state === 'on') e.preventDefault(); });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-make],[data-make-stop]'); if (!b) return; e.preventDefault(); if (b.dataset.make) start(b.dataset.make); else stop(b.dataset.makeStop); });

// A scheduled task opens /outreach?make#<pass>. The pass belongs to one video. The page draws and saves it, and shows its progress in words.
if (solo) {
  const pass = location.hash.slice(1); addEventListener('hashchange', () => location.reload());
  if (!/^[0-9a-f]{64}$/.test(pass)) solo.textContent = 'This address has no pass in it.';
  else { const tell = setInterval(() => { const j = jobs.get('pass'); if (!j) return; solo.textContent = j.state === 'done' ? 'Video added to the board.' : j.state === 'bad' ? j.said : j.state === 'wait' ? `Waiting for the scenes. Pictures: ${j.pictures ?? 0}.${j.key ? ` API key: ${j.key}.` : ''}${/check/.test(j.said) ? ` ${j.said}` : ''}` : `${STEPS.find((s) => s[0] === j.step)?.[1]}${j.part ? ` ${Math.round(j.part * 100)}%` : ''}`; if (['done', 'bad'].includes(j.state)) clearInterval(tell); }, 400); run('pass', pass); }
}
