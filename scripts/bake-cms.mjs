// Applies edits published in client/public/cms/content.json to the finished HTML, using the same code as the editor preview.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';

export async function bakeCms(pages, edits, root) {
  const bundle = await build({ entryPoints: [join(root, 'client', 'src', 'lib', 'cms.ts')], bundle: true, format: 'iife', globalName: 'Cms', write: false });
  const code = bundle.outputFiles[0].text;
  let executablePath = process.env.CHROME_PATH || ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
  let args = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'];
  let headless = true;
  if (!executablePath && process.platform === 'linux') {
    const chromium = (await import('@sparticuz/chromium')).default;
    executablePath = await chromium.executablePath();
    args = chromium.args;
    headless = 'shell';
  }
  if (!executablePath) throw new Error('Publishing CMS edits needs Chrome or Chromium. Set CHROME_PATH.');
  const browser = await puppeteer.launch({ executablePath, headless, args });
  try {
    const tab = await browser.newPage();
    for (const [path, html] of pages) {
      // Parse without running the page's own scripts, then apply the edits for this route to that copy.
      pages.set(path, await tab.evaluate((source, content, route, script) => {
        const parsed = new DOMParser().parseFromString(source, 'text/html');
        const cms = new Function('document', `${script};return Cms;`)(parsed);
        cms.applyCms(cms.safeContent(content), route);
        return '<!DOCTYPE html>\n' + parsed.documentElement.outerHTML + '\n';
      }, html, edits, path, code));
    }
  } finally { await browser.close(); }
}
