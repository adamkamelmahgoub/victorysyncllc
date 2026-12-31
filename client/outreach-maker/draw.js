// Draws the scenes and records them with the voice into one MP4, all inside the browser.
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';

const W = 1080, H = 1350, FPS = 30, SX = 40, SY = 372, SW = 1000, SH = 906;
const C = { bg: '#f5f6f9', ink: '#0a0f1e', accent: '#6a48f2', mark: '#ff7a00', muted: '#565d74', soft: '#c9cdda', line: '#d9dde6', stage: '#e6e9f0' };
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const font = (size, weight = 700) => `${weight} ${size}px "Mona Sans", Arial, sans-serif`;

function wrap(x, text, max) { const out = []; let cur = ''; for (const w of text.split(' ')) { const n = cur ? `${cur} ${w}` : w; if (x.measureText(n).width <= max || !cur) cur = n; else { out.push(cur); cur = w; } } if (cur) out.push(cur); return out; }
// The same number of lines, evened out.
function even(x, text, max) { const n = wrap(x, text, max).length; let lo = max * 0.4, hi = max; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, l = wrap(x, text, m); if (l.length <= n && Math.max(...l.map((t) => x.measureText(t).width)) <= max) hi = m; else lo = m; } return wrap(x, text, hi); }

// Where the camera starts and ends for a picture. It only ever moves over the real page.
function camera(p, marks) {
  const keep = ([cx, cy, z]) => { const vw = SW / z, vh = SH / z; return [vw >= p.w ? p.w / 2 : Math.max(vw / 2, Math.min(p.w - vw / 2, cx)), vh >= p.h ? p.h / 2 : Math.max(vh / 2, Math.min(p.h - vh / 2, cy)), z]; };
  const wide = p.ad ? Math.min(SW / p.w, SH / p.h) : SW / p.w, half = SH / wide / 2;
  if (!marks.length) return [keep([p.w / 2, half, wide]), keep([p.w / 2, half + (p.h > half * 2.6 ? half * 0.7 : 0), wide])];
  const r = [Math.min(...marks.map((m) => m[0])), Math.min(...marks.map((m) => m[1])), Math.max(...marks.map((m) => m[2])), Math.max(...marks.map((m) => m[3]))];
  const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, z = Math.max(wide * 0.7, Math.min(SW / ((r[2] - r[0]) * 1.12), SH / ((r[3] - r[1]) * 1.7), wide * (p.ad ? 2.2 : 1.45)));
  return [keep([p.w / 2, r[3] < half * 1.9 ? half : cy, wide]), keep([cx, cy, z])];
}

export async function able() {
  const video = await canEncodeVideo('avc', { width: W, height: H, bitrate: 2e6 });
  return { video };
}

