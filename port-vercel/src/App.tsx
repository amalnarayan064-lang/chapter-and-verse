import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CATALOG, type Book } from "./data/catalog";
import {
  CHEAPEST_SITE,
  DELIVERY_PARTNER,
  cheapestEbookStore,
  cheapestFromOurPrice,
  coverUrl,
  discountPct,
  ebookExtraCents,
  ebookPriceCents,
  externalOptionsFor,
  fmtCount,
  money,
  shippingQuote,
} from "./lib/pricing";
import { downloadEbookPdf } from "./lib/pdf";
import {
  loadStore,
  paymentLabel,
  resolveListing,
  saveStore,
  type Address,
  type EbookDelivery,
  type Format,
  type Order,
  type PaymentMethod,
  type Profile,
  type StoreData,
  type UserListing,
} from "./lib/store";

const GENRES = [
  "Fiction",
  "Fantasy",
  "Sci-Fi",
  "Mystery & Thriller",
  "Classics",
  "Non-Fiction",
  "Kids",
  "Romance",
  "Horror",
  "History",
  "Games",
];

const CONDITIONS = ["Like New", "Very Good", "Good", "Well-Loved"] as const;

const PALETTES: Record<string, { bg: string; ink: string; band: string; label: string }> = {
  forest: { bg: "#1e4634", ink: "#f5efdd", band: "#e9a13b", label: "Forest" },
  desert: { bg: "#c97b2d", ink: "#fff7e8", band: "#7a3b12", label: "Desert" },
  rose: { bg: "#b04a5a", ink: "#fdf0ec", band: "#f2c14e", label: "Rose" },
  ocean: { bg: "#1f5f7a", ink: "#eaf6fb", band: "#7fd1c0", label: "Ocean" },
  plum: { bg: "#5b3a6e", ink: "#f6eefc", band: "#e9a13b", label: "Plum" },
  midnight: { bg: "#232c4a", ink: "#e8ecfa", band: "#8fa8e8", label: "Midnight" },
  crimson: { bg: "#8c2b2e", ink: "#fdeeee", band: "#e9a13b", label: "Crimson" },
  meadow: { bg: "#5d8a3c", ink: "#f4fae8", band: "#ffd94d", label: "Meadow" },
  sun: { bg: "#e9a13b", ink: "#33230a", band: "#1e4634", label: "Sunbeam" },
};

const PUNS = [
  "Plot twist: the books are affordable.",
  "New books are great. Pre-loved books have character(s).",
  "Warning: buying books and reading books are two separate hobbies.",
  "Shelf-confidence starts here.",
  "Our prices are fiction. Unfortunately for other stores.",
  "Take a look — it's in a book. (This is that book.)",
];

function genreEmoji(g: string): string {
  switch (g) {
    case "Games": return "🎮";
    case "Kids": return "🧸";
    case "Fiction": return "📖";
    case "Fantasy": return "🐉";
    case "Sci-Fi": return "🚀";
    case "Mystery & Thriller": return "🔍";
    case "Non-Fiction": return "🧠";
    case "Classics": return "🏛️";
    case "Romance": return "💘";
    case "Horror": return "👻";
    default: return "🏺";
  }
}

function paletteOf(key: string) {
  return PALETTES[key] ?? PALETTES.forest!;
}

type Listing = Book | UserListing;

function isUserListing(l: Listing): l is UserListing {
  return typeof l.id === "string";
}

function unitPrice(l: Listing, format: Format): number {
  return format === "ebook" ? ebookPriceCents(l.priceCents) : l.priceCents;
}

function stockOf(l: Listing, overrides: Record<string, number>): number {
  const o = overrides[String(l.id)];
  return o != null ? o : l.stock;
}

function BookCover({ listing, topSeller }: { listing: Listing; topSeller?: boolean }) {
  const [imgFailed, setImgFailed] = useState(false);
  const url = coverUrl(listing.isbn);
  const p = paletteOf(listing.palette);
  return (
    <div className="cover" style={{ background: p.bg, color: p.ink }}>
      {topSeller && <span className="top-badge">🏆 Top-Selling</span>}
      {url && !imgFailed ? (
        <img src={url} alt={`Cover of ${listing.title}`} loading="lazy" onError={() => setImgFailed(true)} />
      ) : (
        <div className="fallback">
          {listing.title}
          <div style={{ fontSize: 13, opacity: 0.85, marginTop: 8, fontFamily: "Public Sans, sans-serif" }}>
            by {listing.author}
          </div>
        </div>
      )}
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 6, background: p.band }} />
    </div>
  );
}

function ListingCard({
  listing,
  stock,
  wished,
  onOpen,
  onAdd,
  onToggleWish,
}: {
  listing: Listing;
  stock: number;
  wished: boolean;
  onOpen: () => void;
  onAdd: (format: Format) => void;
  onToggleWish: () => void;
}) {
  const [format, setFormat] = useState<Format>("paperback");
  const price = unitPrice(listing, format);
  const off = format === "paperback" ? discountPct(listing.priceCents, listing.originalPriceCents) : null;
  const out = format === "paperback" && stock <= 0;
  return (
    <article className="card">
      <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }} style={{ cursor: "pointer" }}>
        <BookCover listing={listing} topSeller={listing.isTopSeller} />
      </div>
      <div className="card-body">
        <h3>{listing.title}</h3>
        <p className="author">by {listing.author} · {listing.year ?? "undated"}</p>
        <div className="price-row">
          <span className="price">{money(price)}</span>
          {off != null && (
            <>
              <span className="strike">{money(listing.originalPriceCents!)}</span>
              <span className="off">{off}% off</span>
            </>
          )}
        </div>
        <div className="meta">
          <span>★ {listing.rating.toFixed(1)} ({fmtCount(listing.ratingsCount)})</span>
          <span className="cond">{listing.condition}</span>
          <span>{stock > 0 ? `${stock} in stock` : "Sold out"}</span>
        </div>
        <p className="meta" style={{ margin: 0 }}>
          Sold by {listing.sellerName} · cheapest at {CHEAPEST_SITE} {money(cheapestFromOurPrice(listing.priceCents))}
        </p>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div className="format-toggle" style={{ flex: 1 }}>
            <button type="button" aria-pressed={format === "paperback"} onClick={() => setFormat("paperback")}>Paperback</button>
            <button type="button" aria-pressed={format === "ebook"} onClick={() => setFormat("ebook")}>E-book {money(ebookPriceCents(listing.priceCents))}</button>
          </div>
          <button type="button" className="wish-btn" aria-label={wished ? "Remove from wishlist" : "Save to wishlist"} onClick={onToggleWish}>
            {wished ? "♥" : "♡"}
          </button>
        </div>
        <button type="button" className="add-btn" disabled={out} onClick={() => onAdd(format)}>
          {out ? "Sold out — sorry, bookworm" : `Add ${format === "ebook" ? "E-book" : "Paperback"} — ${money(price)}`}
        </button>
      </div>
    </article>
  );
}

