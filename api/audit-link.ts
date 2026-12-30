/** /audit-link: a small page for the team, behind the same login as /cms. Makes a half-price sign up link after an audit. */
import { createHash, timingSafeEqual } from 'node:crypto';
import { addDays, makeAuditLink, readAuditLink, today } from './_lib/auditLink.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

function allowed(request: Request): boolean {
  const user = process.env.CMS_ADMIN_USER, password = process.env.CMS_ADMIN_PASSWORD;
  const header = request.headers.get('authorization') || '';
  if (!user || !password || !header.startsWith('Basic ')) return false;
  const [given, ...rest] = Buffer.from(header.slice(6), 'base64').toString().split(':');
  const a = same(given, user), b = same(rest.join(':'), password);
  return a && b;
}
const nice = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

export function GET(request: Request): Response {
  if (!process.env.CMS_ADMIN_USER || !process.env.CMS_ADMIN_PASSWORD || !process.env.SUPABASE_SECRET_KEY) return new Response('This page is not set up yet.', { status: 503, headers });
  if (!allowed(request)) return new Response('Authentication required.', { status: 401, headers: { ...headers, 'WWW-Authenticate': 'Basic realm="VictorySync CMS", charset="UTF-8"' } });
  const q = new URL(request.url, 'https://www.victorysync.com').searchParams;
  const company = (q.get('company') || '').trim().slice(0, 120), day = q.get('audit') || today();
  const fits = /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today() && addDays(day, 7) >= today();
  let result = '';
  if (company && !fits) result = '<p role="alert"><b>That audit isn’t in the last 7 days</b>, so there’s no half-price link for it.</p>';
  else if (company) {
    const token = makeAuditLink(company, day), link = `https://www.victorysync.com/ads-and-calling?audit=${token}#signup`;
    result = `<section><h2>Link for ${esc(company)}</h2><p>Half-price package setup until the end of ${nice(readAuditLink(token)!.until)}, New Jersey time. Click the box, copy it and send it to them.</p><textarea readonly rows="4" aria-label="Half-price link">${esc(link)}</textarea></section>`;
  }
  return new Response(`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Half-price link | VictorySync</title>
<style>body{font:17px/1.5 system-ui,sans-serif;color:#14162b;background:#f5f6f9;margin:0;padding:48px 20px}main{max-width:520px;margin:auto;display:grid;gap:24px}h1{font-size:32px;line-height:1.15;margin:0}h2{font-size:21px;margin:0}p{margin:6px 0 0}form{display:grid;gap:16px}label{display:grid;gap:6px;font-weight:600}input,textarea{font:inherit;padding:12px;border:1px solid #9aa0b5;border-radius:10px;background:#fff;color:inherit;width:100%;box-sizing:border-box}textarea{margin-top:12px;font-size:15px;word-break:break-all;user-select:all}button{font:inherit;font-weight:600;padding:14px;border:0;border-radius:10px;background:#14162b;color:#fff;cursor:pointer}:focus-visible{outline:3px solid #6e56cf;outline-offset:2px}</style>
<main><div><h1>Half-price link after an audit</h1><p>It halves the setup fee of Starter, Scale or Domination for 7 days from the audit. Add-ons stay at full price.</p></div>
<form method="get" action="/audit-link"><label>Business name<input name="company" required maxlength="120" value="${esc(company)}"></label><label>Day of the audit<input type="date" name="audit" required max="${today()}" value="${esc(day)}"></label><button>Make the link</button></form>${result}</main></html>`, { headers });
}
