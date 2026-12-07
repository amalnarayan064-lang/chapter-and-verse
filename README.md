# Chapter & Verse

A playful book marketplace where people sign up to buy and sell books.

Browse a shelf of real books with real covers, shop by genre (Fiction, Games,
Kids and more), check the Top-Selling section, add books to a cart, and check
out in Indian rupees (₹) with a delivery address and calculated shipping.
eBooks are available for many titles. Signing up also lets you list your own
books for sale.

Prices are shown with a small mark-up over the cheapest trusted store price
(BookChor for pre-loved copies, Amazon India / Flipkart for new ones), and
checkout shows the trusted store where the best copy was found.

## Tech

- React 19 + TypeScript client (`client/`)
- Server actions in `server/src/` (`actions.ts`, `schema.ts`,
  `catalog-expanded.ts` — the 1,136-book catalogue)
- SQLite via Drizzle ORM, migrations in `drizzle/`
- Bun 1.3 as the runtime and package manager

## Run locally (Bun)

```sh
bun install
bun run build
```

> **Note:** this snapshot was built as a Muse (Hatch) TypeScript space. The
> server actions and client build import `@hatch/space-sdk`, which is a
> `file:` dependency on the Hatch runtime and is not published to npm, and the
> database is opened by the Hatch runtime. So `bun install` / `bun run build`
> will not work as-is outside Muse — the space-sdk layer needs to be replaced
> with plain API routes and a hosted database before this can run on a host
> like Vercel. See the notes in the repo history / deployment plan.

## Data

User accounts, carts, orders, addresses and saved payment details (UPI id, or
card brand + last 4 digits only — full card numbers are never stored) live in
the app's SQLite database (`app.db`), which is intentionally **not** committed
to this repository.