function DetailModal({
  listing,
  stock,
  wished,
  onClose,
  onAdd,
  onToggleWish,
}: {
  listing: Listing;
  stock: number;
  wished: boolean;
  onClose: () => void;
  onAdd: (format: Format) => void;
  onToggleWish: () => void;
}) {
  const [format, setFormat] = useState<Format>("paperback");
  const price = unitPrice(listing, format);
  const cheapest = cheapestFromOurPrice(listing.priceCents);
  const ebookCheapest = Math.floor(listing.priceCents / 4);
  const stores = externalOptionsFor(listing.title, listing.isbn, listing.author);
  const off = discountPct(listing.priceCents, listing.originalPriceCents);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={listing.title} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="close" onClick={onClose} aria-label="Close">✕</button>
        <div className="detail-grid">
          <BookCover listing={listing} topSeller={listing.isTopSeller} />
          <div>
            <h2 className="font-display" style={{ fontSize: 26, margin: "0 0 4px", lineHeight: 1.2 }}>{listing.title}</h2>
            <p style={{ margin: "0 0 8px", color: "var(--dim)" }}>by {listing.author}</p>
            <div className="price-row">
              <span className="price" style={{ fontSize: 22 }}>{money(price)}</span>
              {format === "paperback" && listing.originalPriceCents && (
                <span className="strike">{money(listing.originalPriceCents)}</span>
              )}
              {off != null && format === "paperback" && <span className="off">{off}% off</span>}
            </div>
            <p style={{ margin: "8px 0" }}>{listing.blurb}</p>
            <dl className="facts">
              <dt>Genre</dt><dd>{listing.genre}</dd>
              <dt>Published</dt><dd>{listing.year ?? "—"}</dd>
              <dt>Publisher</dt><dd>{listing.publisher || "—"}</dd>
              <dt>Pages</dt><dd>{listing.pages ?? "—"}</dd>
              <dt>Condition</dt><dd>{listing.condition} — {listing.conditionNote}</dd>
              <dt>Rating</dt><dd>★ {listing.rating.toFixed(1)} ({fmtCount(listing.ratingsCount)} ratings)</dd>
              <dt>Seller</dt><dd>{listing.sellerName}</dd>
              <dt>Stock</dt><dd>{stock > 0 ? `${stock} available` : "Sold out"}</dd>
              {listing.isbn && (<><dt>ISBN-13</dt><dd>{listing.isbn}</dd></>)}
            </dl>
            <div className="format-toggle" style={{ maxWidth: 340 }}>
              <button type="button" aria-pressed={format === "paperback"} onClick={() => setFormat("paperback")}>Paperback — {money(listing.priceCents)}</button>
              <button type="button" aria-pressed={format === "ebook"} onClick={() => setFormat("ebook")}>E-book — {money(ebookPriceCents(listing.priceCents))}</button>
            </div>
            <div className="note-box">
              <p><strong>Our price, explained honestly:</strong> the cheapest trusted site ({CHEAPEST_SITE}) lists this paperback at {money(cheapest)}. Our price adds whichever is lower — 20% or ₹50 — so {money(listing.priceCents - cheapest)} extra.</p>
              <p><strong>E-book:</strong> cheapest site price {money(ebookCheapest)} + {money(ebookExtraCents(listing.priceCents))} = {money(ebookPriceCents(listing.priceCents))}.</p>
              <p>{format === "ebook"
                ? "E-book: after you pay, we take the money from your transaction, buy this e-book from BookChor — the cheapest trusted site — and email the PDF to your account email. Read on any device, never runs out of stock."
                : "Paperback: delivered by Delhivery — the exact shipping charge for your PIN code is calculated and shown at checkout before you pay."}</p>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="button" className="add-btn" style={{ width: "auto", padding: "10px 18px" }} disabled={format === "paperback" && stock <= 0} onClick={() => onAdd(format)}>
                Add {format === "ebook" ? "E-book" : "Paperback"} — {money(price)}
              </button>
              <button type="button" className="ghost-btn" onClick={onToggleWish}>{wished ? "♥ Saved to wishlist" : "♡ Save for later"}</button>
            </div>
            <h3 style={{ marginTop: 20 }}>Also available at trusted stores</h3>
            {stores.options.map((s) => (
              <div className="store-row" key={s.site}>
                <span><strong>{s.site}</strong>{s.recommended && <span className="rec">Most affordable pick</span>}<br /><span style={{ color: "var(--dim)", fontSize: 13 }}>{s.note}</span></span>
                <a href={s.url} target="_blank" rel="noreferrer">Open ↗</a>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ShopView({
  listings,
  overrides,
  wishlist,
  onOpen,
  onAdd,
  onToggleWish,
}: {
  listings: Listing[];
  overrides: Record<string, number>;
  wishlist: Array<number | string>;
  onOpen: (l: Listing) => void;
  onAdd: (l: Listing, format: Format) => void;
  onToggleWish: (l: Listing) => void;
}) {
  const [search, setSearch] = useState("");
  const [genre, setGenre] = useState("All");
  const [under500, setUnder500] = useState(false);
  const [sort, setSort] = useState("featured");
  const [visibleCount, setVisibleCount] = useState(48);
  const pun = useMemo(() => PUNS[Math.floor(Math.random() * PUNS.length)]!, []);

  useEffect(() => { setVisibleCount(48); }, [search, genre, under500, sort]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = listings.filter((l) => {
      if (genre !== "All" && l.genre !== genre) return false;
      if (under500 && l.priceCents >= 50000) return false;
      if (q && !`${l.title} ${l.author} ${l.genre}`.toLowerCase().includes(q)) return false;
      return true;
    });
    switch (sort) {
      case "price-low": return [...list].sort((a, b) => a.priceCents - b.priceCents);
      case "price-high": return [...list].sort((a, b) => b.priceCents - a.priceCents);
      case "rating": return [...list].sort((a, b) => b.rating - a.rating);
      default: return [...list].sort((a, b) => a.salesRank - b.salesRank);
    }
  }, [listings, search, genre, under500, sort]);

  const genresPresent = useMemo(
    () => ["All", ...GENRES.filter((g) => listings.some((l) => l.genre === g))],
    [listings],
  );
  const topSellers = useMemo(() => listings.filter((l) => l.isTopSeller).slice(0, 8), [listings]);
  const browsing = search.trim() !== "" || genre !== "All" || under500;
  const visible = filtered.slice(0, visibleCount);

  return (
    <div>
      <div className="hero">
        <h1 className="font-display">Books with past lives,<br />prices with a future.</h1>
        <p>Chapter &amp; Verse is a playful marketplace for pre-loved and new books — real books, real covers, fair paperback prices in Indian rupees. Buy a book, sell a book, fund your next book.</p>
        <p className="pun">{pun}</p>
      </div>

      <div className="toolbar">
        <label className="search">🔍
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search books by title, author, or genre" aria-label="Search books by title, author, or genre" />
        </label>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort books">
          <option value="featured">Sort: Featured</option>
          <option value="price-low">Price: low to high</option>
          <option value="price-high">Price: high to low</option>
          <option value="rating">Top rated</option>
        </select>
        <label className="check"><input type="checkbox" checked={under500} onChange={(e) => setUnder500(e.target.checked)} /> Under ₹500</label>
      </div>
      <div className="genres">
        {genresPresent.map((g) => (
          <button key={g} type="button" className="chip" aria-pressed={genre === g} onClick={() => setGenre(g)}>
            {g === "All" ? "All genres" : `${genreEmoji(g)} ${g}`}
          </button>
        ))}
      </div>

      {!browsing && (
        <section>
          <h2 className="font-display">🏆 Top-Selling Books</h2>
          <p className="sub">The books other readers keep coming back for. Clearly, they know something.</p>
          <div className="grid tight">
            {topSellers.map((l) => (
              <ListingCard key={String(l.id)} listing={l} stock={stockOf(l, overrides)} wished={wishlist.includes(l.id)} onOpen={() => onOpen(l)} onAdd={(f) => onAdd(l, f)} onToggleWish={() => onToggleWish(l)} />
            ))}
          </div>
        </section>
      )}

      {!browsing && (
        <>
          {["Fiction", "Games", "Kids"].map((g) => {
            const inGenre = listings.filter((l) => l.genre === g).slice(0, 6);
            if (inGenre.length === 0) return null;
            return (
              <section key={g}>
                <h2 className="font-display">{genreEmoji(g)} {g}</h2>
                <p className="sub">{g === "Fiction" ? "Made-up stories, very real feelings." : g === "Games" ? "For players who also read. Rare breed." : "Small readers, big imaginations."}</p>
                <div className="grid tight">
                  {inGenre.map((l) => (
                    <ListingCard key={String(l.id)} listing={l} stock={stockOf(l, overrides)} wished={wishlist.includes(l.id)} onOpen={() => onOpen(l)} onAdd={(f) => onAdd(l, f)} onToggleWish={() => onToggleWish(l)} />
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}

      <section>
        <h2 className="font-display">📚 {browsing ? `Results (${filtered.length})` : "All Books — Fair Paperback Prices"}</h2>
        <p className="sub">{filtered.length} books on the shelf. Every price is the cheapest trusted site's price plus whichever is lower — 20% or ₹50.</p>
        {visible.length === 0 ? (
          <div className="empty">
            <div style={{ fontSize: 40 }}>📭</div>
            <h2 className="font-display">No books match that search</h2>
            <p>Even our librarian is stumped. Try another title, author, or genre.</p>
          </div>
        ) : (
          <>
            <div className="grid">
              {visible.map((l) => (
                <ListingCard key={String(l.id)} listing={l} stock={stockOf(l, overrides)} wished={wishlist.includes(l.id)} onOpen={() => onOpen(l)} onAdd={(f) => onAdd(l, f)} onToggleWish={() => onToggleWish(l)} />
              ))}
            </div>
            {visibleCount < filtered.length && (
              <button type="button" className="ghost-btn show-more" onClick={() => setVisibleCount((c) => c + 48)}>
                Show more books ({filtered.length - visibleCount} left on the shelf)
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function SellView({
  profile,
  onListed,
  onSignUp,
}: {
  profile: Profile | null;
  onListed: (l: UserListing) => void;
  onSignUp: () => void;
}) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [genre, setGenre] = useState("Fiction");
  const [year, setYear] = useState("");
  const [blurb, setBlurb] = useState("");
  const [price, setPrice] = useState("");
  const [condition, setCondition] = useState<(typeof CONDITIONS)[number]>("Good");
  const [conditionNote, setConditionNote] = useState("");
  const [stock, setStock] = useState(1);
  const [palette, setPalette] = useState("forest");
  const [isbn, setIsbn] = useState("");
  const [publisher, setPublisher] = useState("");
  const [pages, setPages] = useState("");
  const [language, setLanguage] = useState("English");
  const [formError, setFormError] = useState<string | null>(null);

  if (!profile) {
    return (
      <div className="empty">
        <div style={{ fontSize: 40 }}>🏪</div>
        <h2 className="font-display">Hold that chapter!</h2>
        <p>Sign up first — then you can list books under your own little shop.</p>
        <button type="button" className="icon-btn accent" onClick={onSignUp}>Sign up to sell</button>
      </div>
    );
  }

  const preview: UserListing = {
    id: "preview", title: title || "Your Book Title", author: author || "You, the author of this listing",
    genre, year: year ? Number(year) : null, blurb, priceCents: Math.round((Number(price) || 0) * 100),
    originalPriceCents: null, condition, conditionNote, stock, sellerName: profile.shopName,
    sellerId: profile.id, palette, tagline: "", isbn, publisher, pages: pages ? Number(pages) : null,
    language, rating: 0, ratingsCount: 0, salesRank: 999, isTopSeller: false, status: "active",
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !author.trim()) return setFormError("A book needs a title and an author. Even the mysterious ones.");
    const rupees = Number(price);
    if (!Number.isFinite(rupees) || rupees < 10 || rupees > 999900) return setFormError("Price should be between ₹10 and ₹9,99,900. Ambitious, but let's stay in this universe.");
    if (year && (Number(year) < 1000 || Number(year) > 2100)) return setFormError("That publication year looks suspicious. Time travel isn't a genre. Yet.");
    if (stock < 1 || stock > 99) return setFormError("Stock should be between 1 and 99 copies.");
    onListed({ ...preview, id: `u-${Date.now()}`, priceCents: Math.round(rupees * 100) });
  }

  return (
    <div>
      <h2 className="font-display" style={{ fontSize: 32, margin: "20px 0 4px" }}>Sell a book, fund your next book</h2>
      <p style={{ color: "var(--dim)", margin: "0 0 20px" }}>List it in a minute. Your shop is <strong>{profile.shopName}</strong> — very fancy, very you.</p>
      <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", gap: 24, alignItems: "start" }}>
        <div>
          <BookCover listing={preview} />
          <p style={{ textAlign: "center", fontSize: 12, color: "var(--dim)" }}>Live cover preview</p>
        </div>
        <form className="form" onSubmit={submit} style={{ maxWidth: "none" }}>
          {formError && <div className="error" role="alert">{formError}</div>}
          <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Dune" required /></label>
          <label>Author<input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="e.g. Frank Herbert" required /></label>
          <div className="form-row">
            <label>Genre
              <select value={genre} onChange={(e) => setGenre(e.target.value)}>
                {GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label>Publication year<input type="number" value={year} onChange={(e) => setYear(e.target.value)} placeholder="1965" /></label>
          </div>
          <label>About this book<textarea value={blurb} onChange={(e) => setBlurb(e.target.value)} placeholder="One honest sentence about why someone should read it." /></label>
          <div className="form-row">
            <label>Your price (₹)<input type="number" min={10} step="1" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="499" required /></label>
            <label>Copies in stock<input type="number" min={1} max={99} value={stock} onChange={(e) => setStock(Number(e.target.value))} /></label>
          </div>
          <div className="form-row">
            <label>Condition
              <select value={condition} onChange={(e) => setCondition(e.target.value as (typeof CONDITIONS)[number])}>
                {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label>Condition note<input value={conditionNote} onChange={(e) => setConditionNote(e.target.value)} placeholder="e.g. Spine un-cracked, smells faintly of rain." /></label>
          </div>
          <div className="form-row">
            <label>ISBN-13 (for the real cover)<input value={isbn} onChange={(e) => setIsbn(e.target.value)} placeholder="9780441172719" /></label>
            <label>Publisher<input value={publisher} onChange={(e) => setPublisher(e.target.value)} placeholder="Ace Books" /></label>
          </div>
          <div className="form-row">
            <label>Pages<input type="number" value={pages} onChange={(e) => setPages(e.target.value)} placeholder="688" /></label>
            <label>Language<input value={language} onChange={(e) => setLanguage(e.target.value)} /></label>
          </div>
          <label>Cover colour
            <select value={palette} onChange={(e) => setPalette(e.target.value)}>
              {Object.entries(PALETTES).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}
            </select>
          </label>
          <button type="submit" className="add-btn" style={{ maxWidth: 320 }}>List my book 📚</button>
        </form>
      </div>
    </div>
  );
}

function AuthPage({
  initialMode,
  profiles,
  onDone,
  onSwitch,
}: {
  initialMode: "signup" | "signin";
  profiles: Profile[];
  onDone: (p: Profile) => void;
  onSwitch: (m: "signup" | "signin") => void;
}) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState("");
  const [shopName, setShopName] = useState("");
  const [email, setEmail] = useState("");
  const [favoriteGenre, setFavoriteGenre] = useState("");
  const [bio, setBio] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!em.includes("@")) return setError("That email looks like it lost its @ somewhere.");
    if (mode === "signup") {
      if (!name.trim() || !shopName.trim()) return setError("We need your name and your shop's name — every great bookshop has both.");
      if (profiles.some((p) => p.email.toLowerCase() === em)) return setError("An account with that email already exists here. Try logging in instead.");
      onDone({ id: 0, name: name.trim(), shopName: shopName.trim(), email: em, favoriteGenre, bio: bio.trim(), createdAt: new Date().toISOString() });
    } else {
      const found = profiles.find((p) => p.email.toLowerCase() === em);
      if (!found) return setError("No account with that email on this browser yet. Sign up — it takes a minute.");
      onDone(found);
    }
  }

  return (
    <div style={{ maxWidth: 560, margin: "24px auto" }}>
      <h2 className="font-display" style={{ fontSize: 32 }}>{mode === "signup" ? "Sign Up — Join Chapter & Verse" : "Log In — Welcome Back"}</h2>
      <p style={{ color: "var(--dim)" }}>{mode === "signup" ? "One account for buying and selling. No password in this demo — your email is your key on this browser." : "Welcome back, bookworm. Your shelf missed you."}</p>
      <form className="form" onSubmit={submit}>
        {error && <div className="error" role="alert">{error}</div>}
        {mode === "signup" && (
          <>
            <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Amal Narayan" /></label>
            <label>Shop name<input value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="The Dusty Shelf" /></label>
          </>
        )}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        {mode === "signup" && (
          <>
            <label>Favorite genre
              <select value={favoriteGenre} onChange={(e) => setFavoriteGenre(e.target.value)}>
                <option value="">No favorite — chaotic reader</option>
                {GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label>A line about you (optional)<textarea value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Reads three books at once. Finishes none. Buys more." /></label>
          </>
        )}
        <button type="submit" className="add-btn" style={{ maxWidth: 320 }}>{mode === "signup" ? "Create my account" : "Log in"}</button>
      </form>
      <p style={{ marginTop: 16 }}>
        {mode === "signup" ? (
          <>Already have an account? <button type="button" className="ghost-btn" onClick={() => { setMode("signin"); onSwitch("signin"); }}>Log in</button></>
        ) : (
          <>New here? <button type="button" className="ghost-btn" onClick={() => { setMode("signup"); onSwitch("signup"); }}>Sign up</button></>
        )}
      </p>
    </div>
  );
}

function PaymentDetails({
  methods,
  onSave,
  onRemove,
  onSetDefault,
}: {
  methods: PaymentMethod[];
  onSave: (m: Omit<PaymentMethod, "id" | "isDefault">) => void;
  onRemove: (id: number) => void;
  onSetDefault: (id: number) => void;
}) {
  const [kind, setKind] = useState<"upi" | "card">("upi");
  const [upiId, setUpiId] = useState("");
  const [cardBrand, setCardBrand] = useState("Visa");
  const [cardLast4, setCardLast4] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  function save(e: FormEvent) {
    e.preventDefault();
    if (kind === "upi") {
      if (!upiId.trim().includes("@")) return setError("A UPI id looks like name@bank — yours seems to be missing its @.");
      onSave({ kind, label: label.trim() || "UPI", upiId: upiId.trim(), cardBrand: "", cardLast4: "" });
    } else {
      if (!/^\d{4}$/.test(cardLast4.trim())) return setError("We only need the last 4 digits of the card — exactly four, nothing more.");
      onSave({ kind, label: label.trim() || `${cardBrand} card`, upiId: "", cardBrand, cardLast4: cardLast4.trim() });
    }
    setError(null); setUpiId(""); setCardLast4(""); setLabel("");
  }

  return (
    <div>
      {methods.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          {methods.map((m) => (
            <div key={m.id} className="store-row">
              <span><strong>{m.label}</strong> · {paymentLabel(m)}{m.isDefault && <span className="rec">Default</span>}</span>
              <span style={{ display: "flex", gap: 8 }}>
                {!m.isDefault && <button type="button" className="ghost-btn" onClick={() => onSetDefault(m.id)}>Make default</button>}
                <button type="button" className="ghost-btn" onClick={() => onRemove(m.id)}>Remove</button>
              </span>
            </div>
          ))}
        </div>
      )}
      <form className="form" onSubmit={save}>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="format-toggle" style={{ maxWidth: 320 }}>
          <button type="button" aria-pressed={kind === "upi"} onClick={() => setKind("upi")}>UPI</button>
          <button type="button" aria-pressed={kind === "card"} onClick={() => setKind("card")}>Card</button>
        </div>
        {kind === "upi" ? (
          <label>UPI id<input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@okhdfcbank" /></label>
        ) : (
          <>
            <label>Card brand
              <select value={cardBrand} onChange={(e) => setCardBrand(e.target.value)}>
                {["Visa", "Mastercard", "RuPay", "American Express"].map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
            <label>Last 4 digits only<input inputMode="numeric" maxLength={4} value={cardLast4} onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, ""))} placeholder="4242" /></label>
          </>
        )}
        <label>Nickname (optional)<input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. My daily UPI" /></label>
        <p className="hint">We store only your UPI id, or your card's brand and last 4 digits. Full card numbers, expiry dates and CVVs are never asked for or stored — not here, not anywhere.</p>
        <button type="submit" className="add-btn" style={{ maxWidth: 320 }}>Save payment detail</button>
      </form>
    </div>
  );
}

type CheckoutResult = { order: Order; ebookDeliveries: EbookDelivery[] };

function CartView({
  profile,
  store,
  setStore,
  onBrowse,
  onGoAccount,
}: {
  profile: Profile;
  store: StoreData;
  setStore: (fn: (s: StoreData) => StoreData) => void;
  onBrowse: () => void;
  onGoAccount: () => void;
}) {
  const cart = store.carts[String(profile.id)] ?? [];
  const [step, setStep] = useState<"cart" | "address" | "payment" | "review">("cart");
  const [done, setDone] = useState<CheckoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payChoice, setPayChoice] = useState<number | "cod" | undefined>(undefined);
  const [fullName, setFullName] = useState(profile.name);
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [saveAddress, setSaveAddress] = useState(true);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);

  const lines = useMemo(() => cart.map((c) => {
    const listing = resolveListing(c.listingId, CATALOG, store.userListings);
    return { ...c, listing };
  }).filter((l) => l.listing != null), [cart, store.userListings]);

  const subtotal = lines.reduce((s, l) => s + unitPrice(l.listing!, l.format) * l.qty, 0);
  const paperbackQty = lines.filter((l) => l.format === "paperback").reduce((s, l) => s + l.qty, 0);
  const quote = pinCode.trim().length === 6 ? shippingQuote(pinCode.trim(), paperbackQty) : null;
  const shipping = quote ? quote.shippingCents : 0;
  const total = subtotal + shipping;

  function updateQty(listingId: number | string, format: Format, qty: number) {
    setStore((s) => {
      const key = String(profile.id);
      const c = [...(s.carts[key] ?? [])];
      const i = c.findIndex((x) => String(x.listingId) === String(listingId) && x.format === format);
      if (i < 0) return s;
      if (qty <= 0) c.splice(i, 1);
      else c[i] = { ...c[i]!, qty: Math.min(qty, 99) };
      return { ...s, carts: { ...s.carts, [key]: c } };
    });
  }

  function pickAddress(a: Address) {
    setSelectedAddressId(a.id);
    setFullName(a.fullName); setPhone(a.phone); setLine1(a.line1); setLine2(a.line2);
    setCity(a.city); setState(a.state); setPinCode(a.pinCode);
  }

  function placeOrder() {
    if (lines.length === 0) return setError("Your haul is empty — no books, no order, no glory.");
    if (fullName.trim().length < 2) return setError("We need the name for the delivery label.");
    if (phone.replace(/\D/g, "").length < 10) return setError("That phone number looks too short — we need at least 10 digits.");
    if (line1.trim().length < 4 || city.trim().length < 2 || state.trim().length < 2) return setError("The delivery address looks incomplete — street, city and state, please.");
    if (!/^\d{6}$/.test(pinCode.trim())) return setError("PIN code should be exactly 6 digits.");
    if (payChoice === undefined) return setError("Pick how you'd like to pay — a saved detail, or cash on delivery.");
    const q = shippingQuote(pinCode.trim(), paperbackQty);
    const paymentMethod = payChoice === "cod" ? "Cash on delivery" : paymentLabel(store.paymentMethods.find((m) => m.id === payChoice)!);
    const items = lines.map((l) => ({
      listingId: l.listingId, title: l.listing!.title, author: l.listing!.author,
      priceCents: unitPrice(l.listing!, l.format), qty: l.qty, format: l.format,
      palette: l.listing!.palette, isbn: l.listing!.isbn,
    }));
    const ebookDeliveries: EbookDelivery[] = lines.filter((l) => l.format === "ebook").map((l) => {
      const st = cheapestEbookStore(l.listing!.title, l.listing!.isbn, l.listing!.author);
      const cheapest = Math.floor(l.listing!.priceCents / 4) * l.qty;
      const paid = unitPrice(l.listing!, "ebook") * l.qty;
      return { title: l.listing!.title, author: l.listing!.author, storeSite: st.site, storeUrl: st.url, cheapestPriceCents: cheapest, amountPaidCents: paid, markupCents: paid - cheapest };
    });
    const firstPaper = lines.find((l) => l.format === "paperback") ?? lines[0]!;
    const ext = externalOptionsFor(firstPaper.listing!.title, firstPaper.listing!.isbn, firstPaper.listing!.author);
    const rec = ext.options.find((o) => o.recommended) ?? ext.options[0]!;

    let nextOrderId = store.nextIds.order;
    const orderId = nextOrderId;
    setStore((s) => {
      const order: Order = {
        id: orderId, profileId: profile.id, totalCents: subtotal + q.shippingCents,
        subtotalCents: subtotal, shippingCents: q.shippingCents, itemCount: lines.reduce((n, l) => n + l.qty, 0),
        shipName: fullName.trim(), shipPhone: phone.trim(), shipLine1: line1.trim(), shipLine2: line2.trim(),
        shipCity: city.trim(), shipState: state.trim(), shipPin: pinCode.trim(),
        deliveryPartner: q.partner, deliveryEta: q.eta, paymentMethod,
        externalSite: rec.site, externalUrl: rec.url, items, ebookDeliveries,
        createdAt: new Date().toISOString(),
      };
      const overrides = { ...s.stockOverrides };
      const userListings = s.userListings.map((u) => ({ ...u }));
      for (const l of lines) {
        if (l.format !== "paperback") continue;
        if (typeof l.listingId === "string") {
          const u = userListings.find((x) => x.id === l.listingId);
          if (u) u.stock = Math.max(0, u.stock - l.qty);
        } else {
          const cur = overrides[String(l.listingId)] ?? l.listing!.stock;
          overrides[String(l.listingId)] = Math.max(0, cur - l.qty);
        }
      }
      const addresses = saveAddress && selectedAddressId == null
        ? [...s.addresses, { id: s.nextIds.address, fullName: fullName.trim(), phone: phone.trim(), line1: line1.trim(), line2: line2.trim(), city: city.trim(), state: state.trim(), pinCode: pinCode.trim() }]
        : s.addresses;
      return {
        ...s,
        orders: [order, ...s.orders],
        carts: { ...s.carts, [String(profile.id)]: [] },
        stockOverrides: overrides,
        userListings,
        addresses,
        nextIds: { ...s.nextIds, order: orderId + 1, address: saveAddress && selectedAddressId == null ? s.nextIds.address + 1 : s.nextIds.address },
      };
    });
    // The setStore above ran synchronously on our updater; rebuild the
    // confirmation from the same computed values.
    setDone({
      order: {
        id: nextOrderId, profileId: profile.id, totalCents: subtotal + q.shippingCents,
        subtotalCents: subtotal, shippingCents: q.shippingCents, itemCount: lines.reduce((n, l) => n + l.qty, 0),
        shipName: fullName.trim(), shipPhone: phone.trim(), shipLine1: line1.trim(), shipLine2: line2.trim(),
        shipCity: city.trim(), shipState: state.trim(), shipPin: pinCode.trim(),
        deliveryPartner: q.partner, deliveryEta: q.eta, paymentMethod,
        externalSite: rec.site, externalUrl: rec.url, items, ebookDeliveries,
        createdAt: new Date().toISOString(),
      },
      ebookDeliveries,
    });
  }

  if (done) {
    const o = done.order;
    return (
      <div style={{ maxWidth: 640, margin: "24px auto", textAlign: "center" }}>
        <div style={{ fontSize: 48 }}>🎉</div>
        <h2 className="font-display" style={{ fontSize: 32, margin: "8px 0" }}>Order #{o.id} placed!</h2>
        <p>Paid {money(o.totalCents)} via {o.paymentMethod}. Your books are on their way to {o.shipName}, {o.shipCity} — {o.deliveryPartner}, {o.deliveryEta}.</p>
        <div className="totals" style={{ margin: "16px auto", textAlign: "left" }}>
          <div className="row"><span>Books</span><span>{money(o.subtotalCents)}</span></div>
          <div className="row"><span>Shipping ({o.deliveryPartner})</span><span>{o.shippingCents === 0 ? "Free — instant e-books" : money(o.shippingCents)}</span></div>
          <div className="row grand"><span>Total paid</span><span>{money(o.totalCents)}</span></div>
        </div>
        {o.items.some((i) => i.format === "paperback") && (
          <p style={{ fontSize: 14, color: "var(--dim)" }}>The same paperbacks are also lined up at {o.externalSite} (matched by ISBN, deliverable to this same address) — <a href={o.externalUrl} target="_blank" rel="noreferrer">open {o.externalSite} ↗</a>.</p>
        )}
        {done.ebookDeliveries.length > 0 && (
          <div style={{ textAlign: "left", marginTop: 20 }}>
            <h3>📧 Your e-books are on their way to {profile.email}</h3>
            {done.ebookDeliveries.map((d) => (
              <div key={d.title} className="store-row">
                <span><strong>{d.title}</strong><br /><span style={{ fontSize: 13, color: "var(--dim)" }}>Bought from {d.storeSite} at {money(d.cheapestPriceCents)} — you paid {money(d.amountPaidCents)} on our site.</span></span>
                <span style={{ display: "flex", gap: 8 }}>
                  <a href={d.storeUrl} target="_blank" rel="noreferrer">Store ↗</a>
                  <button type="button" className="ghost-btn" onClick={() => downloadEbookPdf(d, o.id, profile.email, { storeSite: d.storeSite, cheapestPriceCents: d.cheapestPriceCents, amountPaidCents: d.amountPaidCents, paymentMethod: o.paymentMethod })}>Download PDF</button>
                </span>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 24, flexWrap: "wrap" }}>
          <button type="button" className="icon-btn accent" onClick={onBrowse}>Keep browsing</button>
          <button type="button" className="icon-btn" onClick={onGoAccount}>See my orders</button>
        </div>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="empty">
        <div style={{ fontSize: 40 }}>🧺</div>
        <h2 className="font-display">Your haul is tragically empty</h2>
        <p>No books, no shipping quote, no glory. The shelf is right over there.</p>
        <button type="button" className="icon-btn accent" onClick={onBrowse}>Browse the shelf</button>
      </div>
    );
  }

  return (
    <div>
      <h2 className="font-display" style={{ fontSize: 32, margin: "20px 0 4px" }}>Your Book Haul — Cart</h2>
      <ol className="steps" aria-label="Checkout steps">
        {(["cart", "address", "payment", "review"] as const).map((k, i) => (
          <li key={k} aria-current={step === k ? "step" : undefined}>{i + 1} · {k === "cart" ? "Haul" : k === "address" ? "Address" : k === "payment" ? "Payment" : "Review & order"}</li>
        ))}
      </ol>
      {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}

      {step === "cart" && (
        <>
          {lines.map((l) => (
            <div key={`${String(l.listingId)}-${l.format}`} className="cart-line">
              <div className="thumb" style={{ background: paletteOf(l.listing!.palette).bg, color: paletteOf(l.listing!.palette).ink }}>
                {coverUrl(l.listing!.isbn) ? <img src={coverUrl(l.listing!.isbn)!} alt="" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} /> : l.listing!.title}
              </div>
              <div className="info">
                <h4>{l.listing!.title}</h4>
                <p style={{ margin: 0, fontSize: 13, color: "var(--dim)" }}>{l.listing!.author} · {l.format === "ebook" ? "E-book" : "Paperback"} · {l.listing!.condition}</p>
                <p style={{ margin: "4px 0 0", fontWeight: 700 }}>{money(unitPrice(l.listing!, l.format))} each</p>
              </div>
              <div className="qty">
                <button type="button" aria-label="Decrease quantity" onClick={() => updateQty(l.listingId, l.format, l.qty - 1)}>−</button>
                <span style={{ minWidth: 28, textAlign: "center" }}>{l.qty}</span>
                <button type="button" aria-label="Increase quantity" disabled={l.format === "ebook" || l.qty >= stockOf(l.listing!, store.stockOverrides)} onClick={() => updateQty(l.listingId, l.format, l.qty + 1)}>+</button>
              </div>
              <strong>{money(unitPrice(l.listing!, l.format) * l.qty)}</strong>
              <button type="button" className="ghost-btn" onClick={() => updateQty(l.listingId, l.format, 0)}>Remove</button>
            </div>
          ))}
          <div className="totals">
            <div className="row"><span>Books subtotal</span><span>{money(subtotal)}</span></div>
            <div className="row"><span>Shipping</span><span>Calculated at the address step</span></div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
            <button type="button" className="icon-btn accent" onClick={() => { setError(null); setStep("address"); }}>Continue to address →</button>
          </div>
        </>
      )}

      {step === "address" && (
        <div>
          {store.addresses.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <h3>Saved addresses</h3>
              {store.addresses.map((a) => (
                <label key={a.id} className={`radio-card ${selectedAddressId === a.id ? "sel" : ""}`}>
                  <input type="radio" name="addr" checked={selectedAddressId === a.id} onChange={() => pickAddress(a)} />
                  {a.fullName} — {a.line1}, {a.city}, {a.state} {a.pinCode}
                </label>
              ))}
            </div>
          )}
          <div className="form">
            <div className="form-row">
              <label>Full name<input value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
              <label>Phone<input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" /></label>
            </div>
            <label>Street address<input value={line1} onChange={(e) => setLine1(e.target.value)} placeholder="House no, street, area" /></label>
            <label>Landmark / flat (optional)<input value={line2} onChange={(e) => setLine2(e.target.value)} /></label>
            <div className="form-row">
              <label>City<input value={city} onChange={(e) => setCity(e.target.value)} /></label>
              <label>State<input value={state} onChange={(e) => setState(e.target.value)} /></label>
            </div>
            <label>PIN code<input inputMode="numeric" maxLength={6} value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))} placeholder="683541" /></label>
            <label className="check"><input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} /> Save this address for next time</label>
          </div>
          {quote && (
            <div className="note-box" style={{ marginTop: 16 }}>
              <p><strong>Shipping to {quote.zone}:</strong> {money(quote.shippingCents)} · {DELIVERY_PARTNER}, {quote.eta}. This is the final shipping total — shown before you pay, exactly as it will be charged.</p>
              {paperbackQty === 0 && <p>E-book only — no shipping, delivered instantly to {profile.email}.</p>}
            </div>
          )}
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button type="button" className="ghost-btn" onClick={() => setStep("cart")}>← Back to haul</button>
            <button type="button" className="icon-btn accent" onClick={() => { setError(null); setStep("payment"); }}>Continue to payment →</button>
          </div>
        </div>
      )}

      {step === "payment" && (
        <div>
          <h3>How would you like to pay?</h3>
          <p className="hint">No real money moves in this demo — pick a saved detail or cash on delivery.</p>
          {store.paymentMethods.map((m) => (
            <label key={m.id} className={`radio-card ${payChoice === m.id ? "sel" : ""}`}>
              <input type="radio" name="pay" checked={payChoice === m.id} onChange={() => setPayChoice(m.id)} />
              {paymentLabel(m)} — {m.label}{m.isDefault ? " (default)" : ""}
            </label>
          ))}
          <label className={`radio-card ${payChoice === "cod" ? "sel" : ""}`}>
            <input type="radio" name="pay" checked={payChoice === "cod"} onChange={() => setPayChoice("cod")} />
            Cash on delivery — pay the courier, keep the book
          </label>
          <h3 style={{ marginTop: 24 }}>Save a payment detail</h3>
          <PaymentDetails
            methods={[]}
            onSave={(m) => setStore((s) => ({ ...s, paymentMethods: [...s.paymentMethods, { ...m, id: s.nextIds.payment, isDefault: s.paymentMethods.length === 0 }], nextIds: { ...s.nextIds, payment: s.nextIds.payment + 1 } }))}
            onRemove={() => undefined}
            onSetDefault={() => undefined}
          />
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button type="button" className="ghost-btn" onClick={() => setStep("address")}>← Back to address</button>
            <button type="button" className="icon-btn accent" onClick={() => { setError(null); setStep("review"); }}>Review order — see the full total</button>
          </div>
        </div>
      )}

      {step === "review" && (
        <div>
          <h3>Review your order</h3>
          <div className="plain-card">
            <p><strong>Deliver to:</strong> {fullName}, {line1}{line2 ? `, ${line2}` : ""}, {city}, {state} {pinCode} · {phone}</p>
            <p><strong>Paying with:</strong> {payChoice === "cod" ? "Cash on delivery" : payChoice != null ? paymentLabel(store.paymentMethods.find((m) => m.id === payChoice)!) : "—"}</p>
            {quote && <p><strong>Delivery:</strong> {quote.partner}, {quote.zone}, {quote.eta}</p>}
          </div>
          {lines.map((l) => (
            <div key={`${String(l.listingId)}-${l.format}`} className="cart-line">
              <div className="info"><h4>{l.listing!.title} × {l.qty}</h4><p style={{ margin: 0, fontSize: 13, color: "var(--dim)" }}>{l.format === "ebook" ? "E-book" : "Paperback"}</p></div>
              <strong>{money(unitPrice(l.listing!, l.format) * l.qty)}</strong>
            </div>
          ))}
          <div className="totals">
            <div className="row"><span>Books</span><span>{money(subtotal)}</span></div>
            <div className="row"><span>Shipping</span><span>{quote ? money(quote.shippingCents) : "—"}</span></div>
            <div className="row grand"><span>Total</span><span>{money(total)}</span></div>
          </div>
          <div className="note-box" style={{ marginTop: 16 }}>
            <p>We'll also line the same paperbacks up at trusted stores (BookChor, Amazon India, Flipkart), matched by ISBN and deliverable to this same address, with the most affordable trusted pick flagged on the next screen.</p>
            {lines.some((l) => l.format === "ebook") && (
              <p>For your e-book{lines.filter((l) => l.format === "ebook").length === 1 ? "" : "s"}: the moment this transaction completes, we take the money you paid, buy each e-book from BookChor — the cheapest trusted site — at its cheapest site price, and email it to your account email. You'll see the BookChor price, our markup (the lower of 20% or ₹50), and the store link on the next screen.</p>
            )}
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button type="button" className="ghost-btn" onClick={() => setStep("payment")}>← Back to payment</button>
            <button type="button" className="icon-btn accent" onClick={placeOrder}>Place order — {money(total)}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function AccountView({
  profile,
  store,
  setStore,
  onOpenListing,
  onBrowse,
  onSignOut,
}: {
  profile: Profile;
  store: StoreData;
  setStore: (fn: (s: StoreData) => StoreData) => void;
  onOpenListing: (l: Listing) => void;
  onBrowse: () => void;
  onSignOut: () => void;
}) {
  const [tab, setTab] = useState<"orders" | "listings" | "wishlist" | "payment" | "ebooks">("orders");
  const myOrders = store.orders.filter((o) => o.profileId === profile.id);
  const myListings = store.userListings.filter((l) => l.sellerId === profile.id && l.status !== "removed");
  const myEbooks = myOrders.flatMap((o) => o.ebookDeliveries.map((d) => ({ ...d, orderId: o.id })));
  const [editPrice, setEditPrice] = useState<Record<string, string>>({});
  const [editStock, setEditStock] = useState<Record<string, number>>({});

  return (
    <div>
      <div className="account-head">
        <div className="avatar">{profile.name.charAt(0).toUpperCase()}</div>
        <div>
          <h2 className="font-display" style={{ fontSize: 32, margin: 0 }}>{profile.name}</h2>
          <p style={{ margin: "4px 0", color: "var(--dim)" }}>{profile.shopName} · {profile.email}{profile.favoriteGenre ? ` · Loves ${profile.favoriteGenre}` : ""}</p>
          {profile.bio && <p style={{ margin: 0 }}>{profile.bio}</p>}
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" className="ghost-btn" onClick={onSignOut}>Log out</button>
      </div>
      <p className="pun">Welcome to My Shelf — your orders, your listings, your e-books, all in one slightly smug pile.</p>

      <div className="tabs">
        {(["orders", "listings", "wishlist", "payment", "ebooks"] as const).map((t) => (
          <button key={t} type="button" className="tab" aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>
            {t === "orders" ? "📦 My Orders" : t === "listings" ? "🏪 My Listings" : t === "wishlist" ? "♥ Wishlist" : t === "payment" ? "💳 Payment Details" : "📧 My E-book Library"}
          </button>
        ))}
      </div>

      {tab === "orders" && (
        <div>
          {myOrders.length === 0 ? (
            <div className="empty"><div style={{ fontSize: 40 }}>📦</div><h2 className="font-display">No orders yet</h2><p>Your future favourite books are still on the shelf, judging you gently.</p><button type="button" className="icon-btn accent" onClick={onBrowse}>Browse books</button></div>
          ) : myOrders.map((o) => (
            <div key={o.id} className="order-card">
              <h3>Order #{o.id} — {money(o.totalCents)} · {new Date(o.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</h3>
              <p>{o.itemCount} item{o.itemCount === 1 ? "" : "s"} · {o.paymentMethod} · Delivered by {o.deliveryPartner} ({o.deliveryEta}) to {o.shipCity}, {o.shipState} {o.shipPin}</p>
              {o.items.map((i, idx) => (
                <p key={idx}>• {i.title} × {i.qty} ({i.format}) — {money(i.priceCents * i.qty)}
                  {i.format === "ebook" && (
                    <button type="button" className="ghost-btn" style={{ marginLeft: 8, padding: "4px 10px" }} onClick={() => {
                      const d = o.ebookDeliveries.find((x) => x.title === i.title);
                      downloadEbookPdf(i, o.id, profile.email, d ? { storeSite: d.storeSite, cheapestPriceCents: d.cheapestPriceCents, amountPaidCents: d.amountPaidCents, paymentMethod: o.paymentMethod } : undefined);
                    }}>Download PDF</button>
                  )}
                </p>
              ))}
              {o.items.some((i) => i.format === "paperback") && <p>Also lined up at {o.externalSite}: <a href={o.externalUrl} target="_blank" rel="noreferrer">open {o.externalSite} ↗</a></p>}
            </div>
          ))}
        </div>
      )}

      {tab === "listings" && (
        <div>
          {myListings.length === 0 ? (
            <div className="empty"><div style={{ fontSize: 40 }}>🏪</div><h2 className="font-display">Nothing on your shelf yet</h2><p>List a book and it will show up here, ready for its next reader.</p></div>
          ) : myListings.map((l) => (
            <div key={l.id} className="plain-card">
              <h3>{l.title} — {l.author}</h3>
              <p>{l.genre} · {l.condition} · {l.stock} in stock · {money(l.priceCents)}</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <label style={{ fontSize: 13 }}>Price ₹<input type="number" min={10} style={{ width: 90, border: "1px solid var(--border)", borderRadius: 8, padding: "6px 8px", background: "var(--surface)" }} value={editPrice[l.id] ?? (l.priceCents / 100).toFixed(0)} onChange={(e) => setEditPrice({ ...editPrice, [l.id]: e.target.value })} /></label>
                <label style={{ fontSize: 13 }}>Stock<input type="number" min={0} max={99} style={{ width: 70, border: "1px solid var(--border)", borderRadius: 8, padding: "6px 8px", background: "var(--surface)" }} value={editStock[l.id] ?? l.stock} onChange={(e) => setEditStock({ ...editStock, [l.id]: Number(e.target.value) })} /></label>
                <button type="button" className="ghost-btn" onClick={() => setStore((s) => ({ ...s, userListings: s.userListings.map((x) => x.id === l.id ? { ...x, priceCents: Math.round((Number(editPrice[l.id]) || l.priceCents / 100) * 100), stock: editStock[l.id] ?? l.stock } : x) }))}>Save changes</button>
                <button type="button" className="ghost-btn" onClick={() => onOpenListing(l)}>View listing</button>
                <button type="button" className="ghost-btn" onClick={() => setStore((s) => ({ ...s, userListings: s.userListings.map((x) => x.id === l.id ? { ...x, status: "removed" } : x) }))}>Remove listing</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "wishlist" && (
        <div>
          {store.wishlist.length === 0 ? (
            <div className="empty"><div style={{ fontSize: 40 }}>♥</div><h2 className="font-display">Wishlist's empty</h2><p>Tap the little heart on any book and it will wait here patiently for you.</p><button type="button" className="icon-btn accent" onClick={onBrowse}>Find books to love</button></div>
          ) : (
            <div className="grid">
              {store.wishlist.map((id) => {
                const l = resolveListing(id, CATALOG, store.userListings);
                if (!l || (isUserListing(l) && l.status === "removed")) return null;
                return (
                  <ListingCard key={String(id)} listing={l} stock={stockOf(l, store.stockOverrides)} wished={true}
                    onOpen={() => onOpenListing(l)}
                    onAdd={() => undefined}
                    onToggleWish={() => setStore((s) => ({ ...s, wishlist: s.wishlist.filter((w) => String(w) !== String(id)) }))} />
                );
              })}
            </div>
          )}
          <p className="hint">Tip: wishlist hearts add books here; adding to cart from a wishlist card is done from the book's detail view.</p>
        </div>
      )}

      {tab === "payment" && (
        <div>
          <h3>Your saved payment details</h3>
          <PaymentDetails
            methods={store.paymentMethods}
            onSave={(m) => setStore((s) => ({ ...s, paymentMethods: [...s.paymentMethods, { ...m, id: s.nextIds.payment, isDefault: s.paymentMethods.length === 0 }], nextIds: { ...s.nextIds, payment: s.nextIds.payment + 1 } }))}
            onRemove={(id) => setStore((s) => ({ ...s, paymentMethods: s.paymentMethods.filter((m) => m.id !== id) }))}
            onSetDefault={(id) => setStore((s) => ({ ...s, paymentMethods: s.paymentMethods.map((m) => ({ ...m, isDefault: m.id === id })) }))}
          />
        </div>
      )}

      {tab === "ebooks" && (
        <div>
          {myEbooks.length === 0 ? (
            <div className="empty"><div style={{ fontSize: 40 }}>📧</div><h2 className="font-display">No e-books yet</h2><p>Buy an e-book and its PDF delivery lands here — and in your email — ready to read anywhere.</p><button type="button" className="icon-btn accent" onClick={onBrowse}>Browse e-books</button></div>
          ) : myEbooks.map((d, i) => (
            <div key={`${d.orderId}-${i}`} className="store-row">
              <span><strong>{d.title}</strong> by {d.author}<br /><span style={{ fontSize: 13, color: "var(--dim)" }}>Order #{d.orderId} · bought from {d.storeSite} at {money(d.cheapestPriceCents)} · delivered to {profile.email}</span></span>
              <span style={{ display: "flex", gap: 8 }}>
                <a href={d.storeUrl} target="_blank" rel="noreferrer">Store ↗</a>
                <button type="button" className="ghost-btn" onClick={() => downloadEbookPdf(d, d.orderId, profile.email, { storeSite: d.storeSite, cheapestPriceCents: d.cheapestPriceCents, amountPaidCents: d.amountPaidCents })}>Download PDF</button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyNote({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <div style={{ fontSize: 40 }}>📖</div>
      <h2 className="font-display">{title}</h2>
      <p>{body}</p>
    </div>
  );
}

type View = "shop" | "cart" | "sell" | "account" | "login" | "signup";

export function App() {
  const [store, setStoreState] = useState<StoreData>(() => loadStore());
  const [view, setView] = useState<View>("shop");
  const [detail, setDetail] = useState<Listing | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => { saveStore(store); }, [store]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const setStore = (fn: (s: StoreData) => StoreData) => setStoreState((s) => fn(s));
  const profile = store.profiles.find((p) => p.id === store.currentProfileId) ?? null;
  const cartCount = profile ? (store.carts[String(profile.id)] ?? []).reduce((n, c) => n + c.qty, 0) : 0;

  const listings: Listing[] = useMemo(() => {
    const mine = store.userListings.filter((l) => l.status === "active");
    return [...CATALOG, ...mine];
  }, [store.userListings]);

  function showToast(msg: string) {
    setToast(msg);
  }

  function addToCart(l: Listing, format: Format) {
    if (!profile) {
      setView("login");
      showToast("Sign up or log in first — your haul needs a home.");
      return;
    }
    if (format === "paperback" && stockOf(l, store.stockOverrides) <= 0) {
      showToast("That one's sold out — sorry, bookworm.");
      return;
    }
    setStore((s) => {
      const key = String(profile.id);
      const c = [...(s.carts[key] ?? [])];
      const i = c.findIndex((x) => String(x.listingId) === String(l.id) && x.format === format);
      if (i >= 0) {
        if (format === "ebook") { showToast("One e-book copy is all you need — it's yours forever, everywhere."); return s; }
        c[i] = { ...c[i]!, qty: Math.min(c[i]!.qty + 1, stockOf(l, s.stockOverrides)) };
      } else {
        c.push({ listingId: l.id, format, qty: 1 });
      }
      return { ...s, carts: { ...s.carts, [key]: c } };
    });
    showToast(`Added ${format === "ebook" ? "e-book" : "paperback"} of “${l.title}” to your haul.`);
  }

  function toggleWish(l: Listing) {
    if (!profile) { setView("login"); showToast("Log in to keep a wishlist."); return; }
    setStore((s) => ({
      ...s,
      wishlist: s.wishlist.some((w) => String(w) === String(l.id))
        ? s.wishlist.filter((w) => String(w) !== String(l.id))
        : [...s.wishlist, l.id],
    }));
  }

  function handleAuth(p: Profile) {
    setStore((s) => {
      const existing = s.profiles.find((x) => x.email.toLowerCase() === p.email.toLowerCase());
      if (existing) return { ...s, currentProfileId: existing.id };
      const created: Profile = { ...p, id: s.nextIds.profile };
      return {
        ...s,
        profiles: [...s.profiles, created],
        currentProfileId: created.id,
        nextIds: { ...s.nextIds, profile: s.nextIds.profile + 1 },
      };
    });
    setView("account");
    showToast(p.id === 0 ? `Welcome to Chapter & Verse, ${p.name}! Your shelf is ready.` : `Welcome back, ${p.name}!`);
  }

  const nav: Array<{ key: View; label: string }> = [
    { key: "shop", label: "📚 Shop" },
    { key: "sell", label: "🏪 Sell a Book" },
    { key: "account", label: "👤 My Shelf" },
  ];

  return (
    <div>
      <header className="top">
        <div className="top-inner">
          <button type="button" className="logo" onClick={() => setView("shop")}>
            <span className="name">Chapter &amp; Verse</span>
            <br />
            <span className="tag">a playful book marketplace · prices in ₹</span>
          </button>
          <span className="top-spacer" />
          <button type="button" className="icon-btn" onClick={() => (profile ? setView("cart") : setView("login"))} aria-label="View cart">
            🧺 Cart{cartCount > 0 && <span className="badge-count">{cartCount}</span>}
          </button>
          {profile ? (
            <button type="button" className="icon-btn" onClick={() => setView("account")}>👤 {profile.name.split(" ")[0]}</button>
          ) : (
            <>
              <button type="button" className="icon-btn" onClick={() => setView("login")}>Log in</button>
              <button type="button" className="icon-btn primary" onClick={() => setView("signup")}>Sign up</button>
            </>
          )}
        </div>
      </header>

      <div className="wrap">
        <nav className="tabs" aria-label="Main">
          {nav.map((t) => (
            <button key={t.key} type="button" className="tab" aria-current={view === t.key ? "page" : undefined} onClick={() => setView(t.key)}>{t.label}</button>
          ))}
        </nav>

        {view === "shop" && (
          <ShopView listings={listings} overrides={store.stockOverrides} wishlist={store.wishlist}
            onOpen={(l) => setDetail(l)} onAdd={addToCart} onToggleWish={toggleWish} />
        )}
        {view === "cart" && profile && (
          <CartView profile={profile} store={store} setStore={setStore} onBrowse={() => setView("shop")} onGoAccount={() => setView("account")} />
        )}
        {view === "cart" && !profile && (
          <EmptyNote title="Hold that chapter!" body="Log in or sign up to see your haul." />
        )}
        {view === "sell" && (
          <SellView profile={profile} onSignUp={() => setView("signup")} onListed={(l) => {
            setStore((s) => ({ ...s, userListings: [l, ...s.userListings] }));
            setView("account");
            showToast(`“${l.title}” is on the shelf! Somebody's next favourite book.`);
          }} />
        )}
        {(view === "login" || view === "signup") && (
          <AuthPage initialMode={view === "signup" ? "signup" : "signin"} profiles={store.profiles} onDone={handleAuth} onSwitch={(m) => setView(m === "signup" ? "signup" : "login")} />
        )}
        {view === "account" && profile && (
          <AccountView profile={profile} store={store} setStore={setStore} onOpenListing={(l) => setDetail(l)} onBrowse={() => setView("shop")} onSignOut={() => { setStore((s) => ({ ...s, currentProfileId: null })); setView("shop"); }} />
        )}
        {view === "account" && !profile && (
          <EmptyNote title="Hold that chapter!" body="Log in or sign up to see your shelf." />
        )}

        <footer className="foot">
          <p><strong>Chapter &amp; Verse</strong> — a demo marketplace. No real money moves here: orders are recorded in your browser only, trusted-store links open the store's own search, and e-book PDFs are delivery receipts generated in your browser.</p>
          <p>Prices are the cheapest trusted site's price (BookChor for pre-loved, Amazon India / Flipkart for new) plus whichever is lower — 20% or ₹50. Shipping is calculated by PIN code and shown in full before you pay.</p>
        </footer>
      </div>

      {detail && (
        <DetailModal listing={detail} stock={stockOf(detail, store.stockOverrides)} wished={store.wishlist.some((w) => String(w) === String(detail.id))}
          onClose={() => setDetail(null)}
          onAdd={(f) => { addToCart(detail, f); }}
          onToggleWish={() => toggleWish(detail)} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
