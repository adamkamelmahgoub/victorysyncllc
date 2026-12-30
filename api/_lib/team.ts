/** The login and page frame shared by the team's private pages. It's the same login as /cms. */
import { createHash, timingSafeEqual } from 'node:crypto';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
export const privateHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/** The answer to send when someone may not see the page, or null when they may. */
export function refuse(request: Request): Response | null {
  const user = process.env.CMS_ADMIN_USER, password = process.env.CMS_ADMIN_PASSWORD, header = request.headers.get('authorization') || '';
  if (!user || !password || !process.env.SUPABASE_SECRET_KEY) return new Response('This page is not set up yet.', { status: 503, headers: privateHeaders });
  if (header.startsWith('Basic ')) {
    const [given, ...rest] = Buffer.from(header.slice(6), 'base64').toString().split(':');
    const a = same(given, user), b = same(rest.join(':'), password);
    if (a && b) return null;
  }
  return new Response('Authentication required.', { status: 401, headers: { ...privateHeaders, 'WWW-Authenticate': 'Basic realm="VictorySync CMS", charset="UTF-8"' } });
}

export function teamPage(title: string, current: 'clients' | 'link', body: string, css = ''): Response {
  const tab = (href: string, name: string, on: boolean) => `<a href="${href}"${on ? ' aria-current="page"' : ''}>${name}</a>`;
  return new Response(`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | VictorySync</title>
<style>@font-face{font-family:"Mona Sans";src:url(/ads-and-calling/mona-sans.woff2) format("woff2");font-weight:200 900}
:root{--ink:#0a0f1e;--mute:#565d74;--line:#d5d8e3;--violet:#5230d6}*{box-sizing:border-box}body{font:16px/1.5 "Mona Sans",system-ui,sans-serif;color:var(--ink);background:#f5f6f9;margin:0}header{background:#fff;border-bottom:1px solid var(--line);padding:16px clamp(18px,4vw,56px);display:flex;flex-wrap:wrap;gap:10px 28px;align-items:center}header b{display:flex;align-items:center;gap:10px;font-size:19px;letter-spacing:-.03em;margin-right:auto}header img{width:32px;height:24px}header a{color:var(--mute);text-decoration:none;font-weight:600;padding:6px 0;border-bottom:2px solid transparent}header a[aria-current]{color:var(--ink);border-color:#6a48f2}
main{padding:clamp(28px,5vw,56px) clamp(18px,4vw,56px);max-width:1360px;margin:auto}h1{font-size:clamp(30px,4vw,44px);line-height:1.08;letter-spacing:-.045em;font-weight:600;margin:0}h2{font-size:21px;letter-spacing:-.02em;margin:0}p{margin:8px 0 0}a{color:var(--violet)}:focus-visible{outline:3px solid #6a48f2;outline-offset:2px;border-radius:4px}@media(max-width:480px){header b{flex-basis:100%}}${css}</style>
<header><b><img src="/vs-logo-email.png" alt="">VictorySync</b>${tab('/sign-ups', 'Clients', current === 'clients')}${tab('/audit-link', 'Half-price link', current === 'link')}</header><main>${body}</main></html>`, { headers: privateHeaders });
}
