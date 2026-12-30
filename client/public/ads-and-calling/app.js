import { PKG, ANS, APPT, REVIVE, DIALER, usd, quote, clean } from './pricing.js';
import { contractHTML, INITIALS, esc, plusDays, day, VERSION } from './contract.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const SITE = /(^|\.)victorysync\.com$/.test(location.hostname);
// Signing and paying work only when the server says everything they need is set up. Otherwise nothing is sent.
const TOKEN = new URLSearchParams(location.search).get('audit') || '';
const server = fetch('/api/signup' + (TOKEN ? '?audit=' + encodeURIComponent(TOKEN) : ''), { signal: AbortSignal.timeout(5000) }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
let LIVE = false, TEST = false, LINK = null; // LINK: the half-price link they opened, if it's a real one

/* ---------- packages and add-ons ---------- */
const setup = pick => { const [pkg, a] = pick.split('+'), at = audit => usd(quote({ pkg, ans: a ? [a] : [], audit }).today); return `${at(false)} setup, or ${at(true)} if you sign within 7 days of your free audit` };
const lead = quote({ pkg: 'scale', ans: ['hours'] });
const COLS = [
  { pick: 'starter', name: 'Starter', m: PKG.starter.m, for: 'Get found on Google and look established. No ads.',
    li: ['Google profile set up, with a post every week', 'Review requests, and a reply to every review', 'Your spot for 3 search terms', '12 Facebook and Instagram posts a month', '1 landing page', 'A report every month'] },
  { pick: 'scale', name: 'Scale', m: PKG.scale.m, for: 'We bring in leads and answer them by text and email. You call them.',
    li: ['Everything in Starter, with 10 search terms', 'Google, Local Services, Facebook and Instagram ads, up to $5,000 a month in ad spend', '6 new ads a month and up to 5 landing pages', 'A text and an email within a minute of a new lead', 'A text back after a missed call', 'Website refresh and local SEO', '20 posts and 8 short videos a month', 'Every lead in one place, and a report and call every two weeks'] },
  { pick: 'scale+hours', name: 'Scale with calling', m: lead.perMonth, on: 1, for: 'We bring in the leads and our people call them. This is the one we’d start with.',
    li: ['Everything in Scale', 'A call to each new lead within 5 minutes', 'We answer your phone', 'Weekdays 8 AM to 6 PM your time', 'Up to 300 calls a month'] },
  { pick: 'domination', name: 'Domination', m: PKG.domination.m, for: 'More ads, any ad budget, and calling at the hours you choose with us.',
    li: ['Everything in Scale', '80 hours a month of answering your phone and calling leads', 'A call to each new lead within 5 minutes, in the hours we agree with you', '8 new ads a month and up to 10 landing pages', 'Any ad budget', 'An account manager, and a report and call every week'] },
];
$('#cols').innerHTML = COLS.map(c => `<div class="col${c.on ? ' on' : ''}"><h3>${c.name}</h3><p class="for">${c.for}</p><p class="amt">${usd(c.m)} <small>a month</small></p><p class="set">${setup(c.pick)}</p><a class="btn ${c.on ? 'w' : 'o'}" href="#signup" data-pick="${c.pick}">Choose ${c.name}</a><details${c.on || innerWidth > 640 ? ' open' : ''}><summary>What you get</summary><ul>${c.li.map(x => `<li>${x}</li>`).join('')}</ul></details></div>`).join('');

const item = (x, price) => `<div class="it"><div><b>${x.name}</b><p>${x.about}</p></div><p class="c">${price}</p></div>`;
const mo = x => `${usd(x.m)} a month<small>${x.s ? usd(x.s) + ' setup' : 'no setup fee'}</small>`;
$('#groups').innerHTML = [
  ['Answer your phone', Object.values(ANS).map(x => item(x, mo(x)))],
  ['Book estimates for you', Object.values(APPT).map(x => item({ ...x, name: x.name.replace('Appointment setting, p', 'P').replace('Appointment setting, f', 'F') }, mo(x)))],
  ['Bring back old leads', Object.values(REVIVE).map(x => item({ ...x, about: x.about + ' We call, text and email them.' }, `${usd(x.p)}<small>one time</small>`))],
  ['Phone line', [item(DIALER, mo(DIALER))]],
].map(([t, l]) => `<div class="grp"><h3>${t}</h3><div>${l.join('')}</div></div>`).join('');

/* ---------- sign up ---------- */
const blank = () => ({ step: 0, order: { pkg: 'scale', ans: ['hours'], appt: '', revive: '', dialer: false, audit: false }, who: {}, ini: '', done: [], sign: '', agree: false });
let S = blank(), box = $('#signup'), busy = false;
const STEPS = ['Order', 'Business', 'Contract', 'Payment'];
const today = () => new Date().toLocaleDateString('en-CA');
// Half-price setup comes from a link we send after an audit. The preview has a box to show how it looks.
const order = () => clean({ ...S.order, audit: LIVE ? !!LINK?.open : S.order.audit });
function halfNote() {
  if (!LIVE) return `<label class="opt"><input type="checkbox" name="audit" id="o-audit"${S.order.audit ? ' checked' : ''}><span><b>Show it as if they opened a half-price link</b><p>Only in this preview. You send that link after an audit, and it works for 7 days.</p></span><span></span></label>`;
  if (LINK?.open) return `<p class="end" style="display:block"><b>Half-price package setup for ${esc(LINK.company)}</b><br>Sign and pay by ${day(LINK.until + 'T17:00:00Z')}. Add-ons keep their normal setup fee.</p>`;
  if (LINK) return `<p class="end" style="display:block"><b>Your half-price link ended on ${day(LINK.until + 'T17:00:00Z')}.</b><br>Setup is at full price now.</p>`;
  if (TOKEN) return '<p class="end" style="display:block"><b>We can’t read your half-price link.</b><br>Open it again from our message, or call us at (732) 328-6846. Setup shows at full price for now.</p>';
  return '<p>The setup fee for your package is half price for 7 days after a free audit, with the link we send you.</p>';
}

const opt = (type, name, val, x, price, on, off) => `<label class="opt${off ? ' off' : ''}"><input type="${type}" name="${name}" value="${val}" id="o-${name}-${val || 'none'}"${on ? ' checked' : ''}${off ? ' disabled' : ''}><span><b>${x.name}</b>${x.about ? `<p>${x.about}</p>` : ''}</span><span class="c">${price}</span></label>`;
function orderStep() {
  const o = order(), dom = o.pkg === 'domination', full = o.ans.includes('full');
  const pk = { starter: 'Get found on Google and look established. No ads.', scale: 'Ads and leads, answered by text and email within a minute.', domination: 'More ads, any ad budget and 80 hours of calling a month.' };
  const calls = o.ans.length || o.appt || dom;
  return `<h2>Build your order</h2>
<fieldset><legend>Package</legend>${Object.entries(PKG).map(([k, x]) => opt('radio', 'pkg', k, { name: x.name, about: pk[k] }, `${usd(x.m)}<small>a month</small>`, o.pkg === k)).join('')}</fieldset>
<fieldset><legend>Answer your phone</legend>${Object.entries(ANS).map(([k, x]) => { const off = k === 'hours' ? dom || full : k === 'overflow' ? full : false; return opt('checkbox', 'ans', k, { name: x.name, about: k === 'hours' && dom ? 'Domination already includes 80 hours of calling.' : off ? 'Already covered by 24/7 Coverage.' : x.about }, `${usd(x.m)}<small>a month</small>`, o.ans.includes(k), off) }).join('')}</fieldset>
<fieldset><legend>Book estimates for you</legend>${opt('radio', 'appt', '', { name: 'No thanks' }, '', !o.appt)}${Object.entries(APPT).map(([k, x]) => opt('radio', 'appt', k, x, `${usd(x.m)}<small>a month</small>`, o.appt === k)).join('')}</fieldset>
<fieldset><legend>Bring back old leads</legend>${opt('radio', 'revive', '', { name: 'No thanks' }, '', !o.revive)}${Object.entries(REVIVE).map(([k, x]) => { const p = quote({ ...o, revive: k }).setup.at(-1)[1]; return opt('radio', 'revive', k, x, `${usd(p)}<small>one time</small>`, o.revive === k) }).join('')}</fieldset>
<fieldset><legend>Phone line</legend>${opt('checkbox', 'dialer', '1', { name: DIALER.name, about: calls ? DIALER.about : 'Comes with a calling service. Pick one first.' }, `${usd(DIALER.m)}<small>a month</small>`, o.dialer, !calls)}</fieldset>
${halfNote()}
<div class="go"><button class="btn" type="submit">Next: your business</button></div>`;
}
const F = [
  ['company', 'Legal name of your business', '', 'organization', 'w'], ['state', 'State it’s registered in', '', 'address-level1'], ['type', 'Type of company', '', ''],
  ['area', 'Where you work', 'The cities or counties you want leads from.', '', 'w'], ['budget', 'Ad budget a month, in dollars', 'You pay this to Google and Meta, not to us.', '', 'w'],
  ['name', 'Your full name', '', 'name'], ['title', 'Your title', 'Like owner or president.', 'organization-title'], ['email', 'Email', 'We send your signed copy here.', 'email'], ['phone', 'Phone', '', 'tel'],
];
const fields = () => F.filter(([k]) => k !== 'budget' || quote(order()).ads);
function bizStep() {
  return `<h2>Tell us who’s signing</h2><p>The person who signs is also the one who approves the ads and pages we make.</p><div class="f">${fields().map(([k, l, h, ac, w]) => `<label class="${w || ''}">${l}${h ? `<small>${h}</small>` : ''}${k === 'type'
    ? `<select id="w-type">${['', 'LLC', 'corporation', 'partnership', 'sole proprietorship'].map(x => `<option value="${x}"${S.who.type === x ? ' selected' : ''}>${x ? x[0].toUpperCase() + x.slice(1) : 'Choose one'}</option>`).join('')}</select>`
    : `<input id="w-${k}" type="${k === 'email' ? 'email' : k === 'phone' ? 'tel' : 'text'}"${k === 'budget' ? ' inputmode="numeric"' : ''}${ac ? ` autocomplete="${ac}"` : ''} value="${esc(S.who[k])}" aria-describedby="e-${k}">`}<span class="err" id="e-${k}" aria-live="polite"></span></label>`).join('')}</div>
<div class="go"><button class="btn" type="submit">Next: read the contract</button></div>`;
}
const sig = () => ({ initials: INITIALS.map((_, i) => S.done[i] ? S.ini : ''), name: S.sign });
function signStep() {
  return `<h2>Read it, then sign</h2><div class="doc" id="doc" tabindex="0" role="region" aria-label="Contract">${contractHTML(order(), S.who, sig())}</div>
<div><label class="lb" style="max-width:220px">Your initials<input id="ini" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(S.ini)}"></label><p style="padding:18px 0 10px">Then initial each of these ten points.</p>
${INITIALS.map(([t, s], i) => `<div class="ini"><span>${t} <span style="color:var(--mute)">(section ${s})</span></span><button type="button" data-ini="${i}" aria-pressed="${!!S.done[i]}" aria-label="Initial: ${t}">${S.done[i] ? esc(S.ini) : 'Initial'}</button></div>`).join('')}<span class="err" id="e-ini" aria-live="polite"></span></div>
<div style="display:grid;gap:14px"><label class="lb">Type your full name to sign<input id="sign" autocomplete="off" value="${esc(S.sign)}"></label><p class="sg" id="sg" aria-hidden="true">${esc(S.sign)}</p>
<label class="opt" style="border:0;padding:0"><input type="checkbox" id="agree"${S.agree ? ' checked' : ''}><span>I agree to sign online, and I have the right to sign for ${esc(S.who.company)}.</span><span></span></label><span class="err" id="e-sign" aria-live="polite"></span></div>
<div class="go"><button class="btn" type="submit">Sign and go to payment</button></div>`;
}
function payStep() {
  const q = quote(order());
  return `<h2>${LIVE ? 'Opening the payment page' : 'This is where they pay'}</h2><div class="end" aria-live="polite">${LIVE
    ? `<p id="live">We’re saving your signed contract and opening Stripe’s secure page.</p>`
    : `<p><b>This is a preview, so nothing was signed, sent or charged.</b></p><p>On your website, the signed contract is saved in your private storage and emailed to the client and to you. Then Stripe’s secure page opens and takes ${usd(q.today)}. Stripe charges ${usd(q.perMonth)} on ${day(plusDays(new Date(), 14))}, and every month after that.</p><p>Your own page never sees a card number.</p><button class="btn" type="button" data-again>Start the preview again</button>`}</div>`;
}
function summary() {
  const q = quote(order()), dl = (l, t, c) => `<dl>${l.map(([n, x]) => `<div${x < 0 ? ' class="sv"' : ''}><dt>${n}</dt><dd>${x < 0 ? '-' + usd(-x) : usd(x)}</dd></div>`).join('')}<div class="t"><dt>${t}</dt><dd>${usd(c)}</dd></div></dl>`;
  return `<h3>When you sign</h3>${dl(q.setup, 'Pay today', q.today)}<h3 style="padding-top:12px">From ${day(plusDays(new Date(), 14))}</h3>${dl(q.monthly, 'Each month', q.perMonth)}<p>${q.ads ? 'Your ad budget is separate. ' : ''}Cancel with 14 days’ notice. Fees aren’t refunded. Sales tax is extra where it applies.</p>`;
}
function draw(focus) {
  box.innerHTML = `${LIVE && !TEST ? '' : `<div class="prev"><div class="in">${TEST ? 'Test. The contract email is real, but the card payment is not.' : 'Preview. Nothing typed here is sent, and no one is charged.'}</div></div>`}<div class="in">
<nav class="stepbar" aria-label="Sign up steps"><button type="button" class="back" data-leave>Back to packages</button>${STEPS.map((t, i) => `<button type="button" data-step="${i}"${i === S.step ? ' aria-current="step"' : ''}${i > S.step || S.step === 3 ? ' disabled' : ''}>${i + 1}. ${t}</button>`).join('')}</nav>
<div class="flow"><form novalidate><p class="tot"><span>Today <b>${usd(quote(order()).today)}</b></span><span>Then <b>${usd(quote(order()).perMonth)}</b> a month</span></p>${[orderStep, bizStep, signStep, payStep][S.step]()}</form><aside class="sum" aria-label="Your total">${summary()}</aside></div></div>`;
  if (focus) { scrollTo({ top: 0, behavior: 'instant' }); const h = $('h2', box); h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true }) }
}
// A new order or a new name makes earlier initials and the signature void.
const unsign = () => { S.done = []; S.sign = ''; S.agree = false };
const say = (id, t) => { $('#e-' + id).textContent = t; return !t };

