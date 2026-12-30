import { usd, PKG, REVIVE, quote } from './pricing.js';
import { SECTIONS, SCHEDULE_A, SCHEDULE_B, SCHEDULE_C, INITIALS } from './contract-text.js';
export { INITIALS };
export const VERSION = '2026-12-30 calling';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const plusDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x };
export const day = d => new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

// Schedules B and C in full live in contract-text.js. Print the parts this order needs. An untitled part belongs to the one above it.
function parts(list, name, about, always) {
  let on = true;
  return list.filter((part, i) => {
    const title = part.match(/^<p><b>(.+?)\.<\/b>/)?.[1];
    if (title) { if (!(title in about)) throw new Error(`${name} has a new part: ${title}`); on = about[title]; }
    else if (i in always) on = always[i];
    return on;
  }).join('');
}
function scheduleB(o) {
  const calling = o.ans.length > 0, extras = calling || !!o.appt || !!o.revive;
  return parts(SCHEDULE_B, 'Schedule B', {
    'How we answer calls': calling, 'Overflow and After-Hours': o.ans.includes('overflow'), '24/7 Coverage': o.ans.includes('full'), 'Extra calls': o.ans.includes('overflow') || o.ans.includes('full'),
    'Appointment setting': !!o.appt, '30-day minimum': o.ans.includes('overflow') || o.ans.includes('full') || !!o.appt, 'Revive campaigns': !!o.revive, 'Dialer line': o.dialer, 'If you stop one service': o.pkg !== 'none' && (calling || !!o.appt),
  }, { 0: true, 1: true, [SCHEDULE_B.length - 1]: extras }) + (extras || o.dialer ? '' : '<p>Your order has no add-ons.</p>');
}
// Calling bought without a marketing package.
function scheduleC(o) {
  const calling = o.ans.length > 0, monthly = calling || !!o.appt, lists = !!o.appt || !!o.revive;
  return parts(SCHEDULE_C, 'Schedule C', {
    'What doesn’t apply': true, 'Business Hours calling': o.ans.includes('hours'), 'Calls coming in': calling, 'Calls going out': !!o.appt, 'Call guide': true,
    'Your list and consent': lists, 'Do-not-call checks': lists, 'When and how we call out': lists, Recording: true, 'When calls start': monthly, '30-day minimum and cancelling': monthly,
    'A Revive campaign on its own': !monthly, 'When calling ends': true,
  }, { 0: true, 1: true, 2: true, 3: true });
}

/** Our row under the signatures. It gets a date only once Stripe says the first payment went through. */
export const ourSignature = paid => `<tr data-ours><td>Victory Sync LLC</td><td>${paid ? `<b>Ahmed Mahgoub</b><br>Founder and CEO<br>${day(paid)}` : 'Ahmed Mahgoub, Founder and CEO<br>Signed when your payment is completed.'}</td></tr>`;

/** order: what they picked. who: the business and signer. sig: initials and signature, once given. */
export function contractHTML(order, who = {}, sig = {}, at = new Date()) {
  const q = quote(order), o = q.order, v = (x, blank) => x ? `<b>${esc(x)}</b>` : `<i>${blank}</i>`;
  const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`, lines = l => l.map(([n, c]) => `${n}: ${c < 0 ? 'minus ' + usd(-c) : usd(c)}`).join('<br>');
  const addons = q.monthly.slice(o.pkg === 'none' ? 0 : 1).filter(l => l[1] > 0).map(l => l[0]).concat(o.revive ? REVIVE[o.revive].name : []);
  return `<h2>Marketing services agreement</h2>
<p>This agreement is between <b>Victory Sync LLC</b>, a New Jersey company (“Victory Sync”, “we”), and ${v(who.company, 'your company')}, a ${v([who.state, who.type].filter(Boolean).join(' '), 'state and type of company')} (“Client”, “you”). It starts on the day you sign, once you have paid the total due when you sign and both signatures are on it. Until then, neither of us is bound.</p>
<h3>Order</h3><table>${row('Package', o.pkg === 'none' ? 'None, calling only' : PKG[o.pkg].name)}${addons.length ? row(o.pkg === 'none' ? 'Calling services' : 'Add-ons', addons.join('<br>')) : ''}${q.perMonth ? row('Total each month', `${lines(q.monthly)}<br><b>Total: ${usd(q.perMonth)}</b>`) : ''}${row('Total due when you sign', `${lines(q.setup)}<br><b>Total: ${usd(q.today)}</b>`)}${q.perMonth ? row('First monthly fee', day(plusDays(at, 14))) : row('Monthly fee', 'None. You pay once, when you sign.')}${q.perMonth ? row('Planned launch day', day(plusDays(at, 14))) : ''}${q.ads ? row('Ad budget you plan to spend', v(who.budget && `${usd(who.budget * 100)} a month`, 'amount')) : ''}${row('Service area', v(who.area, 'cities or counties'))}${row('Person who can approve work', v([who.name, who.email, who.phone].filter(Boolean).join(', '), 'name, email and phone'))}</table>
${SECTIONS}
${o.pkg === 'none' ? '' : SCHEDULE_A}${scheduleB(o)}${o.pkg === 'none' ? scheduleC(o) : ''}
<h3>Read these before you sign</h3><table>${INITIALS.map(([t, s], i) => row(`${t} (section ${s})`, v(sig.initials?.[i], 'initials'))).join('')}</table>
<h3>Signatures</h3><table>${row('Client', `${v(sig.name, 'signature')}<br>${esc(who.title || 'Title')}<br>${sig.name ? day(at) : 'Date'}`)}${ourSignature()}</table>`;
}
