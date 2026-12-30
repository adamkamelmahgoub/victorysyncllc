// One price list for the page, the contract and the server. All amounts are in US cents.
// This is the only place prices are set. The server reads them from here too.
export const PKG = {
  starter: { name: 'Starter', m: 159500, s: 99500 },
  scale: { name: 'Scale', m: 299500, s: 149500 },
  domination: { name: 'Domination', m: 499500, s: 299500 },
};
export const ANS = {
  overflow: { name: 'Overflow and After-Hours', m: 99500, s: 99500, about: 'We answer on weekday evenings, on weekends and when your team misses a call. 150 calls a month.' },
  hours: { name: 'Business Hours calling', m: 189500, s: 200000, about: 'We answer your phone and call each new lead within 5 minutes, weekdays 8 AM to 6 PM your time. 300 calls a month.' },
  full: { name: '24/7 Coverage', m: 649900, s: 400000, about: 'The same, every hour of every day. 600 calls a month.' },
};
export const APPT = {
  part: { name: 'Appointment setting, part time', m: 129000, s: 19700, about: 'A caller works your leads and old quotes 20 hours a week and books estimates on your calendar.' },
  whole: { name: 'Appointment setting, full time', m: 239000, s: 19700, about: 'The same caller, 40 hours a week.' },
};
export const REVIVE = {
  quick: { name: 'Quick Revive', p: 149500, about: 'Up to 500 past customers and old quotes, over 30 days.' },
  mid: { name: 'Full Revive', p: 299500, about: 'Up to 1,500 contacts, over 45 days.' },
  total: { name: 'Total Revive', p: 499500, about: 'Up to 3,000 contacts, over 60 days.' },
};
export const DIALER = { name: 'Dialer line', m: 19500, about: 'One local phone number with unlimited US calling, for our callers or your own team.' };
const BUNDLE = [['scale', 'hours', 449500], ['scale', 'part', 399500], ['domination', 'full', 1049500]];

export const usd = c => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });

// Drops choices that can't go together, so the page and the server always price the same order.
export function clean(o = {}) {
  const pkg = PKG[o.pkg] || o.pkg === 'none' ? o.pkg : 'scale'; // none: calling without marketing
  let ans = Object.keys(ANS).filter(k => (o.ans || []).includes(k));
  if (ans.includes('full')) ans = ['full'];
  if (pkg === 'domination') ans = ans.filter(k => k !== 'hours'); // it already has 80 hours of calling
  const appt = APPT[o.appt] ? o.appt : '';
  const calls = ans.length || appt || pkg === 'domination';
  return { pkg, ans, appt, revive: REVIVE[o.revive] ? o.revive : '', dialer: !!(o.dialer && calls), audit: !!o.audit };
}

export function quote(raw) {
  const o = clean(raw), P = PKG[o.pkg] || { m: 0, s: 0 };
  const calls = [...o.ans.map(k => [k, ANS[k]]), ...(o.appt ? [[o.appt, APPT[o.appt]]] : [])];
  // 10% off one calling service with a package, 15% off two or more, or the bundle price where that is lower.
  const off = o.pkg === 'none' ? 0 : calls.length > 1 ? 15 : calls.length ? 10 : 0;
  const less = c => Math.round(c * (100 - off) / 100);
  const list = P.m + calls.reduce((t, [, c]) => t + c.m, 0);
  let best = P.m + calls.reduce((t, [, c]) => t + less(c.m), 0);
  for (const [pkg, k, price] of BUNDLE) if (o.pkg === pkg && calls.some(c => c[0] === k))
    best = Math.min(best, price + calls.filter(c => c[0] !== k).reduce((t, [, c]) => t + less(c.m), 0));
  const monthly = [...(P.name ? [[P.name, P.m]] : []), ...calls.map(([, c]) => [c.name, c.m])];
  if (list > best) monthly.push(['Package saving', best - list]);
  if (o.dialer) monthly.push([DIALER.name, DIALER.m]);
  // Signing within 7 days of an audit halves the package setup only. Every add-on keeps its full setup fee.
  const setup = [...(P.name ? [[`${P.name} setup`, o.audit ? Math.round(P.s / 2) : P.s]] : []), ...calls.map(([, c]) => [`${c.name} setup`, c.s])];
  if (o.revive) {
    let p = REVIVE[o.revive].p;
    if (o.revive === 'quick' && o.pkg === 'starter') p = 99500;
    if (o.revive === 'mid' && o.pkg === 'scale' && o.ans.includes('hours')) p = 199500;
    setup.push([`${REVIVE[o.revive].name}, one time`, p]);
  }
  const sum = l => l.reduce((t, [, c]) => t + c, 0);
  return { order: o, monthly, setup, perMonth: sum(monthly), today: sum(setup), ads: o.pkg === 'scale' || o.pkg === 'domination',
    fast: o.pkg === 'domination' || o.ans.includes('hours') || o.ans.includes('full') };
}