box.addEventListener('change', e => {
  const t = e.target, o = S.order;
  if (S.step === 0) {
    if (t.name === 'ans') o.ans = $$('[name=ans]:checked', box).map(x => x.value);
    else if (t.name === 'dialer' || t.name === 'audit') o[t.name] = t.checked;
    else if (t.name) o[t.name] = t.value;
    if (t.name === 'ans' && t.value === 'full' && t.checked) o.ans = ['full'];
    const c = order(); Object.assign(o, { pkg: c.pkg, ans: c.ans, dialer: c.dialer }); unsign();
    const id = t.id; draw(); document.getElementById(id)?.focus({ preventScroll: true });
  }
  if (t.id === 'agree') { S.agree = t.checked; say('sign', '') }
});
box.addEventListener('input', e => {
  const t = e.target;
  if (t.id.startsWith('w-')) { S.who[t.id.slice(2)] = t.value.trim(); unsign(); t.removeAttribute('aria-invalid'); say(t.id.slice(2), '') }
  if (t.id === 'ini') { S.ini = t.value.trim().toUpperCase(); S.done = []; $$('[data-ini]', box).forEach(b => { b.setAttribute('aria-pressed', false); b.textContent = 'Initial' }) }
  if (t.id === 'sign') { S.sign = t.value.trim(); $('#sg').textContent = S.sign; say('sign', '') }
});
box.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if ('leave' in b.dataset) location.hash = 'packages';
  if ('again' in b.dataset) { S = blank(); draw(true) }
  if (b.dataset.step) { S.step = +b.dataset.step; draw(true) }
  if (b.dataset.ini) {
    if (S.ini.length < 2) { say('ini', 'Type your initials first.'); $('#ini').focus(); return }
    say('ini', ''); S.done[b.dataset.ini] = true; b.setAttribute('aria-pressed', true); b.textContent = S.ini;
  }
});
box.addEventListener('submit', async e => {
  e.preventDefault(); if (busy) return;
  if (S.step === 0) S.step = 1;
  else if (S.step === 1) {
    let bad;
    for (const [k] of fields()) {
      const v = S.who[k] || ''; let m = v ? '' : 'Please fill this in.';
      if (v && k === 'email' && !/^\S+@\S+\.\S+$/.test(v)) m = 'Check the email address.';
      if (v && k === 'phone' && v.replace(/\D/g, '').length < 10) m = 'Enter a phone number with its area code.';
      if (v && k === 'budget') { const n = +v.replace(/[$,\s]/g, ''); if (!(n > 0)) m = 'Enter an amount, like 2000.'; else if (order().pkg === 'scale' && n > 5000) m = 'Scale covers up to $5,000 a month. Domination has no limit.'; else S.who.budget = n }
      say(k, m); if (m) { const el = $('#w-' + k); el.setAttribute('aria-invalid', true); bad ||= el }
    }
    if (bad) return bad.focus();
    S.step = 2;
  } else if (S.step === 2) {
    if (INITIALS.some((_, i) => !S.done[i])) { say('ini', 'Initial all ten points to go on.'); return $('[data-ini][aria-pressed=false]', box).focus() }
    say('ini', '');
    const same = (a, b) => a.toLowerCase().replace(/\s+/g, ' ') === b.toLowerCase().replace(/\s+/g, ' ');
    if (!same(S.sign, S.who.name)) { say('sign', `Type your name the way you gave it: ${S.who.name}.`); return $('#sign').focus() }
    if (!S.agree) { say('sign', 'Tick the box to sign.'); return $('#agree').focus() }
    S.step = 3;
  }
  draw(true);
  if (S.step === 3 && LIVE) {
    busy = true;
    try {
      const r = await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order: order(), link: LINK?.open ? TOKEN : '', who: S.who, initials: sig().initials, signature: S.sign, agree: S.agree, version: VERSION }) });
      const d = await r.json(); if (d.reason === 'link') { $('#live').textContent = 'Your half-price link has ended, and you haven’t been charged. Call us at (732) 328-6846 and we’ll sort it out.'; busy = false; return }
      if (!r.ok || !d.url) throw 0;
      location.href = d.url;
    } catch { $('#live').textContent = 'We couldn’t open the payment page, and you haven’t been charged. Call us at (732) 328-6846 and we’ll finish it with you.' }
    busy = false;
  }
});

