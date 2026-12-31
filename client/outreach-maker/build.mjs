// Builds the video maker into client/public/outreach-app. Run by hand after a change, with these installed next to it:
// esbuild, mediabunny@1.66.8, @mediabunny/aac-encoder@1.66.8, kokoro-js@1.2.1, @huggingface/transformers@3.8.1
import { copyFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), mods = process.env.MAKER_MODULES || join(here, 'node_modules'), to = join(here, '../public/outreach-app');
const { build } = await import(join(mods, 'esbuild/lib/main.js'));
const empty = { name: 'empty', setup(b) { b.onResolve({ filter: /^(node:)?(path|fs|fs\/promises|url)$|^(onnxruntime-node|sharp)$/ }, (a) => ({ path: a.path, namespace: 'empty' })); b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'export default {};' })); } };
const same = { bundle: true, minify: true, format: 'esm', target: 'es2022', nodePaths: [mods], conditions: ['browser'], legalComments: 'none', logLevel: 'error', plugins: [empty] };
for (const f of readdirSync(to)) if (/^maker-/.test(f)) rmSync(join(to, f));
await build({ ...same, entryPoints: [join(here, 'make.js')], outdir: to, splitting: true, chunkNames: 'maker-[name]-[hash]', banner: { js: '/* Uses Mediabunny and its AAC encoder (MPL-2.0, github.com/Vanilagy/mediabunny). Source: client/outreach-maker. */' } });
await build({ ...same, entryPoints: [join(here, 'voice.js')], outfile: join(to, 'voice.js'), alias: { '@huggingface/transformers': join(mods, '@huggingface/transformers/dist/transformers.web.js') }, banner: { js: '/* Uses kokoro-js and transformers.js (Apache-2.0) and ONNX Runtime Web (MIT). Source: client/outreach-maker. */' } });
copyFileSync(join(mods, '@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs'), join(to, 'voice-engine.mjs'));
copyFileSync(join(mods, '@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js'), join(to, 'aac-worker.js'));
