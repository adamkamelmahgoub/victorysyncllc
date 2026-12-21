/** Sends the "free audit" form to HubSpot. Nothing a visitor types is ever logged. */
const PORTAL = '149614201';
const FORM = process.env.HUBSPOT_AUDIT_FORM_ID || 'c6a081d5-44c4-469f-832d-a795a71a6956';
const ENDPOINT = `https://api-eu1.hsforms.com/submissions/v3/integration/submit/${PORTAL}/${FORM}`;

const industries: Record<string, string> = { Plumbing: 'plumbing', HVAC: 'hvac', Electrical: 'electrical', Roofing: 'roofing', 'Other home services': 'other_home_services', 'Law firm': 'law_firm', 'Real estate': 'real_estate', SaaS: 'saas', Healthcare: 'healthcare', Other: 'other' };
const needs: Record<string, string> = { 'Missed calls and answering': 'missed_calls', 'Google Maps and marketing': 'maps_marketing', 'Following up on leads': 'lead_follow_up', 'Not sure': 'not_sure' };

const recent = new Map<string, number[]>();
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const text = (value: unknown, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function tooMany(ip: string): boolean {
  const now = Date.now();
  if (recent.size > 5000) recent.clear();
  const hits = (recent.get(ip) || []).filter((t) => now - t < 10 * 60_000);
  hits.push(now);
  recent.set(ip, hits);
  return hits.length > 5;
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== (request.headers.get('x-forwarded-host') || request.headers.get('host'))) return reply(403, { ok: false, reason: 'origin' });
  let input: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse((await request.text()).slice(0, 10_000));
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
    input = parsed as Record<string, unknown>;
  } catch { return reply(400, { ok: false, reason: 'invalid' }); }

  // Bots fill in the hidden field or send the form instantly. Let them think it worked.
  if (text(input.company_url) || !(Number(input.ms) > 3000)) return reply(200, { ok: true });

  const email = text(input.email);
  const phone = text(input.phone, 40);
  const company = text(input.biz);
  const industry = industries[text(input.ind)];
  const need = needs[text(input.need)];
  if (!/^\S+@\S+\.\S+$/.test(email) || phone.replace(/\D/g, '').length < 7 || !company || !industry || !need) return reply(400, { ok: false, reason: 'invalid' });

  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  if (tooMany(ip || 'unknown')) return reply(429, { ok: false, reason: 'limit' });

  const fields = Object.entries({
    firstname: text(input.first), lastname: text(input.last), email, phone, company,
    vs_website_or_maps: text(input.web, 500), vs_industry: industry, vs_main_need: need, vs_lead_channel: 'audit_form',
  }).filter(([, value]) => value).map(([name, value]) => ({ objectTypeId: '0-1', name, value }));
  const hutk = text(input.hutk, 64);
  const context: Record<string, string> = { pageUri: text(input.page, 500), pageName: text(input.title) };
  if (/^[a-f0-9]{32}$/i.test(hutk)) context.hutk = hutk;
  if (ip) context.ipAddress = ip;

  try {
    const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields, context }), signal: AbortSignal.timeout(9000) });
    if (response.ok) return reply(200, { ok: true });
    const failure = (await response.json().catch(() => ({}))) as { errors?: { errorType?: string }[] };
    const types = (failure.errors || []).map((error) => error.errorType || '');
    console.error('HubSpot rejected an audit request', response.status, types.join(','));
    if (types.includes('FORM_HAS_RECAPTCHA_ENABLED')) return reply(409, { ok: false, reason: 'use_hubspot' });
    if (types.some((type) => /INVALID_EMAIL|BLOCKED_EMAIL|INPUT_/.test(type))) return reply(400, { ok: false, reason: 'invalid' });
    return reply(502, { ok: false, reason: 'hubspot' });
  } catch {
    console.error('HubSpot could not be reached for an audit request');
    return reply(502, { ok: false, reason: 'hubspot' });
  }
}
