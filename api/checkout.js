// Opens one Stripe checkout page for everything in the bag (or for a single Buy now piece).
// Needs STRIPE_SECRET_KEY in the Vercel project settings. Prices always come from the catalog, never from the browser.
import { CATALOG, STOCK } from '../src/catalog.js';

const NOT_OPEN = 'Not available to buy yet';

// { a: [{ b: 1 }] } becomes a[0][b]=1, the form Stripe reads
const form = (value, key = '', out = new URLSearchParams()) => {
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) form(v, key ? `${key}[${k}]` : k, out);
  } else if (value !== undefined) out.append(key, String(value));
  return out;
};

async function stripe(path, params, method = 'GET') {
  const query = form(params).toString();
  const res = await fetch(`https://api.stripe.com/v1/${path}${method === 'GET' ? `?${query}` : ''}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'GET' ? undefined : query,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data.error?.message}`);
  return data;
}

// Every finished checkout carries how many of each piece it sold in its metadata
async function soldSoFar() {
  const sold = {};
  let after;
  do {
    const page = await stripe('checkout/sessions', { status: 'complete', limit: 100, starting_after: after });
    for (const s of page.data) {
      if (s.metadata?.store !== 'from-atx-with-love') continue;
      for (const p of CATALOG) sold[p.id] = (sold[p.id] || 0) + (Number(s.metadata[p.id]) || 0);
    }
    after = page.has_more ? page.data.at(-1).id : undefined;
  } while (after);
  return sold;
}

export default async function handler(req, res) {
  const fail = (status, error) => res.status(status).json({ error });
  if (req.method !== 'POST') return fail(405, 'Use the Check out button.');
  if (!process.env.STRIPE_SECRET_KEY) return fail(503, NOT_OPEN);

  let body;
  try { body = req.body; } catch { return fail(400, 'Something in the bag looks off. Please try again.'); }
  const items = Array.isArray(body?.items) ? body.items : [];
  const single = body?.from === 'buy' && items.length === 1;
  if (!items.length || items.length > CATALOG.length * STOCK) return fail(400, 'Your bag is empty.');

  const lines = new Map(), wanted = {};
  let askSize = null;
  for (const item of items) {
    const piece = CATALOG.find((p) => p.id === item?.id);
    if (!piece) return fail(400, 'One of these pieces is no longer here. Please remove it and try again.');
    if (!item.size && single) askSize = piece; // Buy now without a size: Stripe asks for it
    else if (!piece.inStock.includes(item.size)) return fail(409, `${piece.name} is sold out in that size.`);
    wanted[piece.id] = (wanted[piece.id] || 0) + 1;
    const key = `${piece.id}|${item.size || ''}`;
    const line = lines.get(key) || { piece, size: item.size, quantity: 0 };
    line.quantity += 1;
    lines.set(key, line);
  }

  try {
    const sold = await soldSoFar();
    for (const [id, n] of Object.entries(wanted)) {
      const left = Math.max(0, STOCK - (sold[id] || 0));
      const { name } = CATALOG.find((p) => p.id === id);
      if (n > left) return fail(409, left ? `Only ${left} left of ${name}.` : `${name} is sold out.`);
    }

    const site = `https://${req.headers.host}`;
    const metadata = { store: 'from-atx-with-love', ...wanted };
    const session = await stripe('checkout/sessions', {
      mode: 'payment',
      line_items: [...lines.values()].map(({ piece, size, quantity }) => ({
        quantity,
        price_data: {
          currency: 'usd',
          unit_amount: piece.price * 100,
          tax_behavior: 'exclusive',
          product_data: {
            name: size && size !== 'One size' ? `${piece.name}, size ${size}` : piece.name,
            images: [site + piece.src],
          },
        },
      })),
      custom_fields: askSize ? [{
        key: 'size',
        label: { type: 'custom', custom: 'Size' },
        type: 'dropdown',
        dropdown: { options: askSize.inStock.map((z) => ({ label: z, value: z.replace(/[^a-z0-9]/gi, '') })) },
      }] : undefined,
      shipping_address_collection: { allowed_countries: ['US'] },
      shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: 'Free US shipping', fixed_amount: { amount: 0, currency: 'usd' } } }],
      automatic_tax: { enabled: process.env.STRIPE_TAX === 'on' },
      metadata,
      payment_intent_data: { metadata },
      success_url: `${site}/?paid=1`,
      cancel_url: single ? `${site}/` : `${site}/?bag=1`,
    }, 'POST');
    return res.status(200).json({ url: session.url });
  } catch (e) {
    console.error(e.message);
    return fail(502, 'Checkout did not open. Please try again.');
  }
}
