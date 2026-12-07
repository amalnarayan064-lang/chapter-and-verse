// Drizzle schema for the Book Marketplace App.
//
// Tables:
//   profiles   — marketplace accounts created via sign-up (one active profile
//                per device is remembered client-side by id)
//   listings   — books for sale (opening catalog + user-listed books)
//   cart_items — the active profile's book haul
//   orders     — completed checkouts
//   order_items— line items snapshot for each order
//   wishlist   — the active profile's saved-for-later books
//   payment_methods — the active profile's saved payment details, stored
//                masked only (UPI id, or card brand + last 4 digits — never
//                a full card number, expiry, or CVV)

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const profiles = sqliteTable("profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  shopName: text("shop_name").notNull(),
  email: text("email").notNull(),
  favoriteGenre: text("favorite_genre").notNull().default(""),
  bio: text("bio").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const listings = sqliteTable("listings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  author: text("author").notNull(),
  genre: text("genre").notNull(),
  year: integer("year"),
  blurb: text("blurb").notNull().default(""),
  priceCents: integer("price_cents").notNull(),
  originalPriceCents: integer("original_price_cents"),
  condition: text("condition", {
    enum: ["Like New", "Very Good", "Good", "Well-Loved"],
  })
    .notNull()
    .default("Good"),
  conditionNote: text("condition_note").notNull().default(""),
  stock: integer("stock").notNull().default(1),
  sellerName: text("seller_name").notNull(),
  sellerId: integer("seller_id"),
  palette: text("palette").notNull().default("forest"),
  tagline: text("tagline").notNull().default(""),
  isbn: text("isbn").notNull().default(""),
  publisher: text("publisher").notNull().default(""),
  pages: integer("pages"),
  language: text("language").notNull().default("English"),
  rating: real("rating").notNull().default(0),
  ratingsCount: integer("ratings_count").notNull().default(0),
  salesRank: integer("sales_rank").notNull().default(999),
  isTopSeller: integer("is_top_seller").notNull().default(0),
  ebookPriceCents: integer("ebook_price_cents"),
  featuredOrder: integer("featured_order").notNull().default(0),
  status: text("status", { enum: ["active", "sold_out", "removed"] })
    .notNull()
    .default("active"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const cartItems = sqliteTable("cart_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  listingId: integer("listing_id").notNull(),
  format: text("format", { enum: ["paperback", "ebook"] })
    .notNull()
    .default("paperback"),
  qty: integer("qty").notNull().default(1),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  totalCents: integer("total_cents").notNull(),
  subtotalCents: integer("subtotal_cents").notNull().default(0),
  shippingCents: integer("shipping_cents").notNull().default(0),
  itemCount: integer("item_count").notNull(),
  shipName: text("ship_name").notNull().default(""),
  shipPhone: text("ship_phone").notNull().default(""),
  shipLine1: text("ship_line1").notNull().default(""),
  shipLine2: text("ship_line2").notNull().default(""),
  shipCity: text("ship_city").notNull().default(""),
  shipState: text("ship_state").notNull().default(""),
  shipPin: text("ship_pin").notNull().default(""),
  deliveryPartner: text("delivery_partner").notNull().default(""),
  deliveryEta: text("delivery_eta").notNull().default(""),
  paymentMethod: text("payment_method").notNull().default(""),
  externalSite: text("external_site").notNull().default(""),
  externalUrl: text("external_url").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const paymentMethods = sqliteTable("payment_methods", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  // "upi" | "card" — stored masked only: a UPI id, or a card's brand and
  // last four digits. Full card numbers, expiry dates, and CVVs are never
  // collected or stored.
  kind: text("kind", { enum: ["upi", "card"] }).notNull(),
  label: text("label").notNull().default(""),
  upiId: text("upi_id").notNull().default(""),
  cardBrand: text("card_brand").notNull().default(""),
  cardLast4: text("card_last4").notNull().default(""),
  isDefault: integer("is_default").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const addresses = sqliteTable("addresses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull(),
  line1: text("line1").notNull(),
  line2: text("line2").notNull().default(""),
  city: text("city").notNull(),
  state: text("state").notNull(),
  pinCode: text("pin_code").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const appMeta = sqliteTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull(),
  listingId: integer("listing_id"),
  title: text("title").notNull(),
  author: text("author").notNull(),
  priceCents: integer("price_cents").notNull(),
  qty: integer("qty").notNull(),
  format: text("format").notNull().default("paperback"),
  palette: text("palette").notNull().default("forest"),
});

export const wishlist = sqliteTable("wishlist", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  listingId: integer("listing_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
