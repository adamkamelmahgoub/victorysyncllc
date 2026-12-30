/** Half-price links. Each one names a business and the last day it works, and is signed so nobody can make their own. */
import { createHmac, timingSafeEqual } from 'node:crypto';

export type AuditLink = { company: string; until: string };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Today in New York, as 2026-12-30. */
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

function sign(payload: string): string {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error('Half-price links need SUPABASE_SECRET_KEY');
  return createHmac('sha256', key).update(`half-price link:${payload}`).digest('base64url').slice(0, 32);
}
export function makeAuditLink(company: string, auditDay: string): string {
  const payload = Buffer.from(JSON.stringify([company, addDays(auditDay, 7)])).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
/** The business and last day of a real link, whether or not that day has passed. Null for anything else. */
export function readAuditLink(token: string): AuditLink | null {
  const [payload, mark, extra] = token.split('.');
  if (!payload || !mark || extra !== undefined || token.length > 700) return null;
  try {
    const good = Buffer.from(sign(payload)), given = Buffer.from(mark);
    if (good.length !== given.length || !timingSafeEqual(good, given)) return null;
    const [company, until] = JSON.parse(Buffer.from(payload, 'base64url').toString()) as [string, string];
    return typeof company === 'string' && DAY.test(until) ? { company, until } : null;
  } catch { return null; }
}
export const stillOpen = (link: AuditLink | null): link is AuditLink => Boolean(link && today() <= link.until);