document.addEventListener('click', e => {
  const a = e.target.closest('[data-pick]'); if (!a) return;
  const [pkg, ans] = a.dataset.pick.split('+');
  if (S.step === 3) S = blank();
  S.order = { ...S.order, pkg, ans: ans ? [ans] : [], appt: '', revive: '', dialer: false }; S.step = 0; unsign();
});
let was = false;
function route() {
  // Stripe sends a paying client back here.
  const session = new URLSearchParams(location.search).get('paid');
  if (LIVE && session) {
    document.body.classList.add('su');
    const tell = (h, p) => { box.innerHTML = `<div class="in" style="padding-top:40px"><div class="end" aria-live="polite"><h2>${h}</h2><p>${p}</p></div></div>` };
    tell('Checking your payment', 'This takes a few seconds. Please keep this page open.');
    fetch('/api/signup-paid', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session }) }).then(r => r.json()).catch(() => ({})).then(d => d.ok
      ? tell('You’re in', 'Your payment went through, and your final contract with both signatures is in your email. We’ll be in touch to set up our first call, within 3 business days.')
      : d.reason === 'unpaid' || d.reason === 'invalid' ? tell('We don’t see a payment yet', 'If you just paid, wait a minute and reload this page. You can also call us at <a href="tel:+17323286846">(732) 328-6846</a>.')
      : tell('Your final copy is still on its way', 'We couldn’t finish it just now. Reload this page in a minute, or call us at <a href="tel:+17323286846">(732) 328-6846</a>.'));
    return;
  }
  const on = location.hash === '#signup'; document.body.classList.toggle('su', on); was = was || on;
  // On the real site nobody should fill in a contract that can't be sent.
  if (on && SITE && !LIVE) { box.innerHTML = '<div class="in" style="padding-top:40px"><div class="end"><h2>Online sign up is closed right now</h2><p>Call us at <a href="tel:+17323286846">(732) 328-6846</a> and we’ll sign you up on the phone.</p><p><a class="btn o" href="#packages">Back to packages</a></p></div></div>'; return }
  if (on) draw(true); else if (was) { box.innerHTML = ''; document.getElementById(location.hash.slice(1) || 'packages')?.scrollIntoView({ behavior: 'instant' }) }
  was = on;
}
({ ready: LIVE = false, test: TEST = false, link: LINK = null } = await server);
addEventListener('hashchange', route);

/* phone only: the buttons stay in reach once the first ones have scrolled away */
const bar = $('#bar'), seen = {};
const io = new IntersectionObserver(es => { for (const e of es) seen[e.target.id] = e.isIntersecting; bar.classList.toggle('on', !seen.cta && !seen.audit) });
for (const id of ['cta', 'audit']) io.observe(document.getElementById(id));

// Keeps a half-filled form when the page itself is updated while it's open.
const hot = window.claude?.hot;
hot?.snapshot?.(() => S);
if (hot?.ready) hot.ready(d => { if (d?.order) S = d; route() }); else route();
