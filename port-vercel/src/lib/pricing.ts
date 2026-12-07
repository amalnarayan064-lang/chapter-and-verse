// Pricing, shipping and trusted-store rules for Chapter & Verse.
// Mirrors the original Hatch app's server logic exactly, in Indian paise
// (₹1 = 100 paise).

export function money(paise: number): string {
  const rupees = paise / 100;
  const formatted = rupees.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `₹${formatted}`;
}

export function fmtCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

// Every price on our site is the cheapest trusted site's price plus a
// markup of whichever is lower — 20% of the cheapest price, or ₹50 flat.
// BookChor is the cheapest trusted site (pre-loved copies); Amazon India
// and Flipkart are the trusted alternatives for new copies.
export const CHEAPEST_SITE = "BookChor";

export function siteMarkupCents(cheapestCents: number): number {
  return Math.min(5000, Math.floor(cheapestCents * 0.2));
}

export function cheapestFromOurPrice(ourCents: number): number {
  if (ourCents >= 30000) return ourCents - 5000;
  return Math.round(ourCents / 1.2);
}

// E-book price for every book: the cheapest site's e-book price is the base
// (a quarter of our paperback price), and our e-book price adds the same
// markup — whichever is lower of ₹50 flat or 20% of that base.
export function ebookPriceCents(paperbackCents: number): number {
  const base = Math.floor(paperbackCents / 4);
  return base + Math.min(5000, Math.floor(base * 0.2));
}

export function ebookExtraCents(paperbackCents: number): number {
  const base = Math.floor(paperbackCents / 4);
  return Math.min(5000, Math.floor(base * 0.2));
}

export function discountPct(priceCents: number, originalPriceCents: number | null): number | null {
  if (!originalPriceCents || originalPriceCents <= priceCents) return null;
  return Math.round((1 - priceCents / originalPriceCents) * 100);
}

export function coverUrl(isbn: string): string | null {
  return isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg` : null;
}

// ---------------------------------------------------------------------------
// Delivery: paperbacks are delivered by our courier partner Delhivery.
// The shipping total is worked out from the destination PIN code zone plus
// the number of paperbacks. The buyer always sees only the final shipping
// total before confirming — the ₹20 handling is folded into that total and
// is never shown as a separate line.
// E-books are delivered instantly and never pay shipping.
// ---------------------------------------------------------------------------

export const DELIVERY_PARTNER = "Delhivery";
export const DELIVERY_PARTNER_URL = "https://www.delhivery.com/";
// Folded into every paperback order's shipping total; never displayed alone.
const HANDLING_PAISE = 2000;

const PIN_ZONES: Record<string, { label: string; basePaise: number; eta: string }> = {
  "1": { label: "North India", basePaise: 5900, eta: "3–4 days" },
  "2": { label: "North India", basePaise: 5900, eta: "3–4 days" },
  "3": { label: "West India", basePaise: 6900, eta: "3–4 days" },
  "4": { label: "West & Central India", basePaise: 4900, eta: "2–3 days" },
  "5": { label: "South India", basePaise: 6900, eta: "3–4 days" },
  "6": { label: "South India", basePaise: 7900, eta: "4–5 days" },
  "7": { label: "East India", basePaise: 7900, eta: "4–5 days" },
  "8": { label: "East & North-East India", basePaise: 8900, eta: "5–7 days" },
  "9": { label: "APS / remote", basePaise: 9900, eta: "5–7 days" },
};

export type ShippingQuote = {
  zone: string;
  shippingCents: number;
  eta: string;
  partner: string;
  partnerUrl: string;
};

export function shippingQuote(pinCode: string, paperbackQty: number): ShippingQuote {
  if (paperbackQty <= 0) {
    return {
      zone: "Instant delivery",
      shippingCents: 0,
      eta: "Instant — e-book PDFs are delivered to your email right away",
      partner: DELIVERY_PARTNER,
      partnerUrl: DELIVERY_PARTNER_URL,
    };
  }
  const zone = PIN_ZONES[pinCode.charAt(0)] ?? PIN_ZONES["4"]!;
  // Base covers the first 2 paperbacks; each extra paperback adds ₹15.
  const delivery = zone.basePaise + Math.max(0, paperbackQty - 2) * 1500;
  return {
    zone: zone.label,
    shippingCents: delivery + HANDLING_PAISE,
    eta: zone.eta,
    partner: DELIVERY_PARTNER,
    partnerUrl: DELIVERY_PARTNER_URL,
  };
}

// ---------------------------------------------------------------------------
// Trusted stores: the same books, lined up at established Indian bookstores
// matched by the book's real ISBN-13, deliverable to the same address.
// BookChor (pre-loved specialist) when the ISBN is known, otherwise Amazon
// India. Flipkart is always offered as the alternative. The links are the
// store's own public search for the book's ISBN — the buyer confirms the
// order on the store's own checkout; this marketplace holds no store
// account and takes no real payment.
// ---------------------------------------------------------------------------

export type TrustedStore = { site: string; note: string; url: string; recommended: boolean };

const TRUSTED_STORES = [
  {
    name: "BookChor",
    note: "Pre-loved book specialist — usually the most affordable for used copies",
    url: (q: string) => `https://www.bookchor.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    name: "Amazon India",
    note: "India's largest bookstore — widest catalogue, buyer protection on every order",
    url: (q: string) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
  },
  {
    name: "Flipkart",
    note: "Trusted Indian marketplace with its own book store and buyer protection",
    url: (q: string) => `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`,
  },
] as const;

export function externalOptionsFor(title: string, isbn: string, author: string): {
  recommended: string;
  options: TrustedStore[];
} {
  const query = isbn.trim() ? isbn.trim() : `${title} ${author}`.trim();
  const recommended = isbn.trim() ? "BookChor" : "Amazon India";
  return {
    recommended,
    options: TRUSTED_STORES.map((s) => ({
      site: s.name,
      note: s.note,
      url: s.url(query),
      recommended: s.name === recommended,
    })),
  };
}

export function cheapestEbookStore(title: string, isbn: string, author: string): TrustedStore {
  const opts = externalOptionsFor(title, isbn, author);
  return (
    opts.options.find((o) => o.site === CHEAPEST_SITE) ??
    opts.options.find((o) => o.recommended) ??
    opts.options[0]!
  );
}
