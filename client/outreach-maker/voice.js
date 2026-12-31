// The voice: Kokoro (Apache 2.0), an open voice that runs inside the browser and costs nothing per video.
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

const ENGINE = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/ort-wasm-simd-threaded.jsep.wasm', ENGINE_SHA = 'c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39';
let voice;
async function load() {
  const kept = await caches.open('vs-voice').catch(() => null);
  let r = await kept?.match(ENGINE);
  if (!r) { r = await fetch(ENGINE); if (!r.ok) throw new Error('engine'); await kept?.put(ENGINE, r.clone()).catch(() => {}); }
  const bytes = await r.arrayBuffer(), sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (sum !== ENGINE_SHA) { await kept?.delete(ENGINE); throw new Error('engine changed'); }
  const w = env.backends.onnx.wasm;
  w.wasmBinary = bytes; w.wasmPaths = { mjs: new URL('/outreach-app/voice-engine.mjs', location.origin).href };
  w.numThreads = self.crossOriginIsolated ? Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  return KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'wasm', progress_callback: (p) => { if (p.status === 'progress' && p.total > 1e7) postMessage({ load: p.loaded / p.total }); } });
}
const parts = (t) => { const out = ['']; for (const s of t.match(/[^.!?]+[.!?]*\s*/g) || [t]) { if ((out.at(-1) + s).length > 260 && out.at(-1)) out.push(s); else out[out.length - 1] += s; } return out.map((x) => x.trim()).filter(Boolean); };
onmessage = async ({ data }) => {
  try {
    voice ??= load().catch((e) => { voice = null; throw e; });
    const v = await voice;
    if (!data.say) return postMessage({ n: data.n, ready: true });
    const got = [];
    for (const t of parts(data.say)) got.push((await v.generate(t, { voice: data.voice || 'af_heart', speed: 1 })).audio);
    const all = new Float32Array(got.reduce((n, a) => n + a.length, 0)); let at = 0;
    for (const a of got) { all.set(a, at); at += a.length; }
    postMessage({ n: data.n, audio: all, rate: 24000 }, [all.buffer]);
  } catch (e) { postMessage({ n: data.n, error: String(e?.message || e).slice(0, 200) }); }
};
