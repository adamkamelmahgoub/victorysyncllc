// Turns the whole script into one flowing talk: the voice reads several scenes in one breath, and the scene changes are found in its own pauses.
export const RATE = 24000;
const STEP = RATE / 100;

/** Scenes that are read together. The voice keeps its melody over a few sentences, and starts to hurry past about 330 characters. */
export function passages(texts, most = 330) { const out = []; texts.forEach((t, i) => { const p = out.at(-1); if (p && p.reduce((n, k) => n + texts[k].length + 1, 0) + t.length <= most) p.push(i); else out.push([i]); }); return out; }

function loud(a) { const out = new Float32Array(Math.ceil(a.length / STEP)); for (let i = 0; i < out.length; i++) { let s = 0; const end = Math.min(a.length, (i + 1) * STEP); for (let k = i * STEP; k < end; k++) s += a[k] * a[k]; out[i] = Math.sqrt(s / (end - i * STEP)); } return out; }
const floor = (l) => [...l].sort((x, y) => x - y)[Math.floor(l.length * 0.95)] * 0.05;

/** Without the silence before the first word and after the last one. */
export function trim(a) { const l = loud(a), f = floor(l); let s = 0, e = l.length - 1; while (s < e && l[s] < f) s++; while (e > s && l[e] < f) e--; return a.slice(Math.max(0, s - 4) * STEP, Math.min(a.length, (e + 9) * STEP)); }

const weight = (t) => t.replace(/[^\p{L}\p{N}]/gu, '').length + 5 * (t.match(/[.!?](\s|$)/g) || []).length + 3 * (t.match(/[,:;]/g) || []).length;
/** Where each text after the first one starts, in samples. */
export function borders(a, texts) {
  const l = loud(a), f = floor(l), quiet = []; for (let i = 0, from = -1; i <= l.length; i++) if (i < l.length && l[i] < f) { if (from < 0) from = i; } else if (from >= 0) { if (i - from >= 7) quiet.push([from, i]); from = -1; }
  const all = texts.reduce((n, t) => n + weight(t), 0), out = []; let done = 0, last = 0;
  for (const t of texts.slice(0, -1)) {
    done += weight(t); const want = l.length * done / all, near = Math.max(130, l.length * 0.14); let best = null, cost = 1e9;
    // The longest pause close to where the sentence should end.
    for (const [s, e] of quiet) { const off = Math.abs((s + e) / 2 - want); if (off > near || s <= last) continue; const c = off - 3.2 * Math.min(60, e - s); if (c < cost) { cost = c; best = e - 5; } }
    last = Math.round(best ?? Math.max(last + 1, want)); out.push(last * STEP);
  }
  return out;
}

/** Joins the passages with a short breath. Gives the sound and the second at which every scene starts. */
export function join(parts, texts, breath = 0.3) {
  const gap = Math.round(breath * RATE), clips = parts.map((p) => ({ ...p, audio: trim(p.audio) })), audio = new Float32Array(clips.reduce((n, c) => n + c.audio.length + gap, -gap)), starts = []; let at = 0;
  for (const { audio: a, ids } of clips) {
    const soft = Math.min(240, a.length >> 1); for (let i = 0; i < soft; i++) { a[i] *= i / soft; a[a.length - 1 - i] *= i / soft; }
    audio.set(a, at); [0, ...borders(a, ids.map((i) => texts[i]))].forEach((b, k) => { starts[ids[k]] = (at + b) / RATE; }); at += a.length + gap;
  }
  return { audio, starts };
}
