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

// Stock is counted per size: 'scuba:M/L' is one entry
const slot = (id, size) => `${id}:${size}`;
const plain = (size) => size.replace(/[^a-z0-9]/gi, ''); // Stripe menus only take letters and numbers

// Every finished checkout lists what it sold in its metadata. A Buy now without a size
// lists only the piece, and the size is in the menu the shopper filled in on Stripe.
async function soldSoFar() {
  const sold = {};
  let after;
  do {
    const page = await stripe('checkout/sessions', { status: 'complete', limit: 100, starting_after: after });
    for (const s of page.data) {
      if (s.metadata?.store !== 'from-atx-with-love') continue;
      for (const [key, n] of Object.entries(s.metadata)) {
        const piece = CATALOG.find((p) => p.id === key.split(':')[0]);
        if (!piece) continue;
        let where = key;
        if (!key.includes(':')) {
          const picked = s.custom_fields?.find((f) => f.key === 'size')?.dropdown?.value;
          where = slot(piece.id, piece.sizes.find((z) => plain(z) === picked));
        }
        sold[where] = (sold[where] || 0) + (Number(n) || 0);
      }
    }
    after = page.has_more ? page.data.at(-1).id : undefined;
  } while (after);
  return sold;
}

export default async function handler(req, res) {
  const fail = (status, error) => res.status(status).json({ error });
  if (req.method === 'GET') { // what is left, for the page. Only sizes that have sold are listed
    if (!process.env.STRIPE_SECRET_KEY) return res.status(200).json({ left: {} });
    try {
      const left = Object.fromEntries(Object.entries(await soldSoFar()).map(([k, n]) => [k, Math.max(0, STOCK - n)]));
      res.setHeader('Cache-Control', 'public, s-maxage=20');
      return res.status(200).json({ left });
    } catch (e) {
      console.error(e.message);
      return res.status(502).json({ error: 'Stock could not be read.' });
    }
  }
  if (req.method !== 'POST') return fail(405, 'Use the Check out button.');
  if (!process.env.STRIPE_SECRET_KEY) return fail(503, NOT_OPEN);

  let body;
  try { body = req.body; } catch { return fail(400, 'Something in the bag looks off. Please try again.'); }
  const items = Array.isArray(body?.items) ? body.items : [];
  const single = body?.from === 'buy' && items.length === 1;
  if (!items.length || items.length > 100) return fail(400, items.length ? 'That is a lot of pieces. Please split it into two orders.' : 'Your bag is empty.');

  const lines = new Map();
  let askSize = null;
  for (const item of items) {
    const piece = CATALOG.find((p) => p.id === item?.id);
    if (!piece) return fail(400, 'One of these pieces is no longer here. Please remove it and try again.');
    if (!item.size && single) askSize = piece; // Buy now without a size: Stripe asks for it
    else if (!piece.inStock.includes(item.size)) return fail(409, `${piece.name} is sold out in that size.`);
    const key = item.size ? slot(piece.id, item.size) : piece.id;
    const line = lines.get(key) || { piece, size: item.size, quantity: 0 };
    line.quantity += 1;
    lines.set(key, line);
  }

  if (lines.size > 40) return fail(400, 'That is a lot of pieces. Please split it into two orders.'); // Stripe metadata limit

  try {
    const sold = await soldSoFar();
    const left = (id, size) => Math.max(0, STOCK - (sold[slot(id, size)] || 0));
    for (const { piece, size, quantity } of lines.values()) {
      if (!size) continue;
      const n = left(piece.id, size), where = size === 'One size' ? '' : ` in size ${size}`;
      if (quantity > n) return fail(409, n ? `Only ${n} left of ${piece.name}${where}.` : `${piece.name} is sold out${where}.`);
    }
    const sizesLeft = askSize ? askSize.inStock.filter((z) => left(askSize.id, z)) : [];
    if (askSize && !sizesLeft.length) return fail(409, 'Sold out');

    const site = `https://${req.headers.host}`;
    const metadata = { store: 'from-atx-with-love' };
    for (const [key, line] of lines) metadata[key] = line.quantity;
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
        dropdown: { options: sizesLeft.map((z) => ({ label: z, value: plain(z) })) },
      }] : undefined,
      shipping_address_collection: { allowed_countries: ['US'] },
      shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: 'Free US shipping', fixed_amount: { amount: 0, currency: 'usd' } } }],
      automatic_tax: { enabled: process.env.STRIPE_TAX === 'on' },
      custom_text: { submit: { message: 'Pictures are illustrations. The real piece may look a little different.' } },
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
