// Draws the scenes and records them with the voice into one MP4, all inside the browser.
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { RATE } from './flow.js';

// The look of victorysync.com: light paper with faint dots, colour ribbons, white rounded cards, violet pills, Mona Sans at 500.
const W = 1080, H = 1350, FPS = 30, CARD = [40, 356, 1000, 872, 44], BAR = 66, SX = CARD[0] + 10, SY = CARD[1] + BAR, SW = CARD[2] - 20, SH = CARD[3] - BAR - 10;
const C = { bg: '#f5f6f9', ink: '#0a0f1e', accent: '#6a48f2', muted: '#565d74', line: '#e2e4ec', soft: '#ece9fe', stage: '#eef0f5' };
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const font = (size, weight = 500) => `${weight} ${size}px "Mona Sans", Arial, sans-serif`;

function wrap(x, text, max) { const out = []; let cur = ''; for (const w of text.split(' ')) { const n = cur ? `${cur} ${w}` : w; if (x.measureText(n).width <= max || !cur) cur = n; else { out.push(cur); cur = w; } } if (cur) out.push(cur); return out; }
// Frames around words: two that would touch become one, and a frame stays off the words next to it.
export function frames(p, lines) {
  const z = SW / p.w, edge = 14 / z, near = (a, b, d) => a[0] - d < b[2] && a[2] + d > b[0] && a[1] - d < b[3] && a[3] + d > b[1];
  const all = [];
  for (const n of lines) { let r = [...p.lines[n - 1].r]; for (let i = all.length; i--;) if (near(all[i], r, 2 * edge + 16)) { const b = all.splice(i, 1)[0]; r = [Math.min(r[0], b[0]), Math.min(r[1], b[1]), Math.max(r[2], b[2]), Math.max(r[3], b[3])]; } all.push(r); }
  return all.map((r) => {
    const room = [99, 99, 99, 99];
    for (const { r: q } of p.lines) {
      const beside = q[1] < r[3] - 4 && q[3] > r[1] + 4, over = q[0] < r[2] && q[2] > r[0];
      if (over && q[3] <= r[1] + 12) room[1] = Math.min(room[1], r[1] - q[3]); if (over && q[1] >= r[3] - 12) room[3] = Math.min(room[3], q[1] - r[3]);
      if (beside && q[2] <= r[0] + 6) room[0] = Math.min(room[0], r[0] - q[2]); if (beside && q[0] >= r[2] - 6) room[2] = Math.min(room[2], q[0] - r[2]);
    }
    return r.map((v, k) => v + (k < 2 ? -1 : 1) * Math.max(k % 2 ? -Math.min(14, (r[3] - r[1]) * 0.12) : -4, Math.min(8, room[k] - edge)));
  });
}
// The same number of lines, evened out.
function even(x, text, max) { const n = wrap(x, text, max).length; let lo = max * 0.4, hi = max; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, l = wrap(x, text, m); if (l.length <= n && Math.max(...l.map((t) => x.measureText(t).width)) <= max) hi = m; else lo = m; } return wrap(x, text, hi); }

// Where the page stands in its window. It always shows its full width, so nothing is cut off at the sides, and it only ever moves up or down a little.
function camera(p, marks) {
  const z = SW / p.w, view = SH / z, keep = (y) => (view >= p.h ? 0 : Math.max(0, Math.min(p.h - view, y)));
  if (!marks.length) return [keep(0), keep(0)];
  const top = Math.min(...marks.map((m) => m[1])), end = Math.max(...marks.map((m) => m[3])), to = keep((top + Math.min(end, top + view * 0.8)) / 2 - view * 0.45);
  return [keep(to - view * 0.3), to];
}
const picture = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
const sheet = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c; };
const box = (x, l, t, w, h, r, fill) => { x.beginPath(); x.roundRect(l, t, w, h, r); x.fillStyle = fill; x.fill(); };
function type(x, size, color = C.ink, weight = 500, tight = -0.045) { x.font = font(size, weight); x.letterSpacing = `${(size * tight).toFixed(1)}px`; x.fillStyle = color; }

export async function able() {
  const video = await canEncodeVideo('avc', { width: W, height: H, bitrate: 2e6 });
  return { video };
}

