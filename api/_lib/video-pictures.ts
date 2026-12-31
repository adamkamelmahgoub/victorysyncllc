/** Takes pictures of the owner's own pages, with the place of every line of text. Facebook refuses this server, so an ad is shown by its own words instead. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import puppeteer, { type Browser, type Page as Tab } from 'puppeteer-core';
import { SYMBOLS } from './page-symbols.js';
import type { About, Line, Page } from './video-scenes.js';

const clean = (u: string) => u.replace(/[).,;]+$/, '');
/** Only the company's own website, never an address from anywhere else. */
export function addresses(a: About): { url: string; home?: boolean }[] {
  const site = (a.w || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const all = `${a.show || ''} ${Object.values(a.links || {}).join(' ')}`.match(/https?:\/\/[^\s"'<>]+/g)?.map(clean).filter((u) => URL.canParse(u)) || [];
  const own = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(site) ? all.filter((u) => { const h = new URL(u); return h.protocol === 'https:' && !h.port && (h.hostname === site || h.hostname.endsWith(`.${site}`)); }) : [];
  const start = [...new Set(own)].slice(0, 3).map((url) => ({ url }));
  return start.length || !site.includes('.') ? start : [{ url: `https://${site}/`, home: true }];
}

/** The package's own settings: with fewer of them the browser stops at once on Vercel. */
async function open(): Promise<Browser> {
  const own = process.env.OUTREACH_CHROME;
  if (own && existsSync(own)) return puppeteer.launch({ executablePath: own, headless: 'shell', args: ['--no-sandbox'] });
  const chromium = (await import('@sparticuz/chromium')).default;
  const program = await chromium.executablePath(), font = '/tmp/fonts/page-symbols.ttf';
  // Without this font a star or a tick on their page becomes an empty box in the picture.
  try { if (!existsSync(font)) { mkdirSync('/tmp/fonts', { recursive: true }); writeFileSync(font, Buffer.from(SYMBOLS, 'base64')); } } catch { /* the pictures still work without it */ }
  return puppeteer.launch({ executablePath: program, headless: 'shell', args: chromium.args.filter((x) => x !== '--disable-web-security'), timeout: 25_000 });
}

// Runs inside the page: every visible line of text with its place, in picture pixels.
const lines = (left: number, top: number, w: number, h: number, scale: number, most = 80): Line[] => {
  const out: Line[] = [], seen = new Set<string>();
  for (const own1 of Array.from(document.body.querySelectorAll('*'))) {
    if (out.length >= most) break;
    let el = own1;
    // Some pages put every word in its own element. Those words belong to the line that holds them.
    while (/^inline/.test(getComputedStyle(el).display) && !/\s/.test((el.textContent || '').trim()) && el.parentElement && el.parentElement !== document.body && (el.parentElement.textContent || '').length < 300) el = el.parentElement;
    if (el !== own1 && !Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim())) { const t = ((el as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim(), r = el.getBoundingClientRect(), x = r.left + scrollX - left, y = r.top + scrollY - top; if (t.length > 1 && !seen.has(t) && r.height > 8 && r.height < 500 && x >= -4 && y >= -4 && x + r.width <= w + 6 && y + r.height <= h + 6) { seen.add(t); out.push({ t: t.slice(0, 140), r: [x, y, x + r.width, y + r.height].map((n) => Math.round(n * scale)) as Line['r'] }); } continue; }
    el = own1;
    if (!Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 1) || /^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(el.tagName)) continue;
    // When an element holds other blocks, only its own words count, not everything inside it.
    const c = getComputedStyle(el), own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && (n.textContent || '').trim()), mixed = Array.from(el.children).some((k) => !/^(inline|none|contents)/.test(getComputedStyle(k).display)), at = document.createRange();
    if (mixed) { at.setStartBefore(own[0]); at.setEndAfter(own[0]); } else at.selectNodeContents(el); // the words themselves, not the whole width of their box
    const t = ((mixed ? own[0].textContent : (el as HTMLElement).innerText) || '').replace(/\s+/g, ' ').trim(), r = at.getBoundingClientRect();
    const x = r.left + scrollX - left, y = r.top + scrollY - top;
    if (t.length < 2 || seen.has(t) || r.width < 8 || r.height < 8 || r.height > 700 || c.visibility === 'hidden' || Number(c.opacity) < 0.2 || x < -4 || y < -4 || x + r.width > w + 6 || y + r.height > h + 6) continue;
    seen.add(t);
    out.push({ t: t.slice(0, 140), r: [x, y, x + r.width, y + r.height].map((n) => Math.round(n * scale)) as Line['r'] });
  }
  return out;
};
const BLOCKED = /just a moment|verify you are human|access denied|checking your browser|attention required|you.?ve been blocked/i;

type Shot = Omit<Page, 'file'> & { jpg: Uint8Array };
/** From the front page, up to two of its own pages that the script is most likely about. */
async function further(tab: Tab, say: string): Promise<string[]> {
  const all = await tab.evaluate(() => Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).map((x) => ({ t: (x.innerText || '').trim().slice(0, 60), u: x.href.split('#')[0] })));
  const here = new URL(tab.url()), words = say.toLowerCase(), scores = new Map<string, number>();
  for (const { t, u } of all) {
    if (!URL.canParse(u)) continue;
    const at = new URL(u), text = `${t} ${at.pathname}`.toLowerCase();
    if (at.hostname !== here.hostname || at.pathname === here.pathname || at.pathname.length < 2 || /\.(pdf|jpe?g|png)$/.test(at.pathname)) continue;
    let n = 0;
    for (const [topic, link] of [[/estimate|quote/, /estimate|quote/], [/promotion|special|offer|coupon|discount/, /promotion|special|offer|coupon|discount/], [/financ|apr|percent/, /financ/], [/emergency/, /emergency/], [/schedul|book/, /schedul|book/], [/form|contact|call(ed)? back|callback/, /contact/]] as const) if (link.test(text)) n += topic.test(words) ? 3 : 0;
    if (n) scores.set(at.origin + at.pathname, Math.max(n, scores.get(at.origin + at.pathname) || 0));
  }
  return [...scores].sort((x, y) => y[1] - x[1]).slice(0, 2).map(([u]) => u);
}
/** What to look for on a long page: the words, numbers and dates of the script's own point, without the offer at its end. */
export function points(say: string): string[] {
  const t = say.split(/here.?s what we offer/i)[0].toLowerCase(), skip = /^(this|that|with|from|your|here|have|what|then|they|them|there|when|will|adam|victory|sync|quick|video|about|only|click|through|says|page|site|website|careful|homeowner|change|works|again|someone|people|right|still)$/;
  const out = new Set((t.match(/[a-z]{4,}|\d[\d,.]*\d|\d{2,}/g) || []).filter((x) => !skip.test(x)));
  if (/zero|percent/.test(t)) out.add('0%');
  const months = 'january february march april may june july august september october november december'.split(' ');
  for (const [, m, d] of t.matchAll(/(january|february|march|april|may|june|july|august|september|october|november|december) (\d{1,2})/g)) out.add(`${months.indexOf(m) + 1}/${d}/`);
  if (/small print|expire|end(s|ed)? (that|the|this)|until/.test(t)) out.add('expire');
  return [...out];
}
/** Where a picture of a long page should start, so it shows what the script talks about. A date or a number counts most, and the top wins unless another part fits clearly better. */
export function start(all: Line[], say: string, height: number): number {
  const want = points(say), score = (from: number) => { const t = all.filter((l) => l.r[1] >= from && l.r[3] <= from + height).map((l) => l.t.toLowerCase()).join(' '); return want.reduce((n, x) => n + (t.includes(x) ? (/\d|expire/.test(x) ? 3 : 1) : 0), 0); };
  let best = 0, most = score(0) + 3;
  for (const l of all) { const from = Math.max(0, l.r[1] - 40), n = score(from); if (n > most) { most = n; best = from; } }
  return best;
}
// Runs inside the page: how many pairs of words are painted over each other, or run off the side. A page that isn't laid out for this width shows many.
const mess = async (w: number, far: number): Promise<number> => {
  type Box = { el: Element; r: number[] }; const all: Box[] = []; let cut = 0;
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    if (all.length >= 160) break;
    if (/^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(el.tagName) || !Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 2)) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
    const at = document.createRange(); at.selectNodeContents(el); const b = at.getBoundingClientRect(), y = b.top + scrollY;
    if (b.width < 12 || b.height < 8 || y > far || y < 0 || b.left > w - 8 || b.right < 8) continue;
    if (b.right > w + 14 && getComputedStyle(el).position !== 'fixed') cut++;
    all.push({ el, r: [b.left, y, b.right, b.bottom + scrollY] });
  }
  let n = 0;
  for (let i = 0; i < all.length && n < 9; i++) for (let k = i + 1; k < all.length && n < 9; k++) {
    const a = all[i], b = all[k]; if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const x0 = Math.max(a.r[0], b.r[0]), x1 = Math.min(a.r[2], b.r[2]), y0 = Math.max(a.r[1], b.r[1]), y1 = Math.min(a.r[3], b.r[3]); if (x1 - x0 < 10 || y1 - y0 < 6) continue;
    // Only what is really seen counts: words behind a solid box are hidden, not mixed up.
    scrollTo(0, Math.max(0, (y0 + y1) / 2 - innerHeight / 2)); await new Promise((d) => requestAnimationFrame(d));
    const seen: Element[] = [];
    for (const e of document.elementsFromPoint((x0 + x1) / 2, (y0 + y1) / 2 - scrollY)) { seen.push(e); const c = getComputedStyle(e); if (/^(IMG|VIDEO|CANVAS)$/.test(e.tagName) || c.backgroundImage !== 'none' || !/rgba?\((\d+, ){3}0(\.[0-8]\d*)?\)|transparent/.test(c.backgroundColor)) break; }
    if (seen.some((e) => a.el.contains(e)) && seen.some((e) => b.el.contains(e))) n++;
  }
  scrollTo(0, 0); return n + Math.floor(cut / 3);
};
/** Phone first, since most owners look on one. A page that comes out mixed up on a phone is shown the way a tablet or a computer shows it. */
const WIDTHS = [[412, 2], [834, 1.5], [1280, 1]] as const;
/** The same browser, saying that it is a phone, so that sites send their phone page. */
export const phone = (ua: string) => ua.replace(/\([^)]*\)/, '(Linux; Android 14; Mobile)').replace(/ Safari\//, ' Mobile Safari/');
async function site(tab: Tab, url: string, say: string): Promise<Shot> {
  await tab.setUserAgent(phone(await tab.browser().userAgent()));
  const wide = (i: number) => tab.setViewport({ width: WIDTHS[i][0], height: i ? 1000 : 560, deviceScaleFactor: WIDTHS[i][1], isMobile: true, hasTouch: true });
  await wide(0);
  const r = await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: 15_000 });
  if (!r || r.status() >= 400) throw new Error(`answered ${r?.status() || 'nothing'}`);
  const settle = async () => {
    await tab.waitForNetworkIdle({ idleTime: 600, timeout: 3500 }).catch(() => {});
    await tab.evaluate(async () => { for (let y = 0; y < 2600; y += 500) { scrollTo(0, y); await new Promise((d) => setTimeout(d, 90)); } scrollTo(0, 0); await Promise.race([document.fonts.ready, new Promise((d) => setTimeout(d, 1500))]); });
    await tab.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) if (/^(fixed|sticky)$/.test(getComputedStyle(el).position)) { const b = el.getBoundingClientRect(), fixed = getComputedStyle(el).position === 'fixed'; if (fixed && (b.height > innerHeight * 0.28 || b.top > innerHeight * 0.4)) el.style.setProperty('display', 'none', 'important'); else if (!fixed) el.style.setProperty('position', 'relative', 'important'); } });
    await new Promise((d) => setTimeout(d, 500));
  };
  await settle();
  // The words of the page decide where the picture starts, and then the part that will be shown has to be clean.
  const place = async (w: number, max: number) => { const tall = Math.min(14_000, await tab.evaluate(() => Math.max(560, document.documentElement.scrollHeight))), h = Math.min(max, tall);
    return { h, from: tall > h ? Math.min(tall - h, start(await tab.evaluate(lines, 0, 0, w, tall, 1, 400), say, h)) : 0 }; };
  let i = 0, best = 0, least = 99;
  for (; i < WIDTHS.length; i++) {
    if (i) { await wide(i); await new Promise((d) => setTimeout(d, 700)); await settle(); }
    const bad = await tab.evaluate(mess, WIDTHS[i][0], 5000);
    if (bad < least) { least = bad; best = i; }
    if (bad < 2) break;
  }
  if (least > 5) throw new Error(`its words lie on top of each other (${least})`);
  if (best !== Math.min(i, WIDTHS.length - 1)) { await wide(best); await new Promise((d) => setTimeout(d, 700)); }
  const [w, scale] = WIDTHS[best], { h, from } = await place(w, best ? 2400 : 2600);
  if (from) { await tab.evaluate(async (y) => { for (let n = 0; n < 6; n++) { scrollTo(0, y + n * 450); await new Promise((d) => setTimeout(d, 90)); } scrollTo(0, 0); }, from); await new Promise((d) => setTimeout(d, 300)); }
  const list = await tab.evaluate(lines, 0, from, w, h, scale);
  if (list.length < 3) throw new Error(`only ${list.length} lines of text`);
  if (BLOCKED.test(list.slice(0, 6).map((l) => l.t).join(' '))) throw new Error('asks for a check');
  const jpg = await tab.screenshot({ type: 'jpeg', quality: 82, clip: { x: 0, y: from, width: w, height: h }, captureBeyondViewport: true });
  return { url, w: Math.round(w * scale), h: Math.round(h * scale), lines: list, jpg };
}
/** Pages that don't open are left out, so the video never shows a made-up picture. */
export async function pictures(a: About, save: (n: number, jpg: Uint8Array) => Promise<string>): Promise<{ pages: Page[]; missed: string }> {
  // One page after another, each in a fresh browser, inside a fixed time: the server has little memory, and one heavy page must not take the others down.
  type Stop = { url: string; home?: boolean; again?: boolean };
  const end = Date.now() + 72_000, shots: Shot[] = [], missed: string[] = [], todo: Stop[] = addresses(a);
  while (todo.length && shots.length < 4 && Date.now() < end) {
    const t = todo.shift() as Stop, from = Date.now();
    let browser: Browser | null = null, at = 'start', clock: NodeJS.Timeout | undefined;
    try {
      browser = await open();
      const late = new Promise<never>((_, no) => { clock = setTimeout(() => no(new Error('too slow')), 32_000); });
      late.catch(() => {});
      at = 'open';
      const tab = await browser.newPage(), cdp = await tab.createCDPSession();
      await cdp.send('Network.enable'); await cdp.send('Network.setBlockedURLs', { urls: ['*.mp4*', '*.webm*', '*.m3u8*', '*.mov*'] });
      const shot = await Promise.race([site(tab, t.url, a.say), late]);
      shots.push(shot);
      if (t.home) todo.push(...(await Promise.race([further(tab, a.say), late])).map((url) => ({ url })));
    } catch (e) {
      console.error('Video picture', `${Date.now() - from} ms`, e instanceof Error ? e.message.slice(0, 160) : '');
      missed.push(`${new URL(t.url).pathname} ${at} ${Math.round((Date.now() - from) / 1000)}s ${e instanceof Error ? e.message.split('\n')[0].slice(0, 100) : ''}`);
      if (!t.again && !/answered 4|asks for a check|on top of each other/.test(e instanceof Error ? e.message : '') && Date.now() - from < 20_000) todo.unshift({ ...t, again: true });
    } finally {
      clearTimeout(clock);
      if (browser) await Promise.race([browser.close().catch(() => {}), new Promise((d) => setTimeout(d, 2000))]);
      if (browser?.process()?.exitCode === null) browser.process()?.kill('SIGKILL');
    }
  }
  const pages = await Promise.all(shots.map(async ({ jpg, ...p }, i) => ({ ...p, file: await save(i + 1, jpg) })));
  return { pages, missed: missed.join('; ') };
}
