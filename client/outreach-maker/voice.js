// The voice: Kokoro (Apache 2.0), an open voice that runs inside the browser and costs nothing per video.
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';
import { RATE, join, passages } from './flow.js';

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
onmessage = async ({ data }) => {
  try {
    voice ??= load().catch((e) => { voice = null; throw e; });
    const v = await voice;
    if (!data.say) return postMessage({ n: data.n, ready: true });
    // Several scenes are read in one breath, so the voice carries its melody from one to the next.
    const texts = data.say.map((t) => t.replace(/\s+/g, ' ').trim()), sets = passages(texts), got = [];
    for (const [i, ids] of sets.entries()) { postMessage({ n: data.n, part: i, of: sets.length }); got.push({ ids, audio: (await v.generate(ids.map((k) => texts[k]).join(' '), { voice: data.voice || 'af_heart', speed: 1 })).audio }); }
    const { audio, starts } = join(got, texts);
    postMessage({ n: data.n, audio, starts, rate: RATE }, [audio.buffer]);
  } catch (e) { postMessage({ n: data.n, error: String(e?.message || e).slice(0, 200) }); }
};
