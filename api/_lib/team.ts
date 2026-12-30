/** The login and page frame shared by the team's private pages. The login is a code sent by email. */
import { PAGES, ready, signedIn } from './teamLogin.js';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
export const privateHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
/** The sign-in page to send when someone may not see the page, or null when they may. */
export function refuse(request: Request): Response | null {
  if (signedIn(request)) return null;
  const path = new URL(request.url, 'https://www.victorysync.com').pathname.replace(/^\/api(?=\/)/, '');
  return signInPage(PAGES.includes(path) ? path : PAGES[0], 'email', ready() ? '' : 'This page is not set up yet.', ready() ? 401 : 503);
}

export function signInPage(next: string, step: 'email' | 'code', problem = '', status = 200, cookies: string[] = []): Response {
  const alert = problem && `<p class="no" role="alert">${esc(problem)}</p>`, hidden = (s: string) => `<input type="hidden" name="step" value="${s}"><input type="hidden" name="next" value="${esc(next)}">`;
  const body = step === 'email'
    ? `<h1>Sign in</h1><p>We’ll email you a code to open your private pages.</p>${alert}<form method="post" action="/api/team-sign-in">${hidden('email')}<label>Work email<input type="email" name="email" required maxlength="200" autocomplete="email" autofocus></label><button>Email me a code</button></form>`
    : `<h1>Enter your code</h1><p>If that address can open these pages, an 8-digit code is on its way. It works for 10 minutes.</p>${alert}<form method="post" action="/api/team-sign-in">${hidden('code')}<label>Code from the email<input class="code" name="code" required maxlength="12" inputmode="numeric" autocomplete="one-time-code" autofocus></label><button>Sign in</button></form><p>No email after a minute? <a href="${esc(next)}">Check the address and ask again</a>.</p>`;
  const answer = page('Sign in', '', `<div class="in">${body}</div>`, `.in{max-width:440px}.no{color:#a8231b;font-weight:600}${FORM}form{margin:24px 0}.code{font-size:24px;letter-spacing:.12em}`, status);
  cookies.forEach((c) => answer.headers.append('Set-Cookie', c));
  return answer;
}

export const FORM = 'form{display:grid;gap:16px}label{display:grid;gap:6px;font-weight:600}input,textarea{font:inherit;padding:12px;border:1px solid #9aa0b5;border-radius:10px;background:#fff;color:inherit;width:100%}main button{font:inherit;font-weight:600;padding:14px;border:0;border-radius:999px;background:#6a48f2;color:#fff;cursor:pointer}';

export function teamPage(title: string, current: 'clients' | 'link', body: string, css = ''): Response {
  const tab = (href: string, name: string, on: boolean) => `<a href="${href}"${on ? ' aria-current="page"' : ''}>${name}</a>`;
  return page(title, `${tab('/sign-ups', 'Clients', current === 'clients')}${tab('/audit-link', 'Half-price link', current === 'link')}<form class="out" method="post" action="/api/team-sign-in"><input type="hidden" name="step" value="out"><button>Sign out</button></form>`, body, css);
}

function page(title: string, menu: string, body: string, css: string, status = 200): Response {
  return new Response(`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | VictorySync</title>
<style>@font-face{font-family:"Mona Sans";src:url(/ads-and-calling/mona-sans.woff2) format("woff2");font-weight:200 900}
:root{--ink:#0a0f1e;--mute:#565d74;--line:#d5d8e3;--violet:#5230d6}*{box-sizing:border-box}body{font:16px/1.5 "Mona Sans",system-ui,sans-serif;color:var(--ink);background:#f5f6f9;margin:0}header{background:#fff;border-bottom:1px solid var(--line);padding:16px clamp(18px,4vw,56px);display:flex;flex-wrap:wrap;gap:10px 28px;align-items:center}header b{display:flex;align-items:center;gap:10px;font-size:19px;letter-spacing:-.03em;margin-right:auto}header img{width:32px;height:24px}header a{color:var(--mute);text-decoration:none;font-weight:600;padding:6px 0;border-bottom:2px solid transparent}header a[aria-current]{color:var(--ink);border-color:#6a48f2}
main{padding:clamp(28px,5vw,56px) clamp(18px,4vw,56px);max-width:1360px;margin:auto}h1{font-size:clamp(30px,4vw,44px);line-height:1.08;letter-spacing:-.045em;font-weight:600;margin:0}h2{font-size:21px;letter-spacing:-.02em;margin:0}p{margin:8px 0 0}a{color:var(--violet)}:focus-visible{outline:3px solid #6a48f2;outline-offset:2px;border-radius:4px}header .out{display:block;margin:0}.out button{font:inherit;font-weight:600;color:var(--mute);background:none;border:0;padding:6px 0;cursor:pointer}@media(max-width:480px){header b{flex-basis:100%}}${css}</style>
<header><b><img src="/vs-logo-email.png" alt="">VictorySync</b>${menu}</header><main>${body}</main></html>`, { status, headers: privateHeaders });
}
