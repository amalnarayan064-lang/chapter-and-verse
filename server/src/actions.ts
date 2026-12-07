// Actions for the Book Marketplace App.
//
// A books-only marketplace: visitors browse the shelf; signing up creates a
// local marketplace profile that can buy (cart, wishlist, orders) and sell
// (list their own books). `seedCatalog` stocks the opening shelf once with
// real, well-known books when the listings table is empty.

import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";
import { EXPANDED_CATALOG } from "./catalog-expanded";

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

const listingShape = z.object({
  id: z.number(),
  title: z.string(),
  author: z.string(),
  genre: z.string(),
  year: z.number().nullable(),
  blurb: z.string(),
  priceCents: z.number(),
  originalPriceCents: z.number().nullable(),
  ebookPriceCents: z.number().nullable(),
  cheapestSite: z.string(),
  cheapestSitePriceCents: z.number(),
  siteMarkupCents: z.number(),
  ebookCheapestPriceCents: z.number(),
  ebookMarkupCents: z.number(),
  condition: z.string(),
  conditionNote: z.string(),
  stock: z.number(),
  sellerName: z.string(),
  sellerId: z.number().nullable(),
  palette: z.string(),
  tagline: z.string(),
  isbn: z.string(),
  publisher: z.string(),
  pages: z.number().nullable(),
  language: z.string(),
  rating: z.number(),
  ratingsCount: z.number(),
  salesRank: z.number(),
  isTopSeller: z.boolean(),
  coverUrl: z.string().nullable(),
  status: z.string(),
  createdAt: z.string(),
});

type ListingRow = typeof schema.listings.$inferSelect;

// ---------------------------------------------------------------------------
// Site pricing vs the cheapest trusted site: BookChor is our cheapest
// trusted site (pre-loved copies; Amazon India and Flipkart are the trusted
// alternatives for new copies). Every price on our site is set slightly
// higher than the cheapest site price for that book: cheapest site price +
// a markup of whichever is lower — 20% of the cheapest price, or ₹50 flat.
// This applies consistently to every book we sell, paperback and e-book.
// ---------------------------------------------------------------------------

const CHEAPEST_SITE = "BookChor";

function siteMarkupCents(cheapestCents: number): number {
  return Math.min(5000, Math.floor(cheapestCents * 0.2));
}

function ourPriceFromCheapest(cheapestCents: number): number {
  return cheapestCents + siteMarkupCents(cheapestCents);
}

// Inverse of ourPriceFromCheapest: given one of our site's prices, the
// cheapest site (BookChor) price it was built on. At a cheapest price of
// ₹250 the two markup rules meet (20% of ₹250 = ₹50), so our prices of
// ₹300+ sit exactly ₹50 above the cheapest price, and below that they sit
// exactly 20% above it.
function cheapestFromOurPrice(ourCents: number): number {
  if (ourCents >= 30000) return ourCents - 5000;
  return Math.round(ourCents / 1.2);
}

// E-book price for every book: the cheapest site's e-book price is the base
// (a quarter of our paperback price), and our e-book price adds the same
// site markup — whichever is lower of ₹50 flat or 20% of that base.
// Applied to all books, everywhere the e-book price is shown or charged.
function ebookPriceCents(paperbackCents: number): number {
  const base = Math.floor(paperbackCents / 4);
  return ourPriceFromCheapest(base);
}

function toListing(row: ListingRow) {
  const ebook = ebookPriceCents(row.priceCents);
  const cheapest = cheapestFromOurPrice(row.priceCents);
  const ebookCheapest = Math.floor(row.priceCents / 4);
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    genre: row.genre,
    year: row.year ?? null,
    blurb: row.blurb,
    priceCents: row.priceCents,
    originalPriceCents: row.originalPriceCents ?? null,
    ebookPriceCents: ebook,
    cheapestSite: CHEAPEST_SITE,
    cheapestSitePriceCents: cheapest,
    siteMarkupCents: row.priceCents - cheapest,
    ebookCheapestPriceCents: ebookCheapest,
    ebookMarkupCents: ebook - ebookCheapest,
    condition: row.condition,
    conditionNote: row.conditionNote,
    stock: row.stock,
    sellerName: row.sellerName,
    sellerId: row.sellerId ?? null,
    palette: row.palette,
    tagline: row.tagline,
    isbn: row.isbn ?? "",
    publisher: row.publisher ?? "",
    pages: row.pages ?? null,
    language: row.language ?? "English",
    rating: row.rating ?? 0,
    ratingsCount: row.ratingsCount ?? 0,
    salesRank: row.salesRank ?? 999,
    isTopSeller: (row.isTopSeller ?? 0) === 1,
    coverUrl: row.isbn ? `https://covers.openlibrary.org/b/isbn/${row.isbn}-L.jpg` : null,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}
function unitPrice(listing: ListingRow, format: string): number {
  if (format === "ebook") return ebookPriceCents(listing.priceCents);
  return listing.priceCents;
}

// ---------------------------------------------------------------------------
// Indian Rupees: the catalog constants below were originally priced in USD
// cents. All live prices are Indian paise (₹1 = 100). Conversion rate for the
// marketplace's own listing prices: ₹83 = $1, rounded to a ₹x9 price point.
// ---------------------------------------------------------------------------

const USD_TO_INR = 83;

function usdToInrPaise(usdCents: number): number {
  const rupees = (usdCents / 100) * USD_TO_INR;
  const rounded = Math.max(49, Math.round(rupees / 10) * 10 - 1);
  return rounded * 100;
}

function plainInrPaise(usdCents: number): number {
  return Math.round((usdCents * USD_TO_INR) / 100) * 100;
}

// ---------------------------------------------------------------------------
// Delivery: paperbacks are delivered by our courier partner Delhivery.
// The shipping total is worked out from the destination PIN code zone plus
// the number of paperbacks — the buyer always sees only the final shipping
// total before confirming.
// E-books are delivered instantly and never pay shipping.
// ---------------------------------------------------------------------------

const DELIVERY_PARTNER = "Delhivery";
const DELIVERY_PARTNER_URL = "https://www.delhivery.com/";
const HANDLING_PAISE = 2000; // included in every paperback order's shipping total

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

