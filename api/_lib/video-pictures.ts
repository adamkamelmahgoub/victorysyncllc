/** Takes pictures of the owner's own pages, and of the ad when Facebook shows it, with the place of every line of text. */
import { existsSync } from 'node:fs';
import puppeteer, { type Browser, type Page as Tab } from 'puppeteer-core';
import type { About, Line, Page } from './video-scenes.js';

const clean = (u: string) => u.replace(/[).,;]+$/, '');
/** Only the company's own website and the public ad page, never an address from anywhere else. */
export function addresses(a: About): { url: string; ad?: boolean }[] {
  const site = (a.w || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const all = `${a.show || ''} ${Object.values(a.links || {}).join(' ')}`.match(/https?:\/\/[^\s"'<>]+/g)?.map(clean).filter((u) => URL.canParse(u)) || [];
  const own = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(site) ? all.filter((u) => { const h = new URL(u); return h.protocol === 'https:' && !h.port && (h.hostname === site || h.hostname.endsWith(`.${site}`)); }) : [];
  const ad = all.find((u) => { const h = new URL(u); return h.hostname === 'www.facebook.com' && h.pathname.startsWith('/ads/library') && /^\d+$/.test(h.searchParams.get('id') || ''); });
  if (!own.length && site.includes('.')) own.push(`https://${site}/`);
  return [...(ad ? [{ url: ad, ad: true }] : []), ...[...new Set(own)].slice(0, 3).map((url) => ({ url }))];
}

async function open(): Promise<Browser> {
  const own = process.env.OUTREACH_CHROME;
  if (own && existsSync(own)) return puppeteer.launch({ executablePath: own, headless: 'shell', args: ['--no-sandbox'] });
  const chromium = (await import('@sparticuz/chromium')).default;
  return puppeteer.launch({ executablePath: await chromium.executablePath(), headless: 'shell', args: chromium.args });
}

// Runs inside the page: every visible line of text with its place, in picture pixels.
const lines = (left: number, top: number, w: number, h: number, scale: number): Line[] => {
  const out: Line[] = [], seen = new Set<string>();
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    if (out.length >= 80) break;
    if (!Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 1) || /^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(el.tagName)) continue;
    // When an element holds other blocks, only its own words count, not everything inside it.
    const c = getComputedStyle(el), own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && (n.textContent || '').trim()), mixed = Array.from(el.children).some((k) => !/^(inline|none|contents)/.test(getComputedStyle(k).display)), at = document.createRange();
    if (mixed) { at.setStartBefore(own[0]); at.setEndAfter(own[0]); }
    const t = ((mixed ? own[0].textContent : (el as HTMLElement).innerText) || '').replace(/\s+/g, ' ').trim(), r = (mixed ? at : el).getBoundingClientRect();
    const x = r.left + scrollX - left, y = r.top + scrollY - top;
    if (t.length < 2 || seen.has(t) || r.width < 8 || r.height < 8 || r.height > 700 || c.visibility === 'hidden' || Number(c.opacity) < 0.2 || x < -4 || y < -4 || x + r.width > w + 6 || y + r.height > h + 6) continue;
    seen.add(t);
    out.push({ t: t.slice(0, 140), r: [x, y, x + r.width, y + r.height].map((n) => Math.round(n * scale)) as Line['r'] });
  }
  return out;
};
const BLOCKED = /just a moment|verify you are human|access denied|checking your browser|attention required|you.?ve been blocked/i;

async function site(tab: Tab, url: string): Promise<Omit<Page, 'file'> & { jpg: Uint8Array } | null> {
  await tab.setViewport({ width: 412, height: 560, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const r = await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
  if (!r || r.status() >= 400) return null;
  await tab.waitForNetworkIdle({ idleTime: 600, timeout: 6000 }).catch(() => {});
  await tab.evaluate(async () => { for (let y = 0; y < 2600; y += 500) { scrollTo(0, y); await new Promise((d) => setTimeout(d, 90)); } scrollTo(0, 0); });
  await tab.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) if (getComputedStyle(el).position === 'fixed') { const b = el.getBoundingClientRect(); if (b.height > innerHeight * 0.28 || b.top > innerHeight * 0.4) el.style.setProperty('display', 'none', 'important'); } });
  await new Promise((d) => setTimeout(d, 500));
  const h = Math.min(2600, await tab.evaluate(() => Math.max(560, document.documentElement.scrollHeight))), list = await tab.evaluate(lines, 0, 0, 412, h, 2);
  if (list.length < 3 || BLOCKED.test(list.slice(0, 6).map((l) => l.t).join(' '))) return null;
  const jpg = await tab.screenshot({ type: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: 412, height: h }, captureBeyondViewport: true });
  return { url, w: 824, h: h * 2, lines: list, jpg };
}
async function advert(tab: Tab, url: string): Promise<Omit<Page, 'file'> & { jpg: Uint8Array } | null> {
  await tab.setViewport({ width: 1100, height: 1300, deviceScaleFactor: 2 });
  await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
  await tab.waitForFunction(() => /Library ID/.test(document.body.innerText) && /Sponsored/.test(document.body.innerText), { timeout: 9000 });
  await new Promise((d) => setTimeout(d, 1200));
  const box = await tab.evaluate(() => {
    let el = Array.from(document.querySelectorAll<HTMLElement>('body *')).find((e) => e.childElementCount === 0 && e.textContent?.trim() === 'Sponsored') || null;
    while (el && !(el.offsetWidth > 280 && el.offsetHeight > 320)) el = el.parentElement;
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.left + scrollX, y: b.top + scrollY, width: b.width, height: Math.min(b.height, 1100) };
  });
  if (!box || box.width > 900) return null;
  const list = await tab.evaluate(lines, box.x, box.y, box.width, box.height, 2);
  if (list.length < 2) return null;
  return { url, ad: true, w: Math.round(box.width * 2), h: Math.round(box.height * 2), lines: list, jpg: await tab.screenshot({ type: 'jpeg', quality: 84, clip: box, captureBeyondViewport: true }) };
}

/** Pages that don't open are left out, so the video never shows a made-up picture. */
export async function pictures(a: About, save: (n: number, jpg: Uint8Array) => Promise<string>): Promise<Page[]> {
  const browser = await open();
  try {
    const got = await Promise.all(addresses(a).map(async (t) => {
      const tab = await browser.newPage();
      try { return await (t.ad ? advert(tab, t.url) : site(tab, t.url)); } catch (e) { console.error('Video picture', t.ad ? 'ad' : 'site', e instanceof Error ? e.name : ''); return null; } finally { await tab.close().catch(() => {}); }
    }));
    return await Promise.all(got.filter((p) => p !== null).map(async ({ jpg, ...p }, i) => ({ ...p, file: await save(i + 1, jpg) })));
  } finally { await browser.close().catch(() => {}); }
}
