// Serves the pages written in HubSpot (the blog and the two consultation pages) on www.victorysync.com.
// HubSpot marks everything on its own hs-sites address "X-Robots-Tag: none" and adds a canonical link to that
// address. Passed through as they are, both keep these pages out of Google, so this drops them. Nothing else changes.
const HUBSPOT = 'https://149614201.hs-sites-eu1.com';
const PAGES: Record<string, string> = {
  blog: '/blog-index',
  'calling-consultation': '/en/calling-consultation',
  'digital-marketing-consultation': '/en/digital-marketing-consultation',
};

/** The HubSpot path for one of our pages, or null. Only the pages above and single blog posts are served. */
export function upstreamPath(url: URL): string | null {
  const page = (url.pathname.startsWith('/api/') ? url.searchParams.get('page') || '' : url.pathname).replace(/^\/+|\/+$/g, '');
  if (Object.hasOwn(PAGES, page)) return PAGES[page];
  return /^blog\/[a-z0-9][a-z0-9-]*$/i.test(page) ? `/${page}` : null;
}

export const cleanHtml = (html: string) =>
  html.replace(/<link\b[^>]*>/gi, (tag) => (/rel=["']canonical["']/i.test(tag) && tag.includes('.hs-sites') ? '' : tag));

const failure = (status: number) =>
  new Response(status === 404 ? 'Page not found' : 'This page is not available right now. Please try again in a minute.', {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });

export async function GET(request: Request): Promise<Response> {
  const path = upstreamPath(new URL(request.url, 'https://www.victorysync.com'));
  if (!path) return failure(404);
  try {
    const upstream = await fetch(HUBSPOT + path, { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(9000) });
    if (upstream.status === 404 || upstream.status === 410) return failure(404);
    if (!upstream.ok || !(upstream.headers.get('content-type') || '').includes('text/html')) return failure(502);
    return new Response(cleanHtml(await upstream.text()), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400' },
    });
  } catch {
    console.error('HubSpot could not be reached for', path);
    return failure(502);
  }
}
