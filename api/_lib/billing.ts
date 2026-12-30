/** The monthly fee. Stripe Checkout takes the setup and keeps the card, and this starts the monthly charges 14 days after signing. */
const call = async (path: string, data?: Record<string, string>, once = ''): Promise<any> => {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { method: data ? 'POST' : 'GET', headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, ...(data && { 'Content-Type': 'application/x-www-form-urlencoded' }), ...(once && { 'Idempotency-Key': once }) }, body: data && new URLSearchParams(data), signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`stripe ${path.split(/[/?]/)[0]} ${r.status}`);
  return r.json();
};
export { call as stripeCall };

let checked = { at: 0, ok: false };
/** A limited Stripe key may take payments but not start monthly fees. Ask with empty requests, which Stripe refuses without making anything: 400 means allowed, 403 means not. */
export async function canBill(): Promise<boolean> {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (!key.startsWith('rk_')) return Boolean(key);
  if (Date.now() - checked.at < 10 * 60_000) return checked.ok;
  const status = await Promise.all([['products', 'POST'], ['subscriptions', 'POST'], ['payment_intents?limit=1', 'GET']].map(([path, method]) =>
    fetch(`https://api.stripe.com/v1/${path}`, { method, headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(6000) }).then((r) => r.status, () => 0)));
  if (status.includes(0)) return true; // Stripe didn't answer. The order itself will say so.
  checked = { at: Date.now(), ok: !status.some((s) => s === 401 || s === 403) };
  if (!checked.ok) console.error('The Stripe key may not start monthly fees. It needs write access to products and subscriptions and read access to payment intents');
  return checked.ok;
}

/** Starts the monthly fee for a paid order, once. The customer is new with every order, so any subscription on it is this one. */
export async function startMonthly(session: any): Promise<void> {
  const m = session.metadata || {}, cents = Number(m.monthly_cents), first = Number(m.first_monthly);
  if (!cents) return;
  if (!Number.isInteger(cents) || cents < 100 || !first || !session.customer) throw new Error('order details missing');
  const customer = String(session.customer);
  if ((await call(`subscriptions?customer=${customer}&status=all&limit=1`)).data.length) return;
  const paid = await call(`payment_intents/${session.payment_intent}`);
  const product = await call('products', { name: String(m.monthly_name || 'Monthly fee') }, `product-${session.id}`);
  await call('subscriptions', {
    customer, default_payment_method: String(paid.payment_method), off_session: 'true',
    'items[0][price_data][currency]': 'usd', 'items[0][price_data][product]': product.id, 'items[0][price_data][unit_amount]': String(cents), 'items[0][price_data][recurring][interval]': 'month',
    'metadata[company]': String(m.company || ''), 'metadata[contract_file]': String(m.contract_file || ''),
    // No charge before the first monthly date. If that date has already passed, the first month is due now.
    ...(first > Date.now() / 1000 + 600 && { billing_cycle_anchor: String(first), proration_behavior: 'none' }),
  }, `monthly-${session.id}`);
}
