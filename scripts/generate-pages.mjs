// Writes every public page as a finished HTML file, from the templates in client/src/site.
// Runs after `vite build`. The React app that Vite builds becomes app.html and serves only the private routes.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { publicRoutes } from './route-manifest.mjs';
import { siteFacts, startingPriceLabel, siteOrigin, phoneHref, whatsappHref, postalAddress } from '../client/src/config/siteFacts.ts';
import { VS } from '../client/src/site/content/copy.js';
import { VSEO } from '../client/src/site/content/seo.js';
import { answerFaq } from '../client/src/site/content/answers.js';
import { VSX } from '../client/src/site/content/compare.js';
import { P, tplA, tplB, tplC, footer, hero, FAQ, AUR } from '../client/src/site/templates.js';
import { e, HC, calcVals, unit, billVals } from '../client/src/site/shared.js';
import { BILL } from '../client/src/site/bill.js';
import { ANS, APPT } from '../client/public/ads-and-calling/pricing.js';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'dist', 'public');
const rate = ANS.hours.m / 100; // the Business Hours package, for the in-house comparison
if (siteFacts.callingFromUsd !== ANS.overflow.m / 100) throw new Error('siteFacts.callingFromUsd must match the price list');
const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');

// ---------- built assets
const manifest = JSON.parse(readFileSync(join(out, '.vite', 'manifest.json'), 'utf8'));
const entry = manifest['src/site/runtime.js'];
if (!entry) throw new Error('The site script is missing from the Vite manifest');
const css = (entry.css || []).map((f) => `<link rel="stylesheet" href="/${f}">`).join('');
const font = (entry.assets || []).find((f) => /mona-sans-latin-wght/.test(f));
const preloadJs = (entry.imports || []).map((k) => `<link rel="modulepreload" href="/${manifest[k].file}">`).join('');

// ---------- facts used inside the copy
const pretty = (p) => p.replace(/^\+1-(\d{3})-(\d{3}-\d{4})$/, '($1) $2');
const href = (p) => `tel:${p.replace(/[^+\d]/g, '')}`;
const swaps = [
  ['{{FROM}}', `${usd(ANS.overflow.m / 100)} a month`], ['{{ANSWER}}', `${usd(ANS.hours.m / 100)} a month`], ['{{CALLER}}', `${usd(APPT.part.m / 100)} a month`],
  ['tel:+18482161220', phoneHref], ['(848) 216-1220', pretty(siteFacts.phoneUS)],
  ['tel:+17323286846', href(siteFacts.phoneUS2)], ['(732) 328-6846', pretty(siteFacts.phoneUS2)],
  ['https://wa.me/201070394707', whatsappHref], ['mailto:info@victorysync.com', `mailto:${siteFacts.email}`],
];
const fill = (html) => swaps.reduce((h, [a, b]) => h.replaceAll(a, b), html);

// ---------- image sizes, so nothing jumps while loading
const sizes = { '/site/logo.webp': [360, 271], '/site/close-partner.webp': [600, 288], '/site/clients/pro-restoration.webp': [442, 173], '/site/clients/unified-service-partners.webp': [540, 330] };
const sized = (html) => html.replace(/<img\b[^>]*?src="([^"]+)"[^>]*>/g, (tag, src) => {
  if (!sizes[src] && src.endsWith('.svg')) {
    const svg = readFileSync(join(root, 'client', 'public', src), 'utf8').slice(0, 1500);
    const m = svg.match(/<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/) || svg.match(/viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/);
    if (m) sizes[src] = [Math.round(m[1]), Math.round(m[2])];
  }
  if (!sizes[src]) throw new Error(`Add the size of ${src} to scripts/generate-pages.mjs`);
  return /\swidth=/.test(tag) ? tag : tag.replace('<img', `<img width="${sizes[src][0]}" height="${sizes[src][1]}"`);
});