export async function make({ scenes, pages, voice, onStep, stopped }) {
  await Promise.all([document.fonts.load(font(56)), document.fonts.load(font(30, 600))]);
  const [logo, ribbons] = await Promise.all([picture('/outreach-app/logo.webp'), picture('/outreach-app/ribbons.svg')]);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const x = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  // The parts that never change are drawn once.
  const paper = sheet(W, H, (c) => { c.fillStyle = C.bg; c.fillRect(0, 0, W, H); c.fillStyle = '#b9bdcb'; for (let v = 26; v < 1100; v += 30) for (let u = 30; u < W; u += 30) { const far = Math.hypot((u - W / 2) / 620, (v - 430) / 560); if (far < 1) { c.globalAlpha = 0.6 * (1 - far); c.beginPath(); c.arc(u, v, 1.6, 0, 7); c.fill(); } } });
  const band = sheet(2300, 400, (c) => { if (ribbons) c.drawImage(ribbons, 0, 0, 2300, 400); });
  const shade = (c) => { c.shadowColor = 'rgba(20,24,55,.24)'; c.shadowBlur = 60; c.shadowOffsetY = 26; };
  const frame = sheet(W, H, (c) => { shade(c); box(c, ...CARD, '#fff'); c.shadowColor = 'transparent'; });
  const nav = sheet(W, 150, (c) => { type(c, 33, C.ink, 600, -0.035); const h = 40, w = logo ? h * logo.width / logo.height : 0, t = c.measureText('VictorySync').width, all = w + 14 + t + 64, l = (W - all) / 2; shade(c); c.shadowBlur = 36; c.shadowOffsetY = 14; box(c, l, 30, all, 76, 38, '#fff'); c.shadowColor = 'transparent'; if (logo) c.drawImage(logo, l + 32, 48, w, h); c.textBaseline = 'middle'; type(c, 33, C.ink, 600, -0.035); c.fillText('VictorySync', l + 32 + w + 14, 70); });

  const seconds = voice.audio.length / RATE, LEAD = 0.25, TAIL = 1.1, from = voice.starts.map((t, i) => (i ? Math.round((t + LEAD - 0.1) * FPS) : 0)), total = Math.round((seconds + LEAD + TAIL) * FPS);
  const S = scenes.map((s, i) => { const p = s.kind === 'picture' ? pages[s.picture - 1] : null, marks = p ? frames(p, s.lines) : [], n = Math.max(12, (from[i + 1] ?? total) - from[i]);
    return { ...s, p, marks, cam: p && camera(p, marks), n, at: Math.min(1.1, n / FPS * 0.25), site: p && !p.ad ? new URL(p.url).hostname.replace(/^www\./, '') : 'Their ad', last: i === scenes.length - 1 }; });
  S.forEach((s, i) => { const b = S[i - 1]; s.stay = !!s.p && b?.p === s.p; if (!s.stay) return; const view = SH / (SW / s.p.w); if (!s.marks.length) s.cam = [b.cam[1], b.cam[1]]; else if (Math.abs(b.cam[1] - s.cam[1]) < view * 1.1) s.cam[0] = b.cam[1]; else s.stay = false; });

  const mid = (rows, y, step) => rows.forEach((q, i) => x.fillText(q, W / 2 - x.measureText(q).width / 2, y + i * step));
  function fit(text, big, small, width, tall, lead = 1.04) { let size = big, l; for (;;) { type(x, size); l = even(x, text, width); if (l.length * size * lead <= tall || size <= small) return { size, l, step: size * lead }; size -= 2; } }
  function back(n) { x.globalAlpha = 1; x.drawImage(paper, 0, 0); x.drawImage(band, -(2300 - W) * (0.1 + 0.8 * n / total), 944); }
  // Every scene comes in on the clean background. Two pages are never on top of each other.
  function scene(s, t, n) {
    back(n); x.textBaseline = 'top'; const inn = ease(t / 0.28), lift = 14 * (1 - inn);
    if (s.kind === 'picture') {
      const top = s.tag ? 192 : 128; x.globalAlpha = inn;
      if (s.tag) { type(x, 27, '#fff', 600, -0.015); const w = x.measureText(s.tag).width; box(x, (W - w - 44) / 2, 128, w + 44, 50, 25, C.accent); x.fillStyle = '#fff'; x.fillText(s.tag, (W - w) / 2, 140); }
      const f = fit(s.cap, 68, 38, W - 110, 344 - top - 14); type(x, f.size); mid(f.l, top + (344 - top - f.l.length * f.step) / 2 + lift, f.step);
      const show = s.stay ? 1 : inn; x.globalAlpha = show; x.drawImage(frame, 0, 0);
      type(x, 27, C.muted, 500, -0.01); const w = x.measureText(s.site).width; box(x, (W - w - 60) / 2, CARD[1] + 12, w + 60, 44, 22, C.bg); x.fillStyle = C.muted; x.fillText(s.site, (W - w) / 2, CARD[1] + 21);
      const [a, b] = s.cam, y0 = a + (b - a) * ease((t - s.at * 0.3) / 1.1), z = SW / s.p.w, high = Math.min(s.p.h - y0, SH / z);
      x.save(); x.beginPath(); x.roundRect(SX, SY, SW, SH, [10, 10, 36, 36]); x.clip(); x.fillStyle = C.stage; x.fillRect(SX, SY, SW, SH); x.imageSmoothingQuality = z < 0.95 ? 'high' : 'medium'; x.drawImage(s.p.image, 0, y0, s.p.w, high, SX, SY, SW, high * z);
      s.marks.forEach((r, i) => { const p = ease((t - s.at - 0.45 - i * 0.6) / 0.35); if (p <= 0) return; const g = 6 + 22 * (1 - p), l = [Math.max(SX + 5, SX + r[0] * z - g), SY + (r[1] - y0) * z - g]; x.globalAlpha = show * p; x.beginPath(); x.roundRect(l[0], l[1], Math.min(SX + SW - 5, SX + r[2] * z + g) - l[0], (r[3] - r[1]) * z + 2 * g, 18); x.strokeStyle = '#fff'; x.lineWidth = 15; x.stroke(); x.strokeStyle = C.accent; x.lineWidth = 8; x.stroke(); });
      x.restore();
    } else if (s.kind === 'quote') {
      x.globalAlpha = inn; const f = fit(s.cap, 66, 42, W - 130, 300); type(x, f.size); mid(f.l, 190 + (290 - f.l.length * f.step) / 2 + lift, f.step);
      const q = fit(`“${s.sub}”`, 84, 40, 780, 400, 1.08), h = q.l.length * q.step + 210, t0 = 540 + (560 - h) / 2;
      x.save(); shade(x); box(x, 90, t0 + lift, 900, h, 44, '#fff'); x.restore(); x.globalAlpha = inn;
      type(x, 28, C.accent, 600, -0.015); const w = x.measureText('Sponsored').width; box(x, 150, t0 + 52 + lift, w + 44, 50, 25, C.soft); x.fillStyle = '#5230d6'; x.fillText('Sponsored', 172, t0 + 64 + lift);
      type(x, q.size); q.l.forEach((r, i) => x.fillText(r, 150, t0 + 132 + i * q.step + lift));
    } else {
      x.globalAlpha = inn; const small = s.last && /reply/i.test(s.sub) ? '' : s.sub, f = fit(s.cap, 122, 60, W - 130, small ? 470 : 560, 1); type(x, 42, C.muted, 400, -0.02); const m = small ? even(x, small, W - 220) : [], high = f.l.length * f.step + (m.length ? 34 + m.length * 54 : 0) + (s.last ? 150 : 0); let y = 160 + (760 - high) / 2 + lift;
      type(x, f.size); mid(f.l, y, f.step); y += f.l.length * f.step + 34;
      if (m.length) { type(x, 42, C.muted, 400, -0.02); mid(m, y, 54); y += m.length * 54; }
      if (s.last) { type(x, 40, '#fff', 600, -0.015); const word = 'Reply to this message', w = x.measureText(word).width, p = ease((t - 0.5) / 0.4); x.globalAlpha = p; x.save(); x.shadowColor = 'rgba(106,72,242,.4)'; x.shadowBlur = 40; x.shadowOffsetY = 18; box(x, (W - w - 100) / 2, y + 44, w + 100, 96, 48, C.accent); x.restore(); x.globalAlpha = p; x.fillStyle = '#fff'; x.fillText(word, (W - w) / 2, y + 70); }
    }
    x.globalAlpha = 1; x.drawImage(nav, 0, 0); x.letterSpacing = '0px';
  }

  // One track of sound: the whole talk, brought to 48 kHz and an even loudness.
  const off = new OfflineAudioContext(1, Math.ceil(total / FPS * 48000), 48000); let peak = 0.05; for (let i = 0; i < voice.audio.length; i += 7) peak = Math.max(peak, Math.abs(voice.audio[i]));
  const gain = off.createGain(); gain.gain.value = 0.86 / peak; gain.connect(off.destination);
  const b = off.createBuffer(1, voice.audio.length, RATE); b.copyToChannel(voice.audio, 0); const src = off.createBufferSource(); src.buffer = b; src.connect(gain); src.start(LEAD);
  const sound = await off.startRendering();

  if (!(await canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: 48000, bitrate: 128000 }))) { globalThis[Symbol.for('@mediabunny/aac-encoder:workerUrl')] = '/outreach-app/aac-worker.js'; registerAacEncoder(); }
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const film = new CanvasSource(canvas, { codec: 'avc', bitrate: 4e6, keyFrameInterval: 3 }), track = new AudioBufferSource({ codec: 'aac', bitrate: 128000 });
  out.addVideoTrack(film, { frameRate: FPS }); out.addAudioTrack(track); await out.start(); await track.add(sound); track.close();

  let n = 0, told = -99, poster = null; const first = S.findIndex((s) => s.kind === 'picture');
  for (const [i, s] of S.entries()) {
    const rest = s.kind === 'picture' ? (s.marks.length ? s.at + 0.85 + (s.marks.length - 1) * 0.6 : 0.4) : s.last ? 1 : 0.4;
    // When only the ribbons still move, fewer frames are enough, which makes recording about twice as fast.
    for (let k = 0, step = 1; k < s.n; k += step, n += step) {
      const t = k / FPS; step = t > rest ? Math.min(2, s.n - k) : 1;
      scene(s, t, n); x.fillStyle = C.accent; x.fillRect(0, H - 8, W * (n + 1) / total, 8);
      await film.add(n / FPS, step / FPS);
      if (n - told >= 30) { told = n; onStep(n / total); if (stopped()) { await out.cancel(); throw new Error('stopped'); } await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); }
    }
    if (!poster && i === (first < 0 ? S.length - 1 : first)) { const c = document.createElement('canvas'); c.width = 640; c.height = 800; c.getContext('2d').drawImage(canvas, 0, 0, 640, 800); poster = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82)); }
  }
  film.close(); await out.finalize();
  return { video: new Blob([out.target.buffer], { type: 'video/mp4' }), poster, seconds: total / FPS };
}