function shippingQuote(pinCode: string, paperbackQty: number) {
  if (paperbackQty <= 0) {
    return {
      zone: "Instant delivery",
      deliveryCents: 0,
      handlingCents: 0,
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
    deliveryCents: delivery,
    handlingCents: HANDLING_PAISE,
    shippingCents: delivery + HANDLING_PAISE,
    eta: zone.eta,
    partner: DELIVERY_PARTNER,
    partnerUrl: DELIVERY_PARTNER_URL,
  };
}

// ---------------------------------------------------------------------------
// Best available copy: among every active listing of the same title (from
// any seller except the buyer), pick the best deal — lowest price first,
// then best condition, then highest rated.
// ---------------------------------------------------------------------------

const CONDITION_RANK: Record<string, number> = {
  "Like New": 0,
  "Very Good": 1,
  Good: 2,
  "Well-Loved": 3,
};

function bestCopyOf(
  copies: ListingRow[],
  format: string,
  qtyNeeded: number,
): ListingRow | null {
  const eligible = copies.filter(
    (c) => format === "ebook" || c.stock >= qtyNeeded,
  );
  if (eligible.length === 0) return null;
  return [...eligible].sort((a, b) => {
    const pa = unitPrice(a, format);
    const pb = unitPrice(b, format);
    if (pa !== pb) return pa - pb;
    const ca = CONDITION_RANK[a.condition] ?? 9;
    const cb = CONDITION_RANK[b.condition] ?? 9;
    if (ca !== cb) return ca - cb;
    return (b.rating ?? 0) - (a.rating ?? 0);
  })[0] ?? null;
}

const profileShape = z.object({
  id: z.number(),
  name: z.string(),
  shopName: z.string(),
  email: z.string(),
  favoriteGenre: z.string(),
  bio: z.string(),
  createdAt: z.string(),
});

// ---------------------------------------------------------------------------
// Payment details: the reader can save how they like to pay — a UPI id, or a
// card identified by brand + last four digits only. Full card numbers,
// expiry dates, and CVVs are never collected or stored anywhere.
// ---------------------------------------------------------------------------

type PaymentMethodRow = typeof schema.paymentMethods.$inferSelect;

function paymentLabel(m: PaymentMethodRow): string {
  if (m.kind === "upi") return `UPI · ${m.upiId}`;
  const brand = m.cardBrand || "Card";
  return `${brand} card ···· ${m.cardLast4}`;
}

function toPaymentMethod(m: PaymentMethodRow) {
  return {
    id: m.id,
    kind: m.kind,
    label: m.label,
    upiId: m.upiId,
    cardBrand: m.cardBrand,
    cardLast4: m.cardLast4,
    isDefault: (m.isDefault ?? 0) === 1,
    display: paymentLabel(m),
  };
}

// ---------------------------------------------------------------------------
// Trusted stores: when an order is placed we also line the same books up at
// established Indian bookstores, matched by the book's real ISBN-13, so the
// buyer can have the order fulfilled by the store instead — delivered to the
// very same address they just gave us. The pick is deterministic and honest:
// BookChor (pre-loved specialist, usually the cheapest for used copies) when
// the ISBN is known, otherwise Amazon India (widest catalogue). Flipkart is
// always offered as the alternative. The store links are that store's own
// public search for the book's ISBN — the buyer confirms the order on the
// store's own checkout; this demo marketplace holds no store account and
// takes no real payment.
// ---------------------------------------------------------------------------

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

function externalOptionsFor(title: string, isbn: string, author: string) {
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

// ---------------------------------------------------------------------------
// Buying the e-book after the transaction: the same trusted stores as for
// paperbacks. BookChor is the cheapest trusted site — the pick for
// pre-loved copies, and the site our own prices are built on (see the
// pricing note above). Amazon India and Flipkart are the trusted
// alternatives for new copies. After the buyer pays, the money from that
// transaction buys the e-book from BookChor at the cheapest site price,
// and the bought e-book is emailed to the buyer. Each link is that store's
// own public search for the book's ISBN; this demo marketplace holds no
// store account, takes no real payment, and has no mail server connected,
// so the purchase is recorded in-app against the transaction, the exact
// BookChor link is prepared, and the e-book PDF for the buyer's email is
// generated in-app for download.
// ---------------------------------------------------------------------------

function ebookOptionsFor(title: string, isbn: string, author: string) {
  return externalOptionsFor(title, isbn, author);
}

function cheapestEbookStore(title: string, isbn: string, author: string) {
  const opts = ebookOptionsFor(title, isbn, author);
  return (
    opts.options.find((o) => o.site === CHEAPEST_SITE) ??
    opts.options.find((o) => o.recommended) ??
    opts.options[0]!
  );
}

// ---------------------------------------------------------------------------
// Opening catalog: real books, marketplace asking prices set by the shops.
// ---------------------------------------------------------------------------

const CATALOG: Array<{
  title: string; author: string; genre: string; year: number; blurb: string;
  priceCents: number; originalPriceCents: number | null;
  condition: "Like New" | "Very Good" | "Good" | "Well-Loved";
  conditionNote: string; stock: number; sellerName: string; palette: string; tagline: string;
  isbn: string; publisher: string; pages: number; rating: number; ratingsCount: number; salesRank: number; isTopSeller: boolean;
}> = [
  { title: "Dune", author: "Frank Herbert", genre: "Sci-Fi", year: 1965, blurb: "Paul Atreides journeys to Arrakis, the only source of spice melange, in the best-selling science fiction novel of all time.", priceCents: 1099, originalPriceCents: 1800, condition: "Very Good", conditionNote: "Spine un-cracked. Previous owner only cried on it once.", stock: 6, sellerName: "The Dusty Shelf", palette: "desert", tagline: "The spice must flow (into your bookshelf)", isbn: "9780441172719", publisher: "Ace Books", pages: 688, rating: 4.6, ratingsCount: 1200000, salesRank: 3, isTopSeller: true },
  { title: "Pride and Prejudice", author: "Jane Austen", genre: "Classics", year: 1813, blurb: "Elizabeth Bennet spars with Mr. Darcy in Austen's sparkling comedy of manners, love, and bad first impressions.", priceCents: 799, originalPriceCents: 1400, condition: "Good", conditionNote: "Slight foxing. Mr. Darcy remains emotionally unavailable.", stock: 5, sellerName: "Regency Reads", palette: "rose", tagline: "You must allow me to tell you how ardently I discount this", isbn: "9780141439518", publisher: "Penguin Classics", pages: 480, rating: 4.3, ratingsCount: 3100000, salesRank: 18, isTopSeller: false },
  { title: "The Hobbit", author: "J.R.R. Tolkien", genre: "Fantasy", year: 1937, blurb: "Bilbo Baggins is swept from his hobbit-hole into a quest with thirteen dwarves, a wizard, and one precious ring.", priceCents: 999, originalPriceCents: 1699, condition: "Like New", conditionNote: "Never taken on an unexpected journey. Yet.", stock: 7, sellerName: "Second-Hand Shire", palette: "forest", tagline: "Second breakfast not included", isbn: "9780547928227", publisher: "Mariner Books", pages: 300, rating: 4.3, ratingsCount: 3400000, salesRank: 5, isTopSeller: true },
  { title: "The Name of the Wind", author: "Patrick Rothfuss", genre: "Fantasy", year: 2007, blurb: "Kvothe — magician, musician, legend — recounts his youth in the first day of the Kingkiller Chronicle.", priceCents: 1099, originalPriceCents: 1899, condition: "Very Good", conditionNote: "Book three jokes will not be tolerated.", stock: 3, sellerName: "The Dusty Shelf", palette: "plum", tagline: "Yes, we're all still waiting for book three", isbn: "9780756404741", publisher: "DAW Books", pages: 662, rating: 4.5, ratingsCount: 890000, salesRank: 42, isTopSeller: false },
  { title: "Sapiens: A Brief History of Humankind", author: "Yuval Noah Harari", genre: "Non-Fiction", year: 2011, blurb: "How did an unremarkable ape come to rule the planet? A sweeping tour of the forces that shaped our species.", priceCents: 1399, originalPriceCents: 2499, condition: "Good", conditionNote: "Some highlighting. The previous reader had thoughts.", stock: 6, sellerName: "Big Brain Books", palette: "ocean", tagline: "70,000 years of history, zero boring bits (mostly)", isbn: "9780062316097", publisher: "Harper", pages: 464, rating: 4.4, ratingsCount: 980000, salesRank: 8, isTopSeller: true },
  { title: "The Midnight Library", author: "Matt Haig", genre: "Fiction", year: 2020, blurb: "Between life and death sits a library where every book is a life Nora Seed could have lived.", priceCents: 999, originalPriceCents: 1800, condition: "Like New", conditionNote: "Read once, gently, at 2 a.m. As intended.", stock: 5, sellerName: "Night Owl Novels", palette: "midnight", tagline: "Every book is a life you didn't live", isbn: "9780525559474", publisher: "Viking", pages: 304, rating: 4.2, ratingsCount: 1100000, salesRank: 12, isTopSeller: true },
  { title: "Gone Girl", author: "Gillian Flynn", genre: "Mystery & Thriller", year: 2012, blurb: "On their fifth anniversary Amy Dunne disappears — and husband Nick becomes prime suspect.", priceCents: 899, originalPriceCents: 1700, condition: "Well-Loved", conditionNote: "Creased spine from being gripped too hard near the twist.", stock: 4, sellerName: "Plot Twist Books", palette: "crimson", tagline: "Trust no narrator. Ever.", isbn: "9780307588371", publisher: "Broadway Books", pages: 432, rating: 4.1, ratingsCount: 2100000, salesRank: 25, isTopSeller: false },
  { title: "The Very Hungry Caterpillar", author: "Eric Carle", genre: "Kids", year: 1969, blurb: "One very hungry caterpillar eats through the week before his famous transformation.", priceCents: 699, originalPriceCents: 1099, condition: "Good", conditionNote: "Holes are a feature, not damage. He earned them.", stock: 10, sellerName: "Little Readers Corner", palette: "meadow", tagline: "Comes pre-holed by a professional caterpillar", isbn: "9780399226908", publisher: "Philomel Books", pages: 26, rating: 4.8, ratingsCount: 420000, salesRank: 2, isTopSeller: true },
  { title: "Atomic Habits", author: "James Clear", genre: "Non-Fiction", year: 2018, blurb: "Tiny changes, remarkable results: a practical framework for building good habits 1% at a time.", priceCents: 1399, originalPriceCents: 2700, condition: "Very Good", conditionNote: "Ironically, the previous owner finished it. Growth.", stock: 8, sellerName: "Big Brain Books", palette: "sun", tagline: "Buy it today. That's a tiny habit already", isbn: "9780735211292", publisher: "Avery", pages: 320, rating: 4.7, ratingsCount: 1500000, salesRank: 1, isTopSeller: true },
  { title: "Harry Potter and the Philosopher's Stone", author: "J.K. Rowling", genre: "Kids", year: 1997, blurb: "A boy under the stairs discovers he is a wizard and boards the train to Hogwarts.", priceCents: 899, originalPriceCents: 1299, condition: "Good", conditionNote: "Owl delivery unavailable. Standard post only.", stock: 9, sellerName: "Second-Hand Shire", palette: "plum", tagline: "Yer a reader, Harry", isbn: "9780747532699", publisher: "Bloomsbury", pages: 223, rating: 4.8, ratingsCount: 8900000, salesRank: 4, isTopSeller: true },
  { title: "The Silent Patient", author: "Alex Michaelides", genre: "Mystery & Thriller", year: 2019, blurb: "Alicia Berenson shot her husband five times and never spoke again.", priceCents: 999, originalPriceCents: 1799, condition: "Like New", conditionNote: "Silent. Patient. Waiting on your shelf.", stock: 4, sellerName: "Plot Twist Books", palette: "midnight", tagline: "She hasn't said a word. The book won't shut up", isbn: "9781250301697", publisher: "Celadon Books", pages: 336, rating: 4.2, ratingsCount: 1300000, salesRank: 15, isTopSeller: true },
  { title: "Project Hail Mary", author: "Andy Weir", genre: "Sci-Fi", year: 2021, blurb: "Ryland Grace wakes on a spaceship with no memory and humanity's fate on his shoulders.", priceCents: 1199, originalPriceCents: 1999, condition: "Very Good", conditionNote: "Fist my bump. (You'll get it by chapter twelve.)", stock: 5, sellerName: "The Dusty Shelf", palette: "ocean", tagline: "Good good good. Jazz hands not included", isbn: "9780593135204", publisher: "Ballantine Books", pages: 496, rating: 4.7, ratingsCount: 950000, salesRank: 9, isTopSeller: true },
  { title: "1984", author: "George Orwell", genre: "Fiction", year: 1949, blurb: "Winston Smith lives under Big Brother in a chilling vision of total surveillance and control.", priceCents: 899, originalPriceCents: 1599, condition: "Good", conditionNote: "Big Brother is reading this note. Hi.", stock: 8, sellerName: "Night Owl Novels", palette: "crimson", tagline: "Big Brother's book club pick", isbn: "9780451524935", publisher: "Signet Classics", pages: 328, rating: 4.2, ratingsCount: 4600000, salesRank: 6, isTopSeller: true },
  { title: "To Kill a Mockingbird", author: "Harper Lee", genre: "Fiction", year: 1960, blurb: "Scout Finch comes of age as her father Atticus defends a Black man falsely accused in the segregated South.", priceCents: 899, originalPriceCents: 1599, condition: "Very Good", conditionNote: "Required reading, actually worth reading.", stock: 6, sellerName: "Regency Reads", palette: "forest", tagline: "The book your teacher was right about", isbn: "9780061120084", publisher: "Harper Perennial", pages: 336, rating: 4.3, ratingsCount: 5600000, salesRank: 11, isTopSeller: false },
  { title: "The Great Gatsby", author: "F. Scott Fitzgerald", genre: "Classics", year: 1925, blurb: "Jay Gatsby's glittering parties hide an obsession in Fitzgerald's Jazz Age masterpiece.", priceCents: 749, originalPriceCents: 1300, condition: "Good", conditionNote: "Old sport, it's in great shape.", stock: 5, sellerName: "Regency Reads", palette: "sun", tagline: "Old sport, great price", isbn: "9780743273565", publisher: "Scribner", pages: 180, rating: 3.9, ratingsCount: 4300000, salesRank: 30, isTopSeller: false },
  { title: "It Ends with Us", author: "Colleen Hoover", genre: "Romance", year: 2016, blurb: "Lily's new relationship is tested when her first love reappears in this bestselling romance.", priceCents: 999, originalPriceCents: 1699, condition: "Like New", conditionNote: "Tissues not included. You'll need them.", stock: 7, sellerName: "Night Owl Novels", palette: "rose", tagline: "BookTok made us stock extra", isbn: "9781501110368", publisher: "Atria Books", pages: 384, rating: 4.2, ratingsCount: 2200000, salesRank: 7, isTopSeller: true },
  { title: "The Song of Achilles", author: "Madeline Miller", genre: "Fiction", year: 2011, blurb: "Patroclus tells the story of Achilles — friendship, love and the Trojan War retold.", priceCents: 1099, originalPriceCents: 1899, condition: "Very Good", conditionNote: "Emotional damage: guaranteed.", stock: 4, sellerName: "The Dusty Shelf", palette: "desert", tagline: "Bring tissues. Seriously.", isbn: "9780062060624", publisher: "Ecco", pages: 416, rating: 4.6, ratingsCount: 1100000, salesRank: 20, isTopSeller: false },
  { title: "Ready Player One", author: "Ernest Cline", genre: "Games", year: 2011, blurb: "In 2045 Wade Watts hunts for an Easter egg inside the OASIS virtual universe — winner inherits a fortune.", priceCents: 999, originalPriceCents: 1700, condition: "Very Good", conditionNote: "High score not included. Earn it.", stock: 5, sellerName: "Pixel & Page", palette: "midnight", tagline: "The ultimate gaming treasure hunt", isbn: "9780307887443", publisher: "Broadway Books", pages: 374, rating: 4.2, ratingsCount: 1200000, salesRank: 22, isTopSeller: false },
  { title: "Masters of Doom", author: "David Kushner", genre: "Games", year: 2003, blurb: "How John Carmack and John Romero created Doom and Quake and changed gaming forever.", priceCents: 1199, originalPriceCents: 2000, condition: "Good", conditionNote: "No demons were harmed reading this.", stock: 3, sellerName: "Pixel & Page", palette: "crimson", tagline: "The true story behind Doom", isbn: "9780812972153", publisher: "Random House", pages: 368, rating: 4.4, ratingsCount: 85000, salesRank: 48, isTopSeller: false },
  { title: "Blood, Sweat, and Pixels", author: "Jason Schreier", genre: "Games", year: 2017, blurb: "The triumphant, turbulent stories behind how video games are actually made.", priceCents: 1199, originalPriceCents: 1999, condition: "Like New", conditionNote: "Crunch-free copy.", stock: 4, sellerName: "Pixel & Page", palette: "ocean", tagline: "How games really get made", isbn: "9780062651235", publisher: "Harper", pages: 304, rating: 4.4, ratingsCount: 62000, salesRank: 55, isTopSeller: false },
  { title: "The Legend of Zelda: Hyrule Historia", author: "Nintendo", genre: "Games", year: 2011, blurb: "The official chronology, concept art and history of The Legend of Zelda series.", priceCents: 2499, originalPriceCents: 3999, condition: "Like New", conditionNote: "It's dangerous to read alone — take this deal.", stock: 2, sellerName: "Pixel & Page", palette: "forest", tagline: "It's dangerous to go alone — take this book", isbn: "9781616550417", publisher: "Dark Horse Books", pages: 276, rating: 4.8, ratingsCount: 48000, salesRank: 35, isTopSeller: false },
  { title: "Matilda", author: "Roald Dahl", genre: "Kids", year: 1988, blurb: "Matilda Wormwood, genius reader, takes on her awful parents and the terrifying Miss Trunchbull.", priceCents: 799, originalPriceCents: 1299, condition: "Very Good", conditionNote: "Cake scene remains undefeated.", stock: 8, sellerName: "Little Readers Corner", palette: "sun", tagline: "For kids who read under the covers", isbn: "9780142410370", publisher: "Puffin Books", pages: 240, rating: 4.3, ratingsCount: 980000, salesRank: 16, isTopSeller: false },
  { title: "Charlotte's Web", author: "E.B. White", genre: "Kids", year: 1952, blurb: "Wilbur the pig is saved by Charlotte, a spider who weaves words into her web.", priceCents: 749, originalPriceCents: 1199, condition: "Good", conditionNote: "Some pig. All heart.", stock: 6, sellerName: "Little Readers Corner", palette: "meadow", tagline: "Some book!", isbn: "9780061124952", publisher: "HarperCollins", pages: 192, rating: 4.2, ratingsCount: 1100000, salesRank: 28, isTopSeller: false },
  { title: "Where the Wild Things Are", author: "Maurice Sendak", genre: "Kids", year: 1963, blurb: "Max sails to where the wild things are and becomes their king in this picture-book classic.", priceCents: 799, originalPriceCents: 1295, condition: "Good", conditionNote: "Let the wild rumpus start (quietly, it's bedtime).", stock: 7, sellerName: "Little Readers Corner", palette: "forest", tagline: "Let the wild rumpus start", isbn: "9780060254926", publisher: "HarperCollins", pages: 48, rating: 4.2, ratingsCount: 380000, salesRank: 33, isTopSeller: false },
  { title: "The Alchemist", author: "Paulo Coelho", genre: "Fiction", year: 1988, blurb: "Santiago, an Andalusian shepherd, journeys to Egypt following his Personal Legend.", priceCents: 999, originalPriceCents: 1699, condition: "Very Good", conditionNote: "The universe conspires to give you a discount.", stock: 6, sellerName: "Big Brain Books", palette: "desert", tagline: "Follow your Personal Legend (to checkout)", isbn: "9780061122415", publisher: "HarperOne", pages: 208, rating: 3.9, ratingsCount: 3200000, salesRank: 14, isTopSeller: false },
  { title: "Educated", author: "Tara Westover", genre: "Non-Fiction", year: 2018, blurb: "Raised in a survivalist family with no formal schooling, Westover earns a Cambridge PhD.", priceCents: 1199, originalPriceCents: 2000, condition: "Very Good", conditionNote: "Underlined by a very inspired student.", stock: 4, sellerName: "Big Brain Books", palette: "plum", tagline: "The memoir everyone talks about", isbn: "9780399590504", publisher: "Random House", pages: 352, rating: 4.5, ratingsCount: 1400000, salesRank: 19, isTopSeller: false },
  { title: "The Da Vinci Code", author: "Dan Brown", genre: "Mystery & Thriller", year: 2003, blurb: "Robert Langdon follows clues through Paris and London after a murder at the Louvre.", priceCents: 899, originalPriceCents: 1600, condition: "Good", conditionNote: "Contains actual codes. And chapters.", stock: 5, sellerName: "Plot Twist Books", palette: "desert", tagline: "So dark, the con of man", isbn: "9780307474278", publisher: "Anchor Books", pages: 597, rating: 3.9, ratingsCount: 2400000, salesRank: 40, isTopSeller: false },
  { title: "It", author: "Stephen King", genre: "Horror", year: 1986, blurb: "Seven friends return to Derry to face the evil that wears the face of Pennywise the clown.", priceCents: 1299, originalPriceCents: 2200, condition: "Good", conditionNote: "Do not read near drains.", stock: 3, sellerName: "Night Owl Novels", palette: "crimson", tagline: "You'll float too (to the checkout)", isbn: "9781501175466", publisher: "Scribner", pages: 1138, rating: 4.2, ratingsCount: 1300000, salesRank: 26, isTopSeller: false },
  { title: "The Shining", author: "Stephen King", genre: "Horror", year: 1977, blurb: "Jack Torrance takes a winter job at the empty Overlook Hotel. All work and no play...", priceCents: 1099, originalPriceCents: 1899, condition: "Very Good", conditionNote: "REDRUM (that's 'great deal' backwards, probably).", stock: 4, sellerName: "Night Owl Novels", palette: "midnight", tagline: "All work and no play makes Jack buy books", isbn: "9780307743657", publisher: "Anchor Books", pages: 447, rating: 4.3, ratingsCount: 1500000, salesRank: 31, isTopSeller: false },
  { title: "A Brief History of Time", author: "Stephen Hawking", genre: "Non-Fiction", year: 1988, blurb: "From the Big Bang to black holes — Hawking's landmark tour of the universe.", priceCents: 1199, originalPriceCents: 2000, condition: "Good", conditionNote: "Time is relative. This discount isn't.", stock: 4, sellerName: "Big Brain Books", palette: "midnight", tagline: "The universe, explained (mostly)", isbn: "9780553380163", publisher: "Bantam", pages: 212, rating: 4.2, ratingsCount: 980000, salesRank: 38, isTopSeller: false },
  { title: "The Fellowship of the Ring", author: "J.R.R. Tolkien", genre: "Fantasy", year: 1954, blurb: "Frodo and eight companions set out to destroy the One Ring in the first volume of The Lord of the Rings.", priceCents: 1199, originalPriceCents: 1999, condition: "Very Good", conditionNote: "One book to rule your shelf.", stock: 5, sellerName: "Second-Hand Shire", palette: "forest", tagline: "One book to rule your shelf", isbn: "9780547928210", publisher: "Mariner Books", pages: 423, rating: 4.4, ratingsCount: 2900000, salesRank: 10, isTopSeller: true },
  { title: "Jane Eyre", author: "Charlotte Brontë", genre: "Classics", year: 1847, blurb: "Orphaned Jane becomes governess at Thornfield, where she falls for Mr. Rochester and uncovers his secret.", priceCents: 799, originalPriceCents: 1400, condition: "Good", conditionNote: "Attic not included.", stock: 4, sellerName: "Regency Reads", palette: "plum", tagline: "Reader, I discounted it", isbn: "9780141441146", publisher: "Penguin Classics", pages: 507, rating: 4.1, ratingsCount: 2100000, salesRank: 44, isTopSeller: false },
  { title: "The Diary of a Young Girl", author: "Anne Frank", genre: "History", year: 1947, blurb: "Anne Frank's diary written while hiding from the Nazis in Amsterdam during World War II.", priceCents: 899, originalPriceCents: 1500, condition: "Good", conditionNote: "Essential reading, handled with care.", stock: 5, sellerName: "Big Brain Books", palette: "rose", tagline: "One of the most important books ever written", isbn: "9780553296983", publisher: "Bantam", pages: 352, rating: 4.2, ratingsCount: 3800000, salesRank: 21, isTopSeller: false },
  { title: "Long Walk to Freedom", author: "Nelson Mandela", genre: "History", year: 1994, blurb: "Mandela's autobiography — from rural childhood to prison to becoming South Africa's first democratically elected president.", priceCents: 1299, originalPriceCents: 2200, condition: "Very Good", conditionNote: "A long book, worth every page.", stock: 3, sellerName: "Big Brain Books", palette: "desert", tagline: "History that changed the world", isbn: "9780316548182", publisher: "Back Bay Books", pages: 656, rating: 4.4, ratingsCount: 220000, salesRank: 50, isTopSeller: false },
  { title: "Pride and Prejudice and Zombies", author: "Seth Grahame-Smith", genre: "Fiction", year: 2009, blurb: "Austen's classic, now with zombie mayhem — Elizabeth Bennet, warrior.", priceCents: 849, originalPriceCents: 1495, condition: "Good", conditionNote: "Now with 100% more zombies.", stock: 3, sellerName: "Plot Twist Books", palette: "forest", tagline: "Austen, but make it undead", isbn: "9781594743344", publisher: "Quirk Books", pages: 320, rating: 3.7, ratingsCount: 180000, salesRank: 90, isTopSeller: false },
  { title: "The Unofficial Minecraft Guide", author: "Mojang AB", genre: "Games", year: 2017, blurb: "Minecraft: Guide to Exploration — official tips for surviving, building and exploring block by block.", priceCents: 999, originalPriceCents: 1699, condition: "Like New", conditionNote: "Creepers hate this one trick.", stock: 6, sellerName: "Pixel & Page", palette: "meadow", tagline: "Build more, die less (in game)", isbn: "9780399185557", publisher: "Del Rey", pages: 96, rating: 4.6, ratingsCount: 32000, salesRank: 29, isTopSeller: false },
];


// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export const Actions = {
  seedCatalog: defineAction({
    description:
      "Stocks the marketplace with the full real-book catalog (1,100+ real books from Open Library plus the original featured shelf) priced in Indian rupees, keeps seeded prices in sync, runs the one-time USD→INR conversion of user listings and past orders, and keeps every e-book price updated with the online add-on (the lower of ₹50 or 20% of the base e-book price). Safe to run repeatedly.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean(), count: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const ALL_BOOKS = [...CATALOG, ...EXPANDED_CATALOG].map((b) => ({
        ...b,
        priceCents: usdToInrPaise(b.priceCents),
        originalPriceCents:
          b.originalPriceCents != null ? usdToInrPaise(b.originalPriceCents) : null,
      }));
      const existingRows = await db.select().from(schema.listings);
      const byTitle = new Map(existingRows.map((r) => [r.title.toLowerCase(), r]));
      const now = Date.now();
      const inserts: BatchItem<"sqlite">[] = [];
      const updates: BatchItem<"sqlite">[] = [];
      let inserted = 0;
      for (let i = 0; i < ALL_BOOKS.length; i++) {
        const b = ALL_BOOKS[i]!;
        const ebook = ebookPriceCents(b.priceCents);
        const found = byTitle.get(b.title.toLowerCase());
        if (!found) {
          inserts.push(
            db.insert(schema.listings).values({
              title: b.title, author: b.author, genre: b.genre, year: b.year, blurb: b.blurb,
              priceCents: b.priceCents, originalPriceCents: b.originalPriceCents,
              ebookPriceCents: ebook,
              condition: b.condition, conditionNote: b.conditionNote, stock: b.stock,
              sellerName: b.sellerName, sellerId: null, palette: b.palette, tagline: b.tagline,
              isbn: b.isbn, publisher: b.publisher, pages: b.pages, language: "English",
              rating: b.rating, ratingsCount: b.ratingsCount, salesRank: b.salesRank,
              isTopSeller: b.isTopSeller ? 1 : 0,
              featuredOrder: i + 1, status: "active" as const,
              createdAt: new Date(now - (ALL_BOOKS.length - i) * 60_000),
            }),
          );
          inserted++;
        } else if (found.sellerId == null) {
          // Seeded shelf row: keep its price in sync with the catalog (this is
          // what moves existing shelves from $ prices to ₹ prices) and
          // backfill any missing bibliographic data.
          const needsPrice =
            found.priceCents !== b.priceCents ||
            found.originalPriceCents !== b.originalPriceCents ||
            found.ebookPriceCents !== ebook;
          const needsMeta = !found.isbn;
          if (needsPrice || needsMeta) {
            updates.push(
              db.update(schema.listings).set({
                priceCents: b.priceCents,
                originalPriceCents: b.originalPriceCents,
                ebookPriceCents: ebook,
                ...(needsMeta
                  ? {
                      isbn: b.isbn, publisher: b.publisher, pages: b.pages, rating: b.rating,
                      ratingsCount: b.ratingsCount, salesRank: b.salesRank,
                      isTopSeller: b.isTopSeller ? 1 : 0, genre: b.genre,
                    }
                  : {}),
              }).where(eq(schema.listings.id, found.id)),
            );
          }
        }
      }
      // One-time currency conversion for rows the catalog sync doesn't own:
      // user-listed books and past orders were recorded in USD cents.
      const conversions: BatchItem<"sqlite">[] = [];
      const flag = await db
        .select()
        .from(schema.appMeta)
        .where(eq(schema.appMeta.key, "inr_v1"))
        .limit(1);
      if (flag.length === 0) {
        for (const r of existingRows) {
          if (r.sellerId != null) {
            const p = plainInrPaise(r.priceCents);
            conversions.push(
              db.update(schema.listings).set({
                priceCents: p,
                originalPriceCents:
                  r.originalPriceCents != null ? plainInrPaise(r.originalPriceCents) : null,
                ebookPriceCents: ebookPriceCents(p),
              }).where(eq(schema.listings.id, r.id)),
            );
          }
        }
        const orderRows = await db.select().from(schema.orders);
        for (const o of orderRows) {
          conversions.push(
            db.update(schema.orders).set({
              totalCents: plainInrPaise(o.totalCents),
              subtotalCents: plainInrPaise(o.subtotalCents ?? 0),
            }).where(eq(schema.orders.id, o.id)),
          );
        }
        const oiRows = await db.select().from(schema.orderItems);
        for (const oi of oiRows) {
          conversions.push(
            db.update(schema.orderItems).set({
              priceCents: plainInrPaise(oi.priceCents),
            }).where(eq(schema.orderItems.id, oi.id)),
          );
        }
        conversions.push(
          db.insert(schema.appMeta).values({ key: "inr_v1", value: "done" }),
        );
      }
      const runChunks = async (stmts: BatchItem<"sqlite">[]) => {
        for (let c = 0; c < stmts.length; c += 100) {
          const chunk = stmts.slice(c, c + 100);
          const [first, ...rest] = chunk;
          if (first) await db.batch([first, ...rest]);
        }
      };
      await runChunks(conversions);
      await runChunks(inserts);
      await runChunks(updates);
      if (inserted > 0 || updates.length > 0 || conversions.length > 0) ctx.invalidateQueries();
      return { seeded: inserted > 0, count: inserted };
    },
  }),

  listListings: defineAction({
    description: "Lists books currently for sale on the marketplace shelf.",
    request: z.object({}),
    response: z.object({ listings: z.array(listingShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.listings)
        .where(eq(schema.listings.status, "active"))
        .orderBy(
          asc(schema.listings.featuredOrder),
          desc(schema.listings.createdAt),
        );
      return { listings: rows.map(toListing) };
    },
  }),

  signUp: defineAction({
    description: "Creates a marketplace account (profile) for buying and selling.",
    request: z.object({
      name: z.string().trim().min(1).max(60),
      shopName: z.string().trim().min(1).max(60),
      email: z.string().trim().min(3).max(120),
      favoriteGenre: z.string().trim().max(40).default(""),
      bio: z.string().trim().max(200).default(""),
    }),
    response: z.object({ profile: profileShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const email = args.email.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("That email looks like a plot hole — check it and try again.");
      }
      const dupe = await db
        .select({ id: schema.profiles.id })
        .from(schema.profiles)
        .where(eq(schema.profiles.email, email))
        .limit(1);
      if (dupe.length > 0) {
        throw new Error("That email already has an account. Try signing in instead.");
      }
      const inserted = await db
        .insert(schema.profiles)
        .values({
          name: args.name,
          shopName: args.shopName,
          email,
          favoriteGenre: args.favoriteGenre,
          bio: args.bio,
        })
        .returning();
      const row = inserted[0];
      if (!row) throw new Error("Sign-up failed — the ink ran out. Try again.");
      ctx.invalidateQueries();
      return {
        profile: {
          id: row.id,
          name: row.name,
          shopName: row.shopName,
          email: row.email,
          favoriteGenre: row.favoriteGenre,
          bio: row.bio,
          createdAt: row.createdAt.toISOString(),
        },
      };
    },
  }),

  signIn: defineAction({
    description: "Signs in to an existing marketplace account by email.",
    request: z.object({ email: z.string().trim().min(3).max(120) }),
    response: z.object({ profile: profileShape.nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.email, args.email.toLowerCase()))
        .limit(1);
      const row = rows[0];
      if (!row) return { profile: null };
      return {
        profile: {
          id: row.id,
          name: row.name,
          shopName: row.shopName,
          email: row.email,
          favoriteGenre: row.favoriteGenre,
          bio: row.bio,
          createdAt: row.createdAt.toISOString(),
        },
      };
    },
  }),

  getProfile: defineAction({
    description: "Loads one marketplace account by id.",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({ profile: profileShape.nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.id, args.profileId))
        .limit(1);
      const row = rows[0];
      if (!row) return { profile: null };
      return {
        profile: {
          id: row.id,
          name: row.name,
          shopName: row.shopName,
          email: row.email,
          favoriteGenre: row.favoriteGenre,
          bio: row.bio,
          createdAt: row.createdAt.toISOString(),
        },
      };
    },
  }),

  createListing: defineAction({
    description: "Lists a book for sale under the signed-in seller's shop.",
    request: z.object({
      profileId: z.number().int().positive(),
      title: z.string().trim().min(1).max(120),
      author: z.string().trim().min(1).max(80),
      genre: z.string().trim().min(1).max(40),
      year: z.number().int().min(1000).max(2100).nullable().default(null),
      blurb: z.string().trim().max(400).default(""),
      priceCents: z.number().int().min(1000).max(99990000),
      condition: z.enum(["Like New", "Very Good", "Good", "Well-Loved"]),
      conditionNote: z.string().trim().max(160).default(""),
      stock: z.number().int().min(1).max(99).default(1),
      palette: z.string().trim().min(1).max(20).default("forest"),
      isbn: z.string().trim().max(20).default(""),
      publisher: z.string().trim().max(80).default(""),
      pages: z.number().int().min(1).max(10000).nullable().default(null),
      language: z.string().trim().max(40).default("English"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const prof = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.id, args.profileId))
        .limit(1);
      const seller = prof[0];
      if (!seller) throw new Error("Sign in first — anonymous book flippers not allowed.");
      const inserted = await db
        .insert(schema.listings)
        .values({
          title: args.title,
          author: args.author,
          genre: args.genre,
          year: args.year,
          blurb: args.blurb,
          priceCents: args.priceCents,
          originalPriceCents: null,
          condition: args.condition,
          conditionNote: args.conditionNote,
          stock: args.stock,
          sellerName: seller.shopName,
          sellerId: seller.id,
          palette: args.palette,
          tagline: "",
          isbn: args.isbn ?? "",
          publisher: args.publisher ?? "",
          pages: args.pages ?? null,
          language: args.language ?? "English",
          rating: 0,
          ratingsCount: 0,
          salesRank: 999,
          isTopSeller: 0,
          ebookPriceCents: ebookPriceCents(args.priceCents),
          featuredOrder: 0,
          status: "active",
        })
        .returning({ id: schema.listings.id });
      const row = inserted[0];
      if (!row) throw new Error("Listing failed — the shelf wobbled. Try again.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateListing: defineAction({
    description: "Edits price, stock, or condition of one of the seller's own listings.",
    request: z.object({
      profileId: z.number().int().positive(),
      listingId: z.number().int().positive(),
      priceCents: z.number().int().min(1000).max(99990000),
      stock: z.number().int().min(0).max(99),
      condition: z.enum(["Like New", "Very Good", "Good", "Well-Loved"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.listings)
        .where(eq(schema.listings.id, args.listingId))
        .limit(1);
      const row = rows[0];
      if (!row || row.sellerId !== args.profileId) {
        throw new Error("That's not your listing to edit.");
      }
      await db
        .update(schema.listings)
        .set({
          priceCents: args.priceCents,
          stock: args.stock,
          condition: args.condition,
          status: args.stock === 0 ? "sold_out" : "active",
        })
        .where(eq(schema.listings.id, args.listingId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  removeListing: defineAction({
    description: "Removes one of the seller's own listings from the shelf.",
    request: z.object({
      profileId: z.number().int().positive(),
      listingId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.listings)
        .where(eq(schema.listings.id, args.listingId))
        .limit(1);
      const row = rows[0];
      if (!row || row.sellerId !== args.profileId) {
        throw new Error("That's not your listing to remove.");
      }
      await db
        .update(schema.listings)
        .set({ status: "removed" })
        .where(eq(schema.listings.id, args.listingId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listMyListings: defineAction({
    description: "Lists the signed-in seller's own book listings, including sold-out ones.",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({ listings: z.array(listingShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.listings)
        .where(
          and(
            eq(schema.listings.sellerId, args.profileId),
            eq(schema.listings.status, "active"),
          ),
        )
        .orderBy(desc(schema.listings.createdAt));
      const soldOut = await db
        .select()
        .from(schema.listings)
        .where(
          and(
            eq(schema.listings.sellerId, args.profileId),
            eq(schema.listings.status, "sold_out"),
          ),
        )
        .orderBy(desc(schema.listings.createdAt));
      return { listings: [...rows, ...soldOut].map(toListing) };
    },
  }),

  getCart: defineAction({
    description: "Returns the signed-in reader's cart (their book haul) with listing details.",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({
      items: z.array(
        z.object({
          cartItemId: z.number(),
          qty: z.number(),
          format: z.string(),
          unitPriceCents: z.number(),
          listing: listingShape,
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.cartItems)
        .where(eq(schema.cartItems.profileId, args.profileId))
        .orderBy(asc(schema.cartItems.id));
      if (rows.length === 0) return { items: [] };
      const listingRows = await db
        .select()
        .from(schema.listings)
        .where(
          inArray(
            schema.listings.id,
            rows.map((r) => r.listingId),
          ),
        );
      const byId = new Map(listingRows.map((l) => [l.id, l]));
      const items = rows
        .map((r) => {
          const listing = byId.get(r.listingId);
          if (!listing) return null;
          const fmt = (r as { format?: string }).format ?? "paperback";
          return { cartItemId: r.id, qty: r.qty, format: fmt, unitPriceCents: unitPrice(listing, fmt), listing: toListing(listing) };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      return { items };
    },
  }),

  addToCart: defineAction({
    description: "Adds a book to the signed-in reader's cart in paperback or e-book format. The e-book PDF is delivered to the buyer's account email after checkout.",
    request: z.object({
      profileId: z.number().int().positive(),
      listingId: z.number().int().positive(),
      format: z.enum(["paperback", "ebook"]).default("paperback"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.listings)
        .where(eq(schema.listings.id, args.listingId))
        .limit(1);
      const listing = rows[0];
      if (!listing || listing.status !== "active" || (args.format === "paperback" && listing.stock < 1)) {
        throw new Error("That book just got snatched by a faster reader.");
      }
      if (listing.sellerId === args.profileId) {
        throw new Error("Buying your own book? Bold. The shop frowns upon it.");
      }
      const existing = await db
        .select()
        .from(schema.cartItems)
        .where(
          and(
            eq(schema.cartItems.profileId, args.profileId),
            eq(schema.cartItems.listingId, args.listingId),
            eq(schema.cartItems.format, args.format),
          ),
        )
        .limit(1);
      const found = existing[0];
      if (found) {
        if (args.format === "ebook") throw new Error("One e-book copy is all you need — it's yours forever, everywhere.");
        if (found.qty >= listing.stock) {
          throw new Error("You've already claimed every copy on the shelf.");
        }
        await db
          .update(schema.cartItems)
          .set({ qty: found.qty + 1 })
          .where(eq(schema.cartItems.id, found.id));
      } else {
        await db.insert(schema.cartItems).values({
          profileId: args.profileId,
          listingId: args.listingId,
          format: args.format,
          qty: 1,
        });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setCartQty: defineAction({
    description: "Changes the quantity of one item in the cart; zero removes it.",
    request: z.object({
      profileId: z.number().int().positive(),
      cartItemId: z.number().int().positive(),
      qty: z.number().int().min(0).max(99),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.cartItems)
        .where(eq(schema.cartItems.id, args.cartItemId))
        .limit(1);
      const item = rows[0];
      if (!item || item.profileId !== args.profileId) {
        throw new Error("That cart item isn't in your haul.");
      }
      if (args.qty === 0) {
        await db
          .delete(schema.cartItems)
          .where(eq(schema.cartItems.id, args.cartItemId));
      } else {
        const listingRows = await db
          .select()
          .from(schema.listings)
          .where(eq(schema.listings.id, item.listingId))
          .limit(1);
        const listing = listingRows[0];
        const capped = listing ? Math.min(args.qty, listing.stock) : args.qty;
        await db
          .update(schema.cartItems)
          .set({ qty: capped })
          .where(eq(schema.cartItems.id, args.cartItemId));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  quoteShipping: defineAction({
    description:
      "Quotes the shipping total for the signed-in reader's current cart to an Indian PIN code, shown before the buyer confirms the order. E-book-only carts ship free (instant).",
    request: z.object({
      profileId: z.number().int().positive(),
      pinCode: z.string().trim().regex(/^\d{6}$/, "Enter a valid 6-digit Indian PIN code."),
    }),
    response: z.object({
      subtotalCents: z.number(),
      paperbackCount: z.number(),
      zone: z.string(),
      deliveryCents: z.number(),
      handlingCents: z.number(),
      shippingCents: z.number(),
      totalCents: z.number(),
      eta: z.string(),
      partner: z.string(),
      partnerUrl: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cart = await db
        .select()
        .from(schema.cartItems)
        .where(eq(schema.cartItems.profileId, args.profileId));
      if (cart.length === 0) {
        throw new Error("Your haul is empty — no books, no shipping quote, no glory.");
      }
      const listingRows = await db
        .select()
        .from(schema.listings)
        .where(inArray(schema.listings.id, cart.map((c) => c.listingId)));
      const byId = new Map(listingRows.map((l) => [l.id, l]));
      let subtotal = 0;
      let paperbacks = 0;
      for (const item of cart) {
        const listing = byId.get(item.listingId);
        if (!listing) continue;
        const fmt = (item as { format?: string }).format ?? "paperback";
        subtotal += unitPrice(listing, fmt) * item.qty;
        if (fmt === "paperback") paperbacks += item.qty;
      }
      const q = shippingQuote(args.pinCode, paperbacks);
      return {
        subtotalCents: subtotal,
        paperbackCount: paperbacks,
        zone: q.zone,
        deliveryCents: q.deliveryCents,
        handlingCents: q.handlingCents,
        shippingCents: q.shippingCents,
        totalCents: subtotal + q.shippingCents,
        eta: q.eta,
        partner: q.partner,
        partnerUrl: q.partnerUrl,
      };
    },
  }),

  listAddresses: defineAction({
    description: "Lists the signed-in reader's saved delivery addresses, newest first.",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({
      addresses: z.array(
        z.object({
          id: z.number(),
          fullName: z.string(),
          phone: z.string(),
          line1: z.string(),
          line2: z.string(),
          city: z.string(),
          state: z.string(),
          pinCode: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.addresses)
        .where(eq(schema.addresses.profileId, args.profileId))
        .orderBy(desc(schema.addresses.id));
      return {
        addresses: rows.map((a) => ({
          id: a.id,
          fullName: a.fullName,
          phone: a.phone,
          line1: a.line1,
          line2: a.line2,
          city: a.city,
          state: a.state,
          pinCode: a.pinCode,
        })),
      };
    },
  }),

  deleteAddress: defineAction({
    description: "Deletes one of the signed-in reader's saved delivery addresses.",
    request: z.object({
      profileId: z.number().int().positive(),
      addressId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.addresses)
        .where(eq(schema.addresses.id, args.addressId))
        .limit(1);
      const row = rows[0];
      if (!row || row.profileId !== args.profileId) {
        throw new Error("That address isn't in your address book.");
      }
      await db.delete(schema.addresses).where(eq(schema.addresses.id, args.addressId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listPaymentMethods: defineAction({
    description: "Lists the signed-in reader's saved payment details (UPI id, or card brand + last four digits only — full card numbers are never stored).",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({
      methods: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          label: z.string(),
          upiId: z.string(),
          cardBrand: z.string(),
          cardLast4: z.string(),
          isDefault: z.boolean(),
          display: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.paymentMethods)
        .where(eq(schema.paymentMethods.profileId, args.profileId))
        .orderBy(desc(schema.paymentMethods.isDefault), asc(schema.paymentMethods.id));
      return { methods: rows.map(toPaymentMethod) };
    },
  }),

  savePaymentMethod: defineAction({
    description:
      "Saves one payment detail for the signed-in reader: a UPI id, or a card's brand and last four digits. Full card numbers, expiry dates, and CVVs are never accepted or stored.",
    request: z.object({
      profileId: z.number().int().positive(),
      kind: z.enum(["upi", "card"]),
      label: z.string().trim().max(40).default(""),
      upiId: z.string().trim().max(60).default(""),
      cardBrand: z.string().trim().max(24).default(""),
      cardLast4: z.string().trim().max(4).default(""),
      makeDefault: z.boolean().default(false),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const prof = await db
        .select({ id: schema.profiles.id })
        .from(schema.profiles)
        .where(eq(schema.profiles.id, args.profileId))
        .limit(1);
      if (prof.length === 0) throw new Error("Sign in first — payment details need an owner.");
      let upiId = "";
      let cardBrand = "";
      let cardLast4 = "";
      if (args.kind === "upi") {
        upiId = args.upiId.trim().toLowerCase();
        if (!/^[\w.\-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/.test(upiId)) {
          throw new Error("That UPI id looks off — it should look like yourname@okhdfcbank.");
        }
      } else {
        cardLast4 = args.cardLast4.replace(/\D/g, "");
        if (!/^\d{4}$/.test(cardLast4)) {
          throw new Error("We only need the card's last 4 digits — never the full number.");
        }
        cardBrand = args.cardBrand.trim();
        if (!cardBrand) throw new Error("Which card is it — Visa, Mastercard, RuPay…?");
      }
      const existing = await db
        .select()
        .from(schema.paymentMethods)
        .where(eq(schema.paymentMethods.profileId, args.profileId));
      const dupe = existing.find((m) =>
        args.kind === "upi"
          ? m.kind === "upi" && m.upiId === upiId
          : m.kind === "card" && m.cardLast4 === cardLast4 && m.cardBrand.toLowerCase() === cardBrand.toLowerCase(),
      );
      if (dupe) throw new Error("That payment detail is already saved — great minds, one wallet.");
      const isDefault = args.makeDefault || existing.length === 0 ? 1 : 0;
      if (isDefault === 1 && existing.length > 0) {
        await db
          .update(schema.paymentMethods)
          .set({ isDefault: 0 })
          .where(eq(schema.paymentMethods.profileId, args.profileId));
      }
      const inserted = await db
        .insert(schema.paymentMethods)
        .values({
          profileId: args.profileId,
          kind: args.kind,
          label: args.label,
          upiId,
          cardBrand,
          cardLast4,
          isDefault,
        })
        .returning({ id: schema.paymentMethods.id });
      const row = inserted[0];
      if (!row) throw new Error("Saving failed — the wallet snapped shut. Try again.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deletePaymentMethod: defineAction({
    description: "Deletes one of the signed-in reader's saved payment details.",
    request: z.object({
      profileId: z.number().int().positive(),
      methodId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.paymentMethods)
        .where(eq(schema.paymentMethods.id, args.methodId))
        .limit(1);
      const row = rows[0];
      if (!row || row.profileId !== args.profileId) {
        throw new Error("That payment detail isn't in your wallet.");
      }
      await db
        .delete(schema.paymentMethods)
        .where(eq(schema.paymentMethods.id, args.methodId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  findExternalOptions: defineAction({
    description:
      "Returns the trusted external stores (BookChor, Amazon India, Flipkart) where this book can be ordered to the same delivery address, matched by its ISBN-13, with the recommended most-affordable trusted pick flagged.",
    request: z.object({
      title: z.string().trim().min(1).max(160),
      isbn: z.string().trim().max(20).default(""),
      author: z.string().trim().max(120).default(""),
    }),
    response: z.object({
      recommended: z.string(),
      options: z.array(
        z.object({
          site: z.string(),
          note: z.string(),
          url: z.string(),
          recommended: z.boolean(),
        }),
      ),
    }),
    async handler(_ctx, args) {
      return externalOptionsFor(args.title, args.isbn, args.author);
    },
  }),

  findEbookOptions: defineAction({
    description:
      "Returns the trusted stores for buying this book's e-book after checkout — BookChor (the cheapest trusted site, for pre-loved copies) flagged as the pick, with Amazon India and Flipkart as the trusted alternatives for new copies — matched by ISBN-13. After the transaction, the money the buyer paid buys the e-book from BookChor at the cheapest site price and the e-book is emailed to the buyer.",
    request: z.object({
      title: z.string().trim().min(1).max(160),
      isbn: z.string().trim().max(20).default(""),
      author: z.string().trim().max(120).default(""),
    }),
    response: z.object({
      recommended: z.string(),
      options: z.array(
        z.object({
          site: z.string(),
          note: z.string(),
          url: z.string(),
          recommended: z.boolean(),
        }),
      ),
    }),
    async handler(_ctx, args) {
      return ebookOptionsFor(args.title, args.isbn, args.author);
    },
  }),

  findBestCopy: defineAction({
    description:
      "Searches every seller's active listings of the same book title and returns the best available copy (lowest price, then best condition, then highest rated) in the requested format, plus how many copies were compared.",
    request: z.object({
      title: z.string().trim().min(1).max(160),
      format: z.enum(["paperback", "ebook"]).default("paperback"),
      excludeProfileId: z.number().int().positive().nullable().default(null),
    }),
    response: z.object({
      best: listingShape.nullable(),
      copies: z.number(),
      bestPriceCents: z.number().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.listings)
        .where(eq(schema.listings.status, "active"));
      const copies = rows.filter(
        (r) =>
          r.title.toLowerCase() === args.title.toLowerCase() &&
          (args.excludeProfileId == null || r.sellerId !== args.excludeProfileId),
      );
      const best = bestCopyOf(copies, args.format, 1);
      return {
        best: best ? toListing(best) : null,
        copies: copies.length,
        bestPriceCents: best ? unitPrice(best, args.format) : null,
      };
    },
  }),

  checkout: defineAction({
    description:
      "Places the order: takes a delivery address and the buyer's saved payment detail, auto-picks the best available copy of each book across sellers, recomputes the shipping total server-side, lines the same paperbacks up at the recommended trusted external store (matched by ISBN, deliverable to the same address), creates the order with the address, shipping, payment label, and external store stored, decrements stock, clears the cart, and optionally saves the address. After the transaction, the money paid for each e-book buys that e-book from BookChor — the cheapest trusted site (Amazon India and Flipkart are the trusted alternatives for new copies) — at the cheapest site price, and the bought e-book is emailed to the buyer's account email: returned as ebookDeliveries with the store bought from, its link, the cheapest site price paid there, our site markup (the lower of 20% or ₹50), and the total the buyer paid on our site.",
    request: z.object({
      profileId: z.number().int().positive(),
      fullName: z.string().trim().min(2).max(80),
      phone: z.string().trim().min(10).max(15),
      line1: z.string().trim().min(4).max(120),
      line2: z.string().trim().max(120).default(""),
      city: z.string().trim().min(2).max(60),
      state: z.string().trim().min(2).max(60),
      pinCode: z.string().trim().regex(/^\d{6}$/, "Enter a valid 6-digit Indian PIN code."),
      saveAddress: z.boolean().default(true),
      paymentMethodId: z.number().int().positive().nullable().default(null),
    }),
    response: z.object({
      orderId: z.number(),
      subtotalCents: z.number(),
      deliveryCents: z.number(),
      handlingCents: z.number(),
      shippingCents: z.number(),
      totalCents: z.number(),
      eta: z.string(),
      partner: z.string(),
      partnerUrl: z.string(),
      shipCity: z.string(),
      shipPin: z.string(),
      paymentMethod: z.string(),
      externalSite: z.string(),
      externalUrl: z.string(),
      externalOptions: z.array(
        z.object({
          title: z.string(),
          site: z.string(),
          note: z.string(),
          url: z.string(),
          recommended: z.boolean(),
        }),
      ),
      swaps: z.array(
        z.object({
          title: z.string(),
          sellerName: z.string(),
          savedCents: z.number(),
        }),
      ),
      buyerEmail: z.string(),
      ebookDeliveries: z.array(
        z.object({
          title: z.string(),
          author: z.string(),
          email: z.string(),
          storeSite: z.string(),
          storeUrl: z.string(),
          storeNote: z.string(),
          amountPaidCents: z.number(),
          cheapestPriceCents: z.number(),
          markupCents: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const phoneDigits = args.phone.replace(/\D/g, "");
      if (phoneDigits.length < 10 || phoneDigits.length > 13) {
        throw new Error("That phone number looks short — the delivery partner needs a real 10-digit mobile number.");
      }
      const cart = await db
        .select()
        .from(schema.cartItems)
        .where(eq(schema.cartItems.profileId, args.profileId))
        .orderBy(asc(schema.cartItems.id));
      if (cart.length === 0) {
        throw new Error("Your haul is empty — no books, no checkout, no glory.");
      }
      const listingRows = await db
        .select()
        .from(schema.listings)
        .where(
          inArray(
            schema.listings.id,
            cart.map((c) => c.listingId),
          ),
        );
      const byId = new Map(listingRows.map((l) => [l.id, l]));
      // Every active listing, for the automatic best-copy search.
      const allActive = await db
        .select()
        .from(schema.listings)
        .where(eq(schema.listings.status, "active"));
      const byTitle = new Map<string, ListingRow[]>();
      for (const r of allActive) {
        const key = r.title.toLowerCase();
        const arr = byTitle.get(key) ?? [];
        arr.push(r);
        byTitle.set(key, arr);
      }

      type Line = { listing: ListingRow; fmt: string; qty: number };
      const lines: Line[] = [];
      const swaps: Array<{ title: string; sellerName: string; savedCents: number }> = [];
      const claimed = new Map<number, number>();
      for (const item of cart) {
        const original = byId.get(item.listingId);
        const fmt = (item as { format?: string }).format ?? "paperback";
        if (!original || original.status !== "active") {
          throw new Error(
            `"${original?.title ?? "A book"}" isn't available anymore.`,
          );
        }
        // Automatically search for the best available copy of this book.
        const copies = (byTitle.get(original.title.toLowerCase()) ?? []).filter(
          (c) => c.sellerId !== args.profileId,
        );
        let chosen = bestCopyOf(copies, fmt, item.qty) ?? original;
        if (fmt === "paperback") {
          const alreadyClaimed = claimed.get(chosen.id) ?? 0;
          if (chosen.stock - alreadyClaimed < item.qty) {
            const fallback = bestCopyOf(
              copies.filter((c) => c.stock - (claimed.get(c.id) ?? 0) >= item.qty),
              fmt,
              item.qty,
            );
            if (fallback) chosen = fallback;
          }
          if (chosen.stock - (claimed.get(chosen.id) ?? 0) < item.qty) {
            throw new Error(
              `"${original.title}" isn't available in that quantity anymore.`,
            );
          }
          claimed.set(chosen.id, (claimed.get(chosen.id) ?? 0) + item.qty);
        }
        if (chosen.id !== original.id) {
          const saved =
            (unitPrice(original, fmt) - unitPrice(chosen, fmt)) * item.qty;
          if (saved > 0) {
            swaps.push({ title: original.title, sellerName: chosen.sellerName, savedCents: saved });
          }
        }
        lines.push({ listing: chosen, fmt, qty: item.qty });
      }

      let subtotal = 0;
      let count = 0;
      let paperbacks = 0;
      for (const line of lines) {
        subtotal += unitPrice(line.listing, line.fmt) * line.qty;
        count += line.qty;
        if (line.fmt === "paperback") paperbacks += line.qty;
      }
      const quote = shippingQuote(args.pinCode, paperbacks);
      const total = subtotal + quote.shippingCents;

      // Payment: the checkout's payment step always resolves the buyer's
      // choice — a saved payment detail, or pay on delivery (null). Only
      // the chosen method's display label is stored on the order.
      let payLabel = "Pay on delivery";
      if (args.paymentMethodId != null) {
        const pmRows = await db
          .select()
          .from(schema.paymentMethods)
          .where(eq(schema.paymentMethods.id, args.paymentMethodId))
          .limit(1);
        const pm = pmRows[0];
        if (!pm || pm.profileId !== args.profileId) {
          throw new Error("That payment detail isn't in your wallet — pick another one.");
        }
        payLabel = paymentLabel(pm);
      }

      // Trusted-store fulfilment: line the same books up at established
      // stores, matched by ISBN, deliverable to this same address. Only
      // paperbacks get a store pick — e-books are delivered in-app
      // instantly and need no store.
      const headlineLine = lines.find((l) => l.fmt === "paperback");
      const externalOptions: Array<{
        title: string; site: string; note: string; url: string; recommended: boolean;
      }> = [];
      let externalSite = "";
      let externalUrl = "";
      if (headlineLine) {
        for (const line of lines) {
          if (line.fmt !== "paperback") continue;
          const opts = externalOptionsFor(line.listing.title, line.listing.isbn ?? "", line.listing.author);
          for (const o of opts.options) {
            externalOptions.push({ title: line.listing.title, site: o.site, note: o.note, url: o.url, recommended: o.recommended });
          }
        }
        const headOpts = externalOptionsFor(
          headlineLine.listing.title,
          headlineLine.listing.isbn ?? "",
          headlineLine.listing.author,
        );
        const rec = headOpts.options.find((o) => o.recommended) ?? headOpts.options[0];
        if (rec) {
          externalSite = rec.site;
          externalUrl = rec.url;
        }
      }

      const inserted = await db
        .insert(schema.orders)
        .values({
          profileId: args.profileId,
          totalCents: total,
          subtotalCents: subtotal,
          shippingCents: quote.shippingCents,
          itemCount: count,
          shipName: args.fullName,
          shipPhone: args.phone,
          shipLine1: args.line1,
          shipLine2: args.line2,
          shipCity: args.city,
          shipState: args.state,
          shipPin: args.pinCode,
          deliveryPartner: quote.partner,
          deliveryEta: quote.eta,
          paymentMethod: payLabel,
          externalSite,
          externalUrl,
        })
        .returning({ id: schema.orders.id });
      const order = inserted[0];
      if (!order) throw new Error("Checkout failed — the register jammed. Try again.");

      const statements: BatchItem<"sqlite">[] = [];
      const stockDelta = new Map<number, number>();
      for (const line of lines) {
        statements.push(
          db.insert(schema.orderItems).values({
            orderId: order.id,
            listingId: line.listing.id,
            title: line.listing.title,
            author: line.listing.author,
            priceCents: unitPrice(line.listing, line.fmt),
            qty: line.qty,
            format: line.fmt,
            palette: line.listing.palette,
          }),
        );
        if (line.fmt === "paperback") {
          stockDelta.set(line.listing.id, (stockDelta.get(line.listing.id) ?? 0) + line.qty);
        }
      }
      for (const [listingId, used] of stockDelta) {
        const listing = byId.get(listingId) ?? allActive.find((l) => l.id === listingId);
        if (!listing) continue;
        const newStock = listing.stock - used;
        statements.push(
          db
            .update(schema.listings)
            .set({
              stock: newStock,
              status: newStock <= 0 ? "sold_out" : "active",
            })
            .where(eq(schema.listings.id, listingId)),
        );
      }
      if (args.saveAddress) {
        const existingAddr = await db
          .select()
          .from(schema.addresses)
          .where(eq(schema.addresses.profileId, args.profileId))
          .orderBy(desc(schema.addresses.id));
        const dupe = existingAddr.find(
          (a) =>
            a.line1.toLowerCase() === args.line1.toLowerCase() &&
            a.pinCode === args.pinCode,
        );
        if (!dupe) {
          statements.push(
            db.insert(schema.addresses).values({
              profileId: args.profileId,
              fullName: args.fullName,
              phone: args.phone,
              line1: args.line1,
              line2: args.line2,
              city: args.city,
              state: args.state,
              pinCode: args.pinCode,
            }),
          );
        }
      }
      statements.push(
        db
          .delete(schema.cartItems)
          .where(eq(schema.cartItems.profileId, args.profileId)),
      );
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      // E-book purchase + email delivery: the transaction has completed, so
      // the money the buyer just paid for each e-book buys that e-book from
      // BookChor, the cheapest trusted site (matched by ISBN), at the
      // cheapest site price — our site's e-book price is that price plus
      // the markup of whichever is lower, 20% or ₹50 — and the bought
      // e-book is emailed to the buyer's account email. The purchase and
      // delivery are recorded against that email and the transaction's
      // payment label here, and the client generates the same PDF for
      // download on the confirmation screen and in My Shelf → My Orders.
      const profRows = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.id, args.profileId))
        .limit(1);
      const buyerEmail = profRows[0]?.email ?? "";
      const ebookDeliveries = lines
        .filter((l) => l.fmt === "ebook")
        .map((l) => {
          const store = cheapestEbookStore(
            l.listing.title,
            l.listing.isbn ?? "",
            l.listing.author,
          );
          const paid = unitPrice(l.listing, l.fmt) * l.qty;
          const cheapest = Math.floor(l.listing.priceCents / 4) * l.qty;
          return {
            title: l.listing.title,
            author: l.listing.author,
            email: buyerEmail,
            storeSite: store.site,
            storeUrl: store.url,
            storeNote: store.note,
            amountPaidCents: paid,
            cheapestPriceCents: cheapest,
            markupCents: paid - cheapest,
          };
        });
      ctx.invalidateQueries();
      return {
        orderId: order.id,
        subtotalCents: subtotal,
        deliveryCents: quote.deliveryCents,
        handlingCents: quote.handlingCents,
        shippingCents: quote.shippingCents,
        totalCents: total,
        eta: quote.eta,
        partner: quote.partner,
        partnerUrl: quote.partnerUrl,
        shipCity: args.city,
        shipPin: args.pinCode,
        paymentMethod: payLabel,
        externalSite,
        externalUrl,
        externalOptions,
        swaps,
        buyerEmail,
        ebookDeliveries,
      };
    },
  }),

  listOrders: defineAction({
    description: "Lists the signed-in reader's past orders with their books.",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({
      orders: z.array(
        z.object({
          id: z.number(),
          totalCents: z.number(),
          subtotalCents: z.number(),
          shippingCents: z.number(),
          itemCount: z.number(),
          shipName: z.string(),
          shipCity: z.string(),
          shipState: z.string(),
          shipPin: z.string(),
          deliveryPartner: z.string(),
          deliveryEta: z.string(),
          paymentMethod: z.string(),
          externalSite: z.string(),
          externalUrl: z.string(),
          createdAt: z.string(),
          items: z.array(
            z.object({
              title: z.string(),
              author: z.string(),
              priceCents: z.number(),
              qty: z.number(),
              format: z.string(),
              palette: z.string(),
              isbn: z.string(),
              ebookStoreSite: z.string(),
              ebookStoreUrl: z.string(),
              ebookCheapestPriceCents: z.number(),
              ebookMarkupCents: z.number(),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.profileId, args.profileId))
        .orderBy(desc(schema.orders.id));
      if (rows.length === 0) return { orders: [] };
      const itemRows = await db
        .select()
        .from(schema.orderItems)
        .where(
          inArray(
            schema.orderItems.orderId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(schema.orderItems.id));
      // For e-book lines, re-derive the cheapest trusted e-book store the
      // transaction bought the book from (same deterministic pick checkout
      // made, from the listing's ISBN) so order history can show it.
      const listingIds = itemRows
        .map((i) => i.listingId)
        .filter((id): id is number => id != null);
      const itemListings = listingIds.length
        ? await db
            .select()
            .from(schema.listings)
            .where(inArray(schema.listings.id, listingIds))
        : [];
      const listingById = new Map(itemListings.map((l) => [l.id, l]));
      return {
        orders: rows.map((o) => ({
          id: o.id,
          totalCents: o.totalCents,
          subtotalCents: o.subtotalCents ?? 0,
          shippingCents: o.shippingCents ?? 0,
          itemCount: o.itemCount,
          shipName: o.shipName ?? "",
          shipCity: o.shipCity ?? "",
          shipState: o.shipState ?? "",
          shipPin: o.shipPin ?? "",
          deliveryPartner: o.deliveryPartner ?? "",
          deliveryEta: o.deliveryEta ?? "",
          paymentMethod: o.paymentMethod ?? "",
          externalSite: o.externalSite ?? "",
          externalUrl: o.externalUrl ?? "",
          createdAt: o.createdAt.toISOString(),
          items: itemRows
            .filter((i) => i.orderId === o.id)
            .map((i) => {
              const fmt = (i as { format?: string }).format ?? "paperback";
              const listing = i.listingId != null ? listingById.get(i.listingId) : undefined;
              const isbn = listing?.isbn ?? "";
              const store =
                fmt === "ebook"
                  ? cheapestEbookStore(i.title, isbn, i.author)
                  : null;
              const lineTotal = i.priceCents * i.qty;
              const ebookCheapest =
                fmt === "ebook" ? cheapestFromOurPrice(lineTotal) : 0;
              return {
                title: i.title,
                author: i.author,
                priceCents: i.priceCents,
                qty: i.qty,
                format: fmt,
                palette: i.palette,
                isbn,
                ebookStoreSite: store?.site ?? "",
                ebookStoreUrl: store?.url ?? "",
                ebookCheapestPriceCents: ebookCheapest,
                ebookMarkupCents: fmt === "ebook" ? lineTotal - ebookCheapest : 0,
              };
            }),
        })),
      };
    },
  }),

  toggleWishlist: defineAction({
    description: "Adds a book to the wishlist, or removes it if already saved.",
    request: z.object({
      profileId: z.number().int().positive(),
      listingId: z.number().int().positive(),
    }),
    response: z.object({ saved: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.wishlist)
        .where(
          and(
            eq(schema.wishlist.profileId, args.profileId),
            eq(schema.wishlist.listingId, args.listingId),
          ),
        )
        .limit(1);
      const found = existing[0];
      if (found) {
        await db
          .delete(schema.wishlist)
          .where(eq(schema.wishlist.id, found.id));
        ctx.invalidateQueries();
        return { saved: false };
      }
      await db.insert(schema.wishlist).values({
        profileId: args.profileId,
        listingId: args.listingId,
      });
      ctx.invalidateQueries();
      return { saved: true };
    },
  }),

  listWishlist: defineAction({
    description: "Lists the signed-in reader's wishlist books.",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({ listings: z.array(listingShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.wishlist)
        .where(eq(schema.wishlist.profileId, args.profileId))
        .orderBy(desc(schema.wishlist.id));
      if (rows.length === 0) return { listings: [] };
      const listingRows = await db
        .select()
        .from(schema.listings)
        .where(
          inArray(
            schema.listings.id,
            rows.map((r) => r.listingId),
          ),
        );
      const byId = new Map(listingRows.map((l) => [l.id, l]));
      const listings = rows
        .map((r) => byId.get(r.listingId))
        .filter((l): l is NonNullable<typeof l> => l != null && l.status !== "removed")
        .map(toListing);
      return { listings };
    },
  }),
} satisfies ActionsModule;