// ---------- starting numbers for the calculators, so pages read correctly before any script runs
const put = (html, id, value) => {
  const re = new RegExp(`(<(\\w+)[^>]*\\bid="${id}"[^>]*>)[^<]*(</\\2>)`);
  if (!re.test(html)) throw new Error(`No #${id} to fill in`);
  return html.replace(re, (_, a, tag, z) => a + value + z);
};
const JOURNEY = ['Campaign', 'Define the offer, audience, creative, and destination.', 'Not yet a lead', 'Campaign live with an approved offer'];
function numbers(html, key) {
  if (html.includes('id="calc"')) {
    const o = key === 'home' ? HC : VS.B[key];
    const v = o.calc.map((x) => x[4]);
    o.calc.forEach((x, i) => { html = put(html, `k${i}o`, unit(x, x[4])); });
    calcVals(o, v, rate).forEach((x, i) => { html = put(html, ['c-main', 'c-s1', 'c-s2'][i], x); });
  }
  if (html.includes('id="vcalc"')) {
    const type = VSX.by[key].calc;
    html = put(html, 'vqo', 100);
    if (type !== 'smith') html = put(html, 'vmo', 3);
    billVals(BILL[type](100, type === 'smith' ? 1 : 3)).forEach((x, i) => { html = put(html, `v-${'ahw'[i]}`, x); });
  }
  if (html.includes('id="journey"')) {
    ['jt', 'jd', 'js'].forEach((id, i) => { html = put(html, id, JOURNEY[i]); });
    html = put(html, 'jlog', `<li>${JOURNEY[3]}</li>`);
  }
  return html;
}

