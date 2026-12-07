// Demo-grade local store for the standalone port.
//
// The original app kept accounts, carts, orders, addresses and saved
// payment details in a server-side SQLite database. This static port has no
// server, so everything lives in the browser's localStorage, keyed below.
// That means data is per-browser, per-device, and is wiped if the browser
// clears site data — it is a demo store, not a real backend. No real money
// moves anywhere in this app.

import type { Book } from "../data/catalog";

export type Format = "paperback" | "ebook";

export type Profile = {
  id: number;
  name: string;
  shopName: string;
  email: string;
  favoriteGenre: string;
  bio: string;
  createdAt: string;
};

export type UserListing = {
  id: string;
  title: string;
  author: string;
  genre: string;
  year: number | null;
  blurb: string;
  priceCents: number;
  originalPriceCents: number | null;
  condition: "Like New" | "Very Good" | "Good" | "Well-Loved";
  conditionNote: string;
  stock: number;
  sellerName: string;
  sellerId: number;
  palette: string;
  tagline: string;
  isbn: string;
  publisher: string;
  pages: number | null;
  language: string;
  rating: number;
  ratingsCount: number;
  salesRank: number;
  isTopSeller: boolean;
  status: "active" | "sold_out" | "removed";
};

export type CartLine = {
  listingId: number | string;
  format: Format;
  qty: number;
};

export type Address = {
  id: number;
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pinCode: string;
};

export type PaymentMethod = {
  id: number;
  // "upi" | "card" — stored masked only: a UPI id, or a card's brand and
  // last four digits. Full card numbers, expiry dates, and CVVs are never
  // collected or stored anywhere in this app.
  kind: "upi" | "card";
  label: string;
  upiId: string;
  cardBrand: string;
  cardLast4: string;
  isDefault: boolean;
};

export type EbookDelivery = {
  title: string;
  author: string;
  storeSite: string;
  storeUrl: string;
  cheapestPriceCents: number;
  amountPaidCents: number;
  markupCents: number;
};

export type OrderItem = {
  listingId: number | string;
  title: string;
  author: string;
  priceCents: number;
  qty: number;
  format: Format;
  palette: string;
  isbn: string;
};

export type Order = {
  id: number;
  profileId: number;
  totalCents: number;
  subtotalCents: number;
  shippingCents: number;
  itemCount: number;
  shipName: string;
  shipPhone: string;
  shipLine1: string;
  shipLine2: string;
  shipCity: string;
  shipState: string;
  shipPin: string;
  deliveryPartner: string;
  deliveryEta: string;
  paymentMethod: string;
  externalSite: string;
  externalUrl: string;
  items: OrderItem[];
  ebookDeliveries: EbookDelivery[];
  createdAt: string;
};

export type StoreData = {
  profiles: Profile[];
  currentProfileId: number | null;
  carts: Record<string, CartLine[]>;
  orders: Order[];
  addresses: Address[];
  paymentMethods: PaymentMethod[];
  wishlist: Array<number | string>;
  userListings: UserListing[];
  stockOverrides: Record<string, number>;
  nextIds: { profile: number; order: number; address: number; payment: number };
};

export const STORE_KEY = "chapter-and-verse-v1";

export function emptyStore(): StoreData {
  return {
    profiles: [],
    currentProfileId: null,
    carts: {},
    orders: [],
    addresses: [],
    paymentMethods: [],
    wishlist: [],
    userListings: [],
    stockOverrides: {},
    nextIds: { profile: 1, order: 1, address: 1, payment: 1 },
  };
}

export function loadStore(): StoreData {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return { ...emptyStore(), ...parsed, nextIds: { ...emptyStore().nextIds, ...(parsed.nextIds ?? {}) } };
  } catch {
    return emptyStore();
  }
}

export function saveStore(data: StoreData): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {
    // Storage full or unavailable — the app keeps working in memory.
  }
}

export function paymentLabel(m: PaymentMethod): string {
  if (m.kind === "upi") return `UPI · ${m.upiId}`;
  return `${m.cardBrand || "Card"} card ···· ${m.cardLast4}`;
}

/** Resolve a listing id to its book data, from the catalogue or a user listing. */
export function resolveListing(
  id: number | string,
  catalog: Book[],
  userListings: UserListing[],
): Book | UserListing | null {
  if (typeof id === "number") return catalog.find((b) => b.id === id) ?? null;
  return userListings.find((l) => l.id === id) ?? null;
}
