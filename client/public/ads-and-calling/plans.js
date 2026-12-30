// What each package includes, in words. The sign-up page and the main site's pages both read it, so they always match.
import { PKG, ANS, APPT, usd, quote } from './pricing.js';

export const COLS = [
  { pick: 'starter', name: 'Starter', m: PKG.starter.m, for: 'Get found on Google and look established. No ads.',
    li: ['Google profile set up, with a post every week', 'Review requests, and a reply to every review', 'Your spot for 3 search terms', '12 Facebook and Instagram posts a month', '1 landing page', 'A report every month'] },
  { pick: 'scale', name: 'Scale', m: PKG.scale.m, for: 'We bring in leads and answer them by text and email. You call them.',
    li: ['Everything in Starter, with 10 search terms', 'Google, Local Services, Facebook and Instagram ads, up to $5,000 a month in ad spend', '6 new ads a month and up to 5 landing pages', 'A text and an email within a minute of a new lead', 'A text back after a missed call', 'Website refresh and local SEO', '20 posts and 8 short videos a month', 'Every lead in one place, and a report and call every two weeks'] },
  { pick: 'scale+hours', name: 'Scale with calling', m: quote({ pkg: 'scale', ans: ['hours'] }).perMonth, on: 1, for: 'We bring in the leads and our people call them. This is the one we’d start with.',
    li: ['Everything in Scale', 'A call to each new lead within 5 minutes', 'We answer your phone', 'Weekdays 8 AM to 6 PM your time', 'Up to 300 calls a month'] },
  { pick: 'domination', name: 'Domination', m: PKG.domination.m, for: 'More ads, any ad budget, and calling at the hours you choose with us.',
    li: ['Everything in Scale', '80 hours a month of answering your phone and calling leads', 'A call to each new lead within 5 minutes, in the hours we agree with you', '8 new ads a month and up to 10 landing pages', 'Any ad budget', 'An account manager, and a report and call every week'] },
];

export const CALLS = [
  { pick: 'overflow', m: ANS.overflow.m, s: ANS.overflow.s, name: 'Overflow and After-Hours', for: 'We catch the calls your team can’t take.', li: ['Weekday evenings and weekends', 'Calls your team misses during the day', 'Up to 150 calls a month', 'Jobs booked on your calendar', 'A text summary after every call', 'A report every month'] },
  { pick: 'hours', m: ANS.hours.m, s: ANS.hours.s, name: 'Business Hours', for: 'We answer your phone and call your new leads.', li: ['Weekdays 8 AM to 6 PM your time', 'A call to each new web or Facebook lead within 5 minutes', 'Up to 300 calls a month', 'Callers ready to buy put through to you live', 'Jobs booked on your calendar', 'A text summary after every call', 'A report every month'] },
  { pick: 'full', m: ANS.full.m, s: ANS.full.s, name: '24/7 Coverage', for: 'The same, every hour of every day.', li: ['Nights, weekends and holidays', 'A call to each new web or Facebook lead within 5 minutes', 'Up to 600 calls a month', 'Callers ready to buy put through to you live', 'Jobs booked on your calendar', 'A text summary after every call', 'A report every week'] },
  { pick: 'part', m: APPT.part.m, s: APPT.part.s, name: 'Appointment setting', for: 'One caller works your leads and books estimates.', li: [`20 hours a week, or 40 hours for ${usd(APPT.whole.m)} a month`, 'Calls people who contacted you or agreed to be called', 'Dialer, phone number and scripts included', 'A report every day', 'A call review every week'] },
];