// ---------- legal pages come straight from content/legal
const inline = (s) => e(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2">$1</a>');
const idFor = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function legal(file) {
  const blocks = readFileSync(join(root, 'content', 'legal', file), 'utf8').replace(/\r/g, '').trim().split(/\n{2,}/);
  let title = '';
  const body = blocks.map((b) => {
    const h = b.match(/^(#{1,3}) (.+)$/);
    if (h && h[1].length === 1) { title = h[2]; return ''; }
    if (h) return `<h${h[1].length} id="${idFor(h[2])}">${inline(h[2])}</h${h[1].length}>`;
    if (b === '---') return '<hr>';
    const lines = b.split('\n');
    const parts = [];
    for (const line of lines) {
      const item = line.startsWith('- ');
      const last = parts[parts.length - 1];
      if (last && last.item === item) last.lines.push(item ? line.slice(2) : line);
      else parts.push({ item, lines: [item ? line.slice(2) : line] });
    }
    return parts.map((p) => p.item ? `<ul>${p.lines.map((l) => `<li>${inline(l)}</li>`).join('')}</ul>` : `<p>${p.lines.map((l) => inline(l.trimEnd())).join('<br>')}</p>`).join('');
  }).join('\n');
  return `<div class="ph" style="padding-bottom:1rem">${AUR('top')}<div class="wrap"><h1 class="hi" style="font-size:clamp(2.25rem,5vw,4rem)">${e(title)}</h1></div></div><div class="wrap"><div class="legal">${body}</div></div>`;
}

// Screen readers and search engines expect an h2 between the h1 and the first h3.
const outline = (html) => {
  const next = html.slice(html.indexOf('</h1>')).match(/<h([2-6])[\s>]/);
  return next && next[1] !== '2' ? html.replace('</h1>', '</h1><h2 class="vh">At a glance</h2>') : html;
};
const body = (key) => {
  if (key === 'privacy-policy') return legal('privacy-policy.md');
  if (key === 'terms') return legal('terms-of-service.md');
  if (P[key]) return P[key]();
  if (VS.A[key]) return tplA(key);
  if (VS.B[key]) return tplB(key);
  if (VS.C[key]) return tplC(key);
  throw new Error(`No template for /${key}`);
};

// ---------- search data
const ORG = { '@id': `${siteOrigin}/#organization` };
function search(key) {
  const c = VSX.by[key];
  const [title, desc] = c ? [c.title, c.desc] : VSEO[key];
  const url = siteOrigin + (key === 'home' ? '/' : `/${key}`);
  const name = c ? `VictorySync vs ${c.n}` : VS.titles[key] || title.split(' | ')[0];
  const country = { '@type': 'Country', name: 'United States' };
  const graph = [{ '@type': 'WebPage', '@id': url, url, name: title, description: desc, publisher: ORG }];
  if (key === 'home') {
    graph.push({ '@type': ['Organization', 'LocalBusiness'], ...ORG, name: siteFacts.brandName, legalName: siteFacts.legalName, alternateName: siteFacts.alternateNames, url: `${siteOrigin}/`, logo: `${siteOrigin}/LOGO_VS.png`, image: `${siteOrigin}/og-image.png`, email: siteFacts.email, telephone: [siteFacts.phoneUS, siteFacts.phoneUS2], priceRange: startingPriceLabel, address: { '@type': 'PostalAddress', ...postalAddress }, areaServed: country, sameAs: ['https://clutch.co/profile/victorysync', 'https://partners.close.com/partner/victorysync-llc', 'https://www.upwork.com/agencies/1956546855026415688/', 'https://www.instagram.com/victorysyncllc/', 'https://www.facebook.com/profile.php?id=61578278896132'] });
  } else {
    graph.push({ '@type': 'BreadcrumbList', itemListElement: [['Home', `${siteOrigin}/`], [name, url]].map((b, i) => ({ '@type': 'ListItem', position: i + 1, name: b[0], item: b[1] })) });
  }
  if ((VS.A[key] && !['about-us', 'platform'].includes(key)) || VS.B[key]) graph.push({ '@type': 'Service', name, description: desc, url, provider: ORG, areaServed: country });
  const own = c ? c.f : VS.A[key]?.faq || VS.B[key]?.faq || VS.C[key]?.faq || (key === 'faq' ? FAQ : null);
  const faq = [...answerFaq(key), ...(own || [])];
  if (faq.length) graph.push({ '@type': 'FAQPage', mainEntity: faq.map((q) => ({ '@type': 'Question', name: q[0], acceptedAnswer: { '@type': 'Answer', text: q[1] } })) });
  const meta = [['name', 'description', desc], ['property', 'og:title', title], ['property', 'og:description', desc], ['property', 'og:url', url], ['name', 'twitter:title', title], ['name', 'twitter:description', desc]];
  return {
    title,
    tags: meta.map(([a, k, v]) => `<meta data-seo ${a}="${k}" content="${e(v)}">`).join('') + `<link data-seo rel="canonical" href="${url}">` +
      `<script data-seo type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`,
  };
}

// ---------- the page around the content
const analytics = `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('consent','default',{ad_storage:'denied',analytics_storage:'denied'});try{if(localStorage.getItem('vs-cookie-consent-v1')==='accepted'&&!navigator.globalPrivacyControl)gtag('consent','update',{ad_storage:'granted',analytics_storage:'granted'})}catch(e){}gtag('config','G-7DG7J3MKTB');/* same tag as before, fetched once the page has settled */addEventListener('load',function(){setTimeout(function(){var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=G-7DG7J3MKTB';document.head.appendChild(s)},2500)});if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('js')</script>`;
const LINKS = [['services', 'Services'], ['clients', 'Clients'], ['how-it-works', 'How it works'], ['pricing', 'Pricing'], ['about-us', 'About'], ['faq', 'FAQ'], ['contact', 'Contact']];
function page(key, content, { title, tags }) {
  const data = { rate, booking: siteFacts.bookingUrl, phone: [phoneHref, pretty(siteFacts.phoneUS)], calc: key === 'home' ? { kind: HC.kind, calc: HC.calc } : VS.B[key] ? { kind: VS.B[key].kind, calc: VS.B[key].calc } : null };
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)}</title>
${tags}
<meta property="og:type" content="website"><meta property="og:site_name" content="VictorySync"><meta property="og:locale" content="en_US"><meta property="og:image" content="${siteOrigin}/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${siteOrigin}/og-image.png">
<meta name="theme-color" content="#F5F6F9">
<link rel="icon" type="image/png" sizes="32x32" href="/vs_favicon_32.png"><link rel="icon" type="image/png" sizes="16x16" href="/vs_favicon_16.png"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
${font ? `<link rel="preload" href="/${font}" as="font" type="font/woff2" crossorigin>` : ''}${css}${preloadJs}
${analytics}
<script type="module" src="/${entry.file}"></script>
</head>
<body><div id="root">
<header class="nav" id="nav"><div class="cap glass">
<a class="brand" href="/"><img src="/site/logo.webp" alt="">VictorySync</a>
<nav class="links" id="links" aria-label="Main">${LINKS.map(([k, t]) => `<a href="/${k}">${t}</a>`).join('')}</nav>
<button class="btn sm" data-open="audit">Get my free audit</button>
<button class="menu" id="menu" aria-expanded="false" aria-controls="links">Menu</button>
</div></header>
<main id="main" tabindex="-1" data-page="${key}">${outline(numbers(content, key))}<div id="cms-blocks"></div></main>
<footer><div class="wrap" id="foot">${footer()}</div></footer>
<div class="mcta" id="mcta"><button class="btn sm" data-open="audit">Get my free audit</button><a class="btn sm inv" href="tel:+17323286846">Call</a><a class="btn sm inv" href="https://wa.me/201070394707">WhatsApp</a></div>
<div class="pill2 glass" id="pill" hidden><button>Finish your free audit</button><button data-px aria-label="Dismiss">Close</button></div>
<dialog class="sheet" id="sheet" aria-label="Get started" data-lenis-prevent><div class="in">
<div class="shh"><div class="tabs" role="tablist"><button role="tab" data-tab="audit">Free audit</button><button role="tab" data-tab="call">Book a call</button></div><button class="x" data-close>Close</button></div>
<div id="shb"></div></div></dialog>
${content.includes('id="board"') ? '' : '<div id="board" hidden></div>'}
<div id="wipe" aria-hidden="true"><img src="/site/logo.webp" alt=""></div>
</div><script id="pd" type="application/json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script></body>
</html>
`;
  const done = sized(fill(html));
  if (/\{\{\w+\}\}|undefined|NaN/.test(done)) throw new Error(`/${key} has an unfilled value: ${done.match(/.{60}(\{\{\w+\}\}|undefined|NaN).{40}/)?.[0]}`);
  return done;
}

// ---------- write everything
const shell = join(out, 'index.html');
if (!existsSync(join(out, 'app.html'))) renameSync(shell, join(out, 'app.html'));
const pages = new Map();
for (const { path, standalone } of publicRoutes) {
  if (standalone) continue;
  const key = path === '/' ? 'home' : path.slice(1);
  pages.set(path, page(key, body(key), search(key)));
}
const missing = hero({ h1: 'Page not found', w: '14ch', sub: 'The page you are looking for does not exist or has moved.', acts: '<a class="btn" href="/">Go to the home page</a><a class="btn sec2" href="/contact">Contact us</a>', extra: '<div class="pills" style="margin-top:1.5rem"><a class="pill" href="/services">Services</a><a class="pill" href="/pricing">Pricing</a><a class="pill" href="/clients">Clients</a></div>' });
const notFound = page('404', missing, { title: 'Page not found | VictorySync', tags: '<meta data-seo name="robots" content="noindex, follow">' });

// ---------- text and image edits published from /cms are baked in here
const edits = JSON.parse(readFileSync(join(root, 'client', 'public', 'cms', 'content.json'), 'utf8'));
if (['elements', 'seo', 'blocks'].some((k) => Object.keys(edits[k] || {}).length)) {
  const { bakeCms } = await import('./bake-cms.mjs');
  await bakeCms(pages, edits, root);
}
for (const [path, html] of pages) {
  const file = join(out, path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}
writeFileSync(join(out, '404.html'), notFound);
console.log(`Wrote ${pages.size} pages and 404.html (home ${Buffer.byteLength(pages.get('/'))} bytes)`);
