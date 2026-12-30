/** Words for a person and an order, shared by the client list and the emails to the team. Everything is escaped. */
import { esc } from './team.js';
import type { Who } from './who.js';
// @ts-expect-error plain JavaScript, no types
import { usd } from '../../client/public/ads-and-calling/pricing.js';

/** What someone picked, one line each. */
export const picks = (q: any): string => [...q.monthly, ...q.setup.filter((l: [string, number]) => l[0].endsWith('one time'))].filter((l: [string, number]) => l[1] > 0).map((l: [string, number]) => esc(l[0])).join('<br>');
export const about = (w: Who): string[] => [`${w.type[0].toUpperCase()}${w.type.slice(1)} in ${w.state}`, `Works in ${w.area}`, w.budget ? `Ad budget ${usd(w.budget * 100)} a month` : ''].filter(Boolean).map(esc);
export const newJersey = (at: number) => new Date(at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
