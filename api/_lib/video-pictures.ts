/** Takes pictures of the owner's own pages, and of the ad when Facebook shows it, with the place of every line of text. */
import { existsSync } from 'node:fs';
import puppeteer, { type Browser, type Page as Tab } from 'puppeteer-core';
import type { About, Line, Page } from './video-scenes.js';

const clean = (u: string) => u.replace(/[).,;]+$/, '');
/** Only the company's own website and the public ad page, never an address from anywhere else. */
export function addresses(a: About): { url: string; ad?: boolean; home?: boolean }[] {
  const site = (a.w || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const all = `${a.show || ''} ${Object.values(a.links || {}).join(' ')}`.match(/https?:\/\/[^\s"'<>]+/g)?.map(clean).filter((u) => URL.canParse(u)) || [];
  const own = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(site) ? all.filter((u) => { const h = new URL(u); return h.protocol === 'https:' && !h.port && (h.hostname === site || h.hostname.endsWith(`.${site}`)); }) : [];
  const ad = all.find((u) => { const h = new URL(u); return h.hostname === 'www.facebook.com' && h.pathname.startsWith('/ads/library') && /^\d+$/.test(h.searchParams.get('id') || ''); });
  const start = [...new Set(own)].slice(0, 3).map((url) => ({ url }));
  return [...(ad ? [{ url: ad, ad: true }] : []), ...(start.length || !site.includes('.') ? start : [{ url: `https://${site}/`, home: true }])];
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
async function advert(tab: Tab, url: string): Promise<Shot | null> {
  await tab.setViewport({ width: 1100, height: 1300, deviceScaleFactor: 2 });
  const r = await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: 15_000 });
  if (!r || r.status() >= 400) throw new Error(`Facebook answered ${r?.status() || 'nothing'}`);
  await tab.waitForFunction(() => /Library ID/.test(document.body.innerText) && /Sponsored/.test(document.body.innerText), { timeout: 13_000 }).catch(async () => { throw new Error(`Facebook showed: ${await tab.evaluate(() => `${document.title} ${document.body.innerText.replace(/\s+/g, ' ').slice(0, 70)}`)}`); });
  await new Promise((d) => setTimeout(d, 1200));
  // An address with one ad's number opens it in a window over the page. The same ad is on the page below, so that window goes.
  await tab.keyboard.press('Escape');
  await new Promise((d) => setTimeout(d, 700));
  const box = await tab.evaluate(() => {
    const names = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((e) => e.childElementCount === 0 && e.textContent?.trim() === 'Sponsored');
    let el: HTMLElement | null = names.find((e) => !e.closest('[role=dialog]')) || names[0] || null;
    for (const e of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      if (el && e.contains(el)) continue;
      const b = e.getBoundingClientRect(), c = getComputedStyle(e);
      if (e.getAttribute('role') === 'dialog' || (/fixed|absolute/.test(c.position) && b.width > innerWidth * 0.9 && b.height > innerHeight * 0.8)) e.style.setProperty('display', 'none', 'important');
    }
    while (el && !(el.offsetWidth > 280 && el.offsetHeight > 320)) el = el.parentElement;
    if (!el) return null;
    // Nothing may still lie over the ad.
    el.style.position = 'relative'; el.style.zIndex = '2147483647'; el.style.background = '#fff';
    const b = el.getBoundingClientRect();
    return { x: b.left + scrollX, y: b.top + scrollY, width: b.width, height: Math.min(b.height, 1100) };
  });
  if (!box || box.width > 900) return null;
  const list = await tab.evaluate(lines, box.x, box.y, box.width, box.height, 2);
  if (list.length < 2) return null;
  return { url, ad: true, w: Math.round(box.width * 2), h: Math.round(box.height * 2), lines: list, jpg: await tab.screenshot({ type: 'jpeg', quality: 84, clip: box, captureBeyondViewport: true }) };
}

/** Pages that don't open are left out, so the video never shows a made-up picture. */
export async function pictures(a: About, save: (n: number, jpg: Uint8Array) => Promise<string>): Promise<{ pages: Page[]; missed: string }> {
  // One page after another, each in a fresh browser, inside a fixed time: the server has little memory, and one heavy page must not take the others down.
  type Stop = { url: string; ad?: boolean; home?: boolean; again?: boolean };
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
      const shot = await Promise.race([t.ad ? advert(tab, t.url) : site(tab, t.url), late]);
      if (shot) shots.push(shot); else missed.push(`${t.ad ? 'ad' : 'site'} empty or refused`);
      if (shot && t.home) todo.push(...(await Promise.race([further(tab, a.say), late])).map((url) => ({ url })));
    } catch (e) {
      console.error('Video picture', t.ad ? 'ad' : 'site', `${Date.now() - from} ms`, e instanceof Error ? e.message.slice(0, 160) : '');
      missed.push(`${t.ad ? 'ad' : 'site'} ${at} ${Math.round((Date.now() - from) / 1000)}s ${e instanceof Error ? e.message.split('\n')[0].slice(0, 100) : ''}`);
      if (!t.again && !/answered 4/.test(e instanceof Error ? e.message : '') && Date.now() - from < 20_000) todo.splice(t.ad ? 1 : 0, 0, { ...t, again: true });
    } finally {
      clearTimeout(clock);
      if (browser) await Promise.race([browser.close().catch(() => {}), new Promise((d) => setTimeout(d, 2000))]);
      if (browser?.process()?.exitCode === null) browser.process()?.kill('SIGKILL');
    }
  }
  const pages = await Promise.all(shots.sort((x, y) => Number(Boolean(y.ad)) - Number(Boolean(x.ad))).map(async ({ jpg, ...p }, i) => ({ ...p, file: await save(i + 1, jpg) })));
  return { pages, missed: missed.join('; ') };
}
