# Chapter & Verse — a playful book marketplace

A standalone, static port of the Chapter & Verse book marketplace, built to
run on **GitHub Pages** — no server, no database, no build-time secrets.

Browse 1,136 real books with real covers (Open Library), shop by genre
(Fiction, Games, Kids and more), check the Top-Selling section, add books to
a cart, and check out in Indian rupees (₹) with a delivery address and
shipping calculated by PIN code and shown in full before you pay. Sign up to
sell your own books, save payment details, and keep an e-book library.

## How it works

- **Stack:** Vite + React 19 + TypeScript, plain CSS. `npm install && npm run build` produces a static `dist/` folder.
- **Catalogue:** `src/data/catalog.ts` — 1,136 real books (title, author, year, ISBN-13, publisher, pages, rating) sourced from the Open Library Search API on 2026-12-05. Prices are the marketplace's own listing prices in Indian paise, converted at ₹83 = $1. Covers load live from the Open Library Covers API by ISBN.
- **Pricing:** every price is the cheapest trusted site's price (BookChor for pre-loved copies, Amazon India / Flipkart for new) plus whichever is lower — 20% or ₹50. E-books cost a quarter of the paperback price plus the same lower-of-20%-or-₹50 add-on. The trusted-store match for each book (with the most affordable pick flagged) is shown on the book detail page and after checkout.
- **Shipping:** paperbacks are delivered by Delhivery; the total is worked out from the destination PIN code zone plus the number of paperbacks, and the buyer sees only the final shipping total before confirming. E-books ship free and instantly.
- **Payments:** saved payment details are a UPI id, or a card brand + last 4 digits only. Full card numbers, expiry dates and CVVs are never asked for or stored.
- **E-books:** after checkout, each e-book is recorded as bought from BookChor (the cheapest trusted site) at its cheapest site price, and a one-page delivery/receipt PDF is generated in the browser for download — it is a receipt, not the book's full text. No mail server is connected, so nothing is actually emailed.

## Demo-grade local store

The original app kept accounts, carts, orders, addresses and payment
details in a server-side SQLite database. This static port has no server,
so all of that lives in the browser's `localStorage` (key
`chapter-and-verse-v1`). That means data is per-browser and per-device, and
is wiped if the browser clears site data. No real money moves anywhere in
this app, and it holds no store account — trusted-store links open the
store's own search page, where the buyer confirms any order themselves.

## Run locally

```sh
npm install
npm run dev      # local development server
npm run build    # typecheck + production build into dist/
npm run preview  # serve the production build locally
```

## Deploy — GitHub Pages

The Vite build is configured with `base: '/chapter-and-verse/'`, so the
site works when served from
`https://amalnarayan064-lang.github.io/chapter-and-verse/`. A `.nojekyll`
file is included in the output so GitHub Pages serves files whose names
start with an underscore.

Deploy by publishing the `dist/` folder to GitHub Pages, for example:

**Option A — GitHub Actions (recommended).** In the
`amalnarayan064-lang/chapter-and-verse` repo, add a workflow that runs
`npm install && npm run build` and uploads `dist/` with
`actions/upload-pages-artifact` / `actions/deploy-pages`, then enable Pages
(repo Settings → Pages → Source: GitHub Actions).

**Option B — `gh-pages` branch.** Build locally, then push the contents of
`dist/` (including `.nojekyll`) to a `gh-pages` branch, and set Pages to
serve from that branch.

Either way, the site is fully static — no server, no environment variables,
no database to provision.

## What was simplified vs the original

- No server: the original's Bun server actions and Drizzle/SQLite database
  are replaced by bundled catalogue data + `localStorage`. Accounts are
  email-based with no password (demo only).
- No live stock sync between browsers: stock decrements only in the
  browser that placed the order.
- No real payment, no real email, no BookChor account: e-book purchases
  are recorded in-app with the exact store link and a downloadable PDF,
  exactly as in the original.
- The original was built on Muse's Hatch space SDK (`@hatch/space-sdk`);
  this port contains no Hatch imports at all.
