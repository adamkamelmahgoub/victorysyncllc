/** Takes pictures of the owner's own pages, with the place of every line of text. Facebook refuses this server, so an ad is shown by its own words instead. */
import { existsSync } from 'node:fs';
import puppeteer, { type Browser, type Page as Tab } from 'puppeteer-core';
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
  return puppeteer.launch({ executablePath: await chromium.executablePath(), headless: 'shell', args: chromium.args.filter((x) => x !== '--disable-web-security'), timeout: 25_000 });
}

// Runs inside the page: every visible line of text with its place, in picture pixels.
const lines = (left: number, top: number, w: number, h: number, scale: number): Line[] => {
  const out: Line[] = [], seen = new Set<string>();
  for (const own1 of Array.from(document.body.querySelectorAll('*'))) {
    if (out.length >= 80) break;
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
async function site(tab: Tab, url: string): Promise<Shot | null> {
  await tab.setViewport({ width: 412, height: 560, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const r = await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: 15_000 });
  if (!r || r.status() >= 400) return null;
  await tab.waitForNetworkIdle({ idleTime: 600, timeout: 3500 }).catch(() => {});
  await tab.evaluate(async () => { for (let y = 0; y < 2600; y += 500) { scrollTo(0, y); await new Promise((d) => setTimeout(d, 90)); } scrollTo(0, 0); });
  await tab.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) if (getComputedStyle(el).position === 'fixed') { const b = el.getBoundingClientRect(); if (b.height > innerHeight * 0.28 || b.top > innerHeight * 0.4) el.style.setProperty('display', 'none', 'important'); } });
  await new Promise((d) => setTimeout(d, 500));
  const h = Math.min(2600, await tab.evaluate(() => Math.max(560, document.documentElement.scrollHeight))), list = await tab.evaluate(lines, 0, 0, 412, h, 2);
  if (list.length < 3 || BLOCKED.test(list.slice(0, 6).map((l) => l.t).join(' '))) return null;
  const jpg = await tab.screenshot({ type: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: 412, height: h }, captureBeyondViewport: true });
  return { url, w: 824, h: h * 2, lines: list, jpg };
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
      const late = new Promise<never>((_, no) => { clock = setTimeout(() => no(new Error('too slow')), 25_000); });
      late.catch(() => {});
      at = 'open';
      const tab = await browser.newPage(), cdp = await tab.createCDPSession();
      await cdp.send('Network.enable'); await cdp.send('Network.setBlockedURLs', { urls: ['*.mp4*', '*.webm*', '*.m3u8*', '*.mov*'] });
      const shot = await Promise.race([site(tab, t.url), late]);
      if (shot) shots.push(shot); else missed.push('a page was empty or refused');
      if (shot && t.home) todo.push(...(await Promise.race([further(tab, a.say), late])).map((url) => ({ url })));
    } catch (e) {
      console.error('Video picture', `${Date.now() - from} ms`, e instanceof Error ? e.message.slice(0, 160) : '');
      missed.push(`${at} ${Math.round((Date.now() - from) / 1000)}s ${e instanceof Error ? e.message.split('\n')[0].slice(0, 100) : ''}`);
      if (!t.again && Date.now() - from < 20_000) todo.unshift({ ...t, again: true });
    } finally {
      clearTimeout(clock);
      if (browser) await Promise.race([browser.close().catch(() => {}), new Promise((d) => setTimeout(d, 2000))]);
      if (browser?.process()?.exitCode === null) browser.process()?.kill('SIGKILL');
    }
  }
  const pages = await Promise.all(shots.map(async ({ jpg, ...p }, i) => ({ ...p, file: await save(i + 1, jpg) })));
  return { pages, missed: missed.join('; ') };
}
