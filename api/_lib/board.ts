/** What the outreach board's two endpoints share: the database, the session and the answers. */
import { createHash } from 'node:crypto';

export const SITE = process.env.OUTREACH_DB_URL || 'https://edsyhtlaqwiicxlzorca.supabase.co', BUCKET = 'outreach-videos', SESSION = '__Host-vs_board';
export const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export const auth = () => ({ apikey: process.env.SUPABASE_SECRET_KEY || '', Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY || ''}`, 'Content-Type': 'application/json' });

export async function post<T>(path: string, body: unknown, more: Record<string, string> = {}): Promise<T> {
  const r = await fetch(SITE + path, { method: 'POST', headers: { ...auth(), ...more }, body: JSON.stringify(body), signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`${path.split('?')[0].slice(0, 60)} ${r.status}`);
  return r.json() as Promise<T>;
}
export const call = <T>(name: string, body: Record<string, unknown>) => post<T>(`/rest/v1/rpc/${name}`, body);
export function read(request: Request, name: string): string {
  const all = (request.headers.get('cookie') || '').split(';').map((c) => c.trim()).filter((c) => c.startsWith(`${name}=`));
  return all.length === 1 ? all[0].slice(name.length + 1) : '';
}
export const session = (request: Request) => { const t = read(request, SESSION); return /^[\w-]{43}$/.test(t) ? sha(t) : ''; };
/** True when the request comes from a page on this same site. */
export function sameSite(request: Request): boolean {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host'), origin = request.headers.get('origin') || '', from = request.headers.get('sec-fetch-site');
  return Boolean(host) && (from ? from === 'same-origin' : URL.canParse(origin) && new URL(origin).host === host);
}
export const uploadTo = async (name: string) => { const { url } = await post<{ url: string }>(`/storage/v1/object/upload/sign/${BUCKET}/${name}`, {}); return `${SITE}/storage/v1${url}`; };
export const signed = async (name: string, seconds = 3600) => { const { signedURL } = await post<{ signedURL: string }>(`/storage/v1/object/sign/${BUCKET}/${name}`, { expiresIn: seconds }); return `${SITE}/storage/v1${signedURL}`; };