export async function make({ scenes, pages, audio, onStep, stopped }) {
  await Promise.all([document.fonts.load(font(56)), document.fonts.load(font(30, 500))]);
  const logo = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = '/outreach-app/logo.webp'; });
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const x = canvas.getContext('2d', { alpha: false, willReadFrequently: true }), still = document.createElement('canvas'), before = document.createElement('canvas');
  for (const c of [still, before]) { c.width = W; c.height = H; }
  const S = scenes.map((s, i) => { const p = s.kind === 'picture' ? pages[s.picture - 1] : null, marks = p ? s.lines.map((n) => p.lines[n - 1].r.map((v, k) => v + (k < 2 ? -10 : 10))) : [], said = audio[i].length / 24000;
    return { ...s, p, marks, cam: p && camera(p, marks), n: Math.round(Math.max(2.4, said + 0.45) * FPS), at: Math.min(1.5, said * 0.3) }; });
  S.forEach((s, i) => { const b = S[i - 1]; if (s.p && b?.p === s.p) s.cam[0] = b.cam[1]; });
  const total = S.reduce((n, s) => n + s.n, 0);

  function scene(s, t) {
    const dark = s.kind !== 'picture';
    x.fillStyle = dark ? C.ink : C.bg; x.fillRect(0, 0, W, H); x.textBaseline = 'top';
    if (dark) {
      const a = ease(t / 0.4); x.globalAlpha = a;
      if (logo) { const h = 58, w = h * logo.width / logo.height; x.filter = 'brightness(0) invert(1)'; x.drawImage(logo, 88, 92, w, h); x.filter = 'none'; x.fillStyle = '#fff'; x.font = font(38, 600); x.fillText('VictorySync', 88 + w + 16, 101); }
      const quote = s.kind === 'quote', big = quote ? `“${s.sub}”` : s.cap, small = quote ? s.cap : s.sub;
      let size = 78, l; for (;;) { x.font = font(size); l = even(x, big, W - 180); if (l.length * size * 1.2 <= 640) break; size -= 4; }
      x.font = font(40, 500); const m = small ? wrap(x, small, W - 180) : []; let y = Math.max(230, (H - l.length * size * 1.2 - (m.length ? 40 + m.length * 56 : 0)) / 2);
      if (quote) { x.fillStyle = C.soft; m.forEach((q) => { x.fillText(q, 90, y); y += 56; }); y += 36; }
      x.fillStyle = '#fff'; x.font = font(size); l.forEach((q) => { x.fillText(q, 90, y); y += size * 1.2; });
      if (!quote && m.length) { y += 36; x.fillStyle = C.soft; x.font = font(40, 500); m.forEach((q) => { x.fillText(q, 90, y); y += 56; }); }
      x.globalAlpha = 1;
    } else {
      if (s.tag) { x.font = font(29); const w = x.measureText(s.tag).width; x.fillStyle = C.accent; x.beginPath(); x.roundRect(40, 44, w + 40, 52, 26); x.fill(); x.fillStyle = '#fff'; x.fillText(s.tag, 60, 55); }
      const from = s.tag ? 112 : 44; let size = 56, l; for (;;) { x.font = font(size); l = even(x, s.cap, W - 80); if (l.length * size * 1.18 <= 340 - from) break; size -= 2; }
      x.fillStyle = C.ink; let y = from + (348 - from - l.length * size * 1.18) / 2; l.forEach((q) => { x.fillText(q, 40, y); y += size * 1.18; });
      const [a, b] = s.cam, slow = !s.marks.length, k = slow ? ease(t / (s.n / FPS)) : ease((t - s.at * 0.4) / 1.5), z = a[2] * (b[2] / a[2]) ** k, cx = a[0] + (b[0] - a[0]) * k, cy = a[1] + (b[1] - a[1]) * k, x0 = cx - SW / z / 2, y0 = cy - SH / z / 2;
      x.save(); x.beginPath(); x.roundRect(SX, SY, SW, SH, 24); x.clip(); x.fillStyle = C.stage; x.fillRect(SX, SY, SW, SH);
      // Only the part in view is scaled, which is several times faster on a tall page.
      const l0 = Math.max(0, x0), t0 = Math.max(0, y0), l1 = Math.min(s.p.w, x0 + SW / z), t1 = Math.min(s.p.h, y0 + SH / z);
      x.imageSmoothingQuality = z < 0.95 ? 'medium' : 'low'; x.drawImage(s.p.image, l0, t0, l1 - l0, t1 - t0, SX + (l0 - x0) * z, SY + (t0 - y0) * z, (l1 - l0) * z, (t1 - t0) * z);
      s.marks.forEach((r, i) => { const p = ease((t - s.at - 0.6 - i * 0.7) / 0.45); if (p <= 0) return; const g = 26 * (1 - p); x.lineWidth = Math.max(2, 9 * p); x.strokeStyle = C.mark; x.beginPath(); x.roundRect(SX + (r[0] - x0) * z - g, SY + (r[1] - y0) * z - g, (r[2] - r[0]) * z + 2 * g, (r[3] - r[1]) * z + 2 * g, 14); x.stroke(); });
      x.restore(); x.strokeStyle = C.line; x.lineWidth = 2; x.beginPath(); x.roundRect(SX, SY, SW, SH, 24); x.stroke();
    }
    x.font = font(26, 500); x.fillStyle = dark ? C.soft : C.muted; x.fillText('VictorySync  |  victorysync.com', 40, 1294);
  }

  // One track of sound: every scene's voice at the start of its scene, brought to 48 kHz and an even loudness.
  const len = Math.ceil(total / FPS * 48000), off = new OfflineAudioContext(1, len, 48000); let f = 0, peak = 0.05;
  audio.forEach((a) => { for (let i = 0; i < a.length; i += 7) peak = Math.max(peak, Math.abs(a[i])); });
  const gain = off.createGain(); gain.gain.value = 0.86 / peak; gain.connect(off.destination);
  S.forEach((s, i) => { const b = off.createBuffer(1, Math.max(1, audio[i].length), 24000); b.copyToChannel(audio[i], 0); const n = off.createBufferSource(); n.buffer = b; n.connect(gain); n.start(f / FPS + 0.12); f += s.n; });
  const sound = await off.startRendering();

  if (!(await canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: 48000, bitrate: 128000 }))) { globalThis[Symbol.for('@mediabunny/aac-encoder:workerUrl')] = '/outreach-app/aac-worker.js'; registerAacEncoder(); }
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const film = new CanvasSource(canvas, { codec: 'avc', bitrate: 2.2e6, keyFrameInterval: 3 }), track = new AudioBufferSource({ codec: 'aac', bitrate: 128000 });
  out.addVideoTrack(film, { frameRate: FPS }); out.addAudioTrack(track); await out.start(); await track.add(sound); track.close();

  let n = 0, told = -99, poster = null; const bx = before.getContext('2d', { willReadFrequently: true }), sx = still.getContext('2d', { willReadFrequently: true });
  for (const [i, s] of S.entries()) {
    const rest = s.kind === 'picture' ? (s.marks.length ? Math.max(s.at * 0.4 + 1.5, s.at + 1.05 + (s.marks.length - 1) * 0.7) : s.n / FPS) : 0.45; let held = false;
    // A picture that stands still needs fewer frames, which makes recording about twice as fast.
    for (let k = 0, step = 1; k < s.n; k += step, n += step) {
      const t = k / FPS; step = 1;
      if (t > rest + 0.05 && k > 8) { if (!held) { scene(s, t); sx.drawImage(canvas, 0, 0); held = true; } x.drawImage(still, 0, 0); step = Math.min(3, s.n - k); } else scene(s, t);
      if (i && k < 8) { x.globalAlpha = 1 - (k + 1) / 9; x.drawImage(before, 0, 0); x.globalAlpha = 1; }
      if (k + step >= s.n) bx.drawImage(canvas, 0, 0);
      x.fillStyle = C.accent; x.fillRect(0, H - 8, W * (n + 1) / total, 8);
      await film.add(n / FPS, step / FPS);
      if (n - told >= 30) { told = n; onStep(n / total); if (stopped()) { await out.cancel(); throw new Error('stopped'); } await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); }
    }
    if (!poster && (s.kind === 'picture' && i || i === S.length - 1)) { const c = document.createElement('canvas'); c.width = 640; c.height = 800; c.getContext('2d').drawImage(canvas, 0, 0, 640, 800); poster = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82)); }
  }
  film.close(); await out.finalize();
  return { video: new Blob([out.target.buffer], { type: 'video/mp4' }), poster, seconds: total / FPS };
}
