# From ATX with Love

Vite and React storefront. `npm install`, then `npm run dev`.

- `src/catalog.js`: products, prices, sizes in stock and the four outfits. `STOCK` is how many of every size can sell in total, so raise it when you restock. To mark a size as gone, list only the sizes left in `inStock`.
- `api/checkout.js`: opens a Stripe checkout page for the bag and for Buy now. Runs on Vercel, not in `npm run dev`.
- `public/img`: product photos, transparent background, named by product id.
- `index.html`: remove the `noindex` line when you want Google to list the site.

## Publishing

Every push to `main` goes live at www.fromatxwithlove.com. Other branches get a private preview.

## How buying works now

`BAG` in `src/catalog.js` is `false`, so each size has its own live Stripe payment link in `src/links.js` and stops after 2 sales. Prices, names and limits for those links live in Stripe, so change them there too.

To bring back the bag: add the live Stripe key below, set `BAG` to `true`, and turn off the payment links in Stripe so nothing sells twice.

## Vercel settings

- `STRIPE_SECRET_KEY`: the store's Stripe secret key. Until it is set, no one can pay. A test key (`sk_test_`) opens test checkouts.
- `STRIPE_TAX`: set to `on` to collect sales tax. Turn on Stripe Tax and add Texas there first.

Redeploy after changing either one. Not connected yet: the "Find it for me" form.
