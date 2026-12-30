/** What a business owner types about themselves, cut to a safe length. Shared by the signed order and the unfinished one. */
export type Who = { company: string; state: string; type: string; area: string; name: string; title: string; email: string; phone: string; budget: number };
export const text = (value: unknown, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
export const readWho = (w: any): Who => ({ company: text(w?.company), state: text(w?.state, 60), type: text(w?.type, 40), area: text(w?.area, 500), name: text(w?.name, 120), title: text(w?.title, 80), email: text(w?.email), phone: text(w?.phone, 40), budget: Math.round(Number(w?.budget)) || 0 });
export const complete = (w: Who) => Boolean(w.company && w.state && w.type && w.area && w.name && w.title && /^\S+@\S+\.\S+$/.test(w.email) && w.phone.replace(/\D/g, '').length >= 10);
/** An order as it came in, for the price list to clean up. */
export const readOrder = (o: any) => ({ pkg: text(o?.pkg, 20), ans: Array.isArray(o?.ans) ? o.ans.map((x: unknown) => text(x, 20)) : [], appt: text(o?.appt, 20), revive: text(o?.revive, 20), dialer: o?.dialer === true });

export function fromOurPage(request: Request): boolean {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host'), origin = request.headers.get('origin');
  // Some browsers leave Origin out of a same-site request and say so in Sec-Fetch-Site instead.
  return Boolean(host && (origin ? URL.canParse(origin) && new URL(origin).host === host : request.headers.get('sec-fetch-site') === 'same-origin'));
}
/** Counts requests by address in this server's memory. True once there are more than `limit` in 10 minutes. */
export function limiter(limit: number) {
  const recent = new Map<string, number[]>();
  return (request: Request): boolean => {
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown', now = Date.now();
    if (recent.size > 5000) recent.clear();
    const hits = (recent.get(ip) || []).filter((t) => now - t < 10 * 60_000);
    hits.push(now);
    recent.set(ip, hits);
    return hits.length > limit;
  };
}
