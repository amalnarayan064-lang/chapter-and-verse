import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
BadgePercent,
BookOpenText,
Check,
CreditCard,
ExternalLink,
Heart,
Landmark,
LibraryBig,
MapPin,
Minus,
PackageCheck,
Pencil,
Plus,
Search,
ShieldCheck,
ShoppingBasket,
Sparkles,
Store,
Trash2,
Truck,
UserRound,
Wallet,
X,
} from "lucide-react";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields";
import { api, type ApiResponse } from "./api";
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

type Listing = ApiResponse<typeof api, "listListings">["listings"][number];
type Profile = NonNullable<ApiResponse<typeof api, "getProfile">["profile"]>;
type CartItem = ApiResponse<typeof api, "getCart">["items"][number];
type Order = ApiResponse<typeof api, "listOrders">["orders"][number];
type Address = ApiResponse<typeof api, "listAddresses">["addresses"][number];
type PaymentMethod = ApiResponse<typeof api, "listPaymentMethods">["methods"][number];
type CheckoutResult = ApiResponse<typeof api, "checkout">;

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

function money(paise: number): string {
  const rupees = paise / 100;
  const formatted = rupees.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `₹${formatted}`;
}

function fmtCount(n: number): string {
  if (n >= 1000000) return `${(n/1000000).toFixed(1).replace(/\.0$/,"")}M`;
  if (n >= 1000) return `${Math.round(n/1000)}k`;
  return String(n);
}

// Site pricing: BookChor is the cheapest trusted site (pre-loved copies;
// Amazon India and Flipkart are the trusted alternatives for new copies).
// Every price on our site is the cheapest site price plus a markup of
// whichever is lower — 20% of the cheapest price, or ₹50 flat. For e-books
// the cheapest site price is a quarter of our paperback price, and our
// e-book price adds the same markup. Mirrors the server so cards, detail,
// cart and checkout agree.
function ebookPrice(paperbackCents: number): number {
  const base = Math.floor(paperbackCents / 4);
  const extra = Math.min(5000, Math.floor(base * 0.2));
  return base + extra;
}
function ebookExtra(paperbackCents: number): number {
  const base = Math.floor(paperbackCents / 4);
  return Math.min(5000, Math.floor(base * 0.2));
}
function cheapestFromOurPrice(ourCents: number): number {
  if (ourCents >= 30000) return ourCents - 5000;
  return Math.round(ourCents / 1.2);
}
function ebookOf(listing: Pick<Listing, "priceCents" | "ebookPriceCents">): number {
  return listing.ebookPriceCents ?? ebookPrice(listing.priceCents);
}

// --- E-book PDF delivery -------------------------------------------------
// After an e-book is bought, its PDF is delivered to the buyer's account
// email. This builds that same PDF in the browser so the buyer can also
// download a copy straight from the confirmation screen and their orders.
function escapePdfText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/[^\x20-\x7E]/g, "");
}
function wrapLine(text: string, max = 68): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = (cur + " " + w).trim();
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}
function downloadEbookPdf(
  book: { title: string; author: string },
  orderId: number,
  email: string,
  extra?: { storeSite?: string; cheapestPriceCents?: number; amountPaidCents?: number; paymentMethod?: string },
) {
  const rawLines: Array<{ text: string; size: number; gap: number }> = [
    { text: "Chapter & Verse", size: 22, gap: 30 },
    { text: "E-book PDF delivery", size: 13, gap: 22 },
    ...wrapLine(book.title).map((t) => ({ text: t, size: 18, gap: 24 })),
    { text: `by ${book.author}`, size: 12, gap: 20 },
    { text: `Order #${orderId}`, size: 11, gap: 18 },
    { text: `Delivered to: ${email}`, size: 11, gap: 18 },
    ...(extra?.storeSite
      ? [
          { text: `Bought from: ${extra.storeSite} (cheapest trusted site)`, size: 11, gap: 18 },
          ...(extra.cheapestPriceCents != null
            ? [{ text: `Paid at ${extra.storeSite}: ${money(extra.cheapestPriceCents)} from your transaction`, size: 11, gap: 18 }]
            : []),
          ...(extra.amountPaidCents != null
            ? [{ text: `You paid on our site: ${money(extra.amountPaidCents)}`, size: 11, gap: 18 }]
            : []),
          ...(extra.paymentMethod
            ? [{ text: `Transaction payment: ${extra.paymentMethod}`, size: 11, gap: 18 }]
            : []),
        ]
      : []),
    { text: "", size: 11, gap: 10 },
    ...wrapLine("This PDF is your e-book delivery from Chapter & Verse. After your transaction, the money you paid bought this e-book from the cheapest trusted site named above, and this copy was delivered to your email account. Keep it with your order receipt.").map((t) => ({ text: t, size: 10, gap: 15 })),
    { text: "", size: 11, gap: 8 },
    ...wrapLine("Thank you for reading with us — your next chapter starts here.").map((t) => ({ text: t, size: 10, gap: 15 })),
  ];
  let y = 760;
  let stream = "";
  for (const line of rawLines) {
    stream += `BT /F1 ${line.size} Tf 56 ${y} Td (${escapePdfText(line.text)}) Tj ET\n`;
    y -= line.gap;
  }
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  const blob = new Blob([pdf], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${book.title.replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "ebook"} - ebook.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function discountPct(l: Listing): number | null {
  if (!l.originalPriceCents || l.originalPriceCents <= l.priceCents) return null;
  return Math.round((1 - l.priceCents / l.originalPriceCents) * 100);
}

function paletteOf(key: string) {
  return PALETTES[key] ?? PALETTES.forest!;
}

function BookCover({
  listing,
  size = "md",
}: {
  listing: Pick<Listing, "title" | "author" | "palette"> & { coverUrl?: string | null };
  size?: "sm" | "md" | "lg";
}) {
  const p = paletteOf(listing.palette);
  const [imgFailed, setImgFailed] = useState(false);
  const titleSize =
    size === "lg" ? "text-2xl" : size === "sm" ? "text-[11px]" : "text-base";
  const authorSize = size === "lg" ? "text-sm" : size === "sm" ? "text-[8px]" : "text-[11px]";
  if (listing.coverUrl && !imgFailed) {
    return (
      <div
        className="relative w-full shrink-0 overflow-hidden rounded-r-md rounded-l-sm bg-[var(--surface-alt)] shadow-[inset_4px_0_8px_rgba(0,0,0,0.15)]"
        style={{ aspectRatio: "2 / 3" }}
      >
        <img
          src={listing.coverUrl}
          alt={`Cover of ${listing.title} by ${listing.author}`}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="relative flex w-full shrink-0 flex-col justify-between overflow-hidden rounded-r-md rounded-l-sm shadow-[inset_4px_0_8px_rgba(0,0,0,0.25)]"
      style={{ backgroundColor: p.bg, color: p.ink, aspectRatio: "2 / 3" }}
    >
      <div className="absolute inset-y-0 left-0 w-[7%]" style={{ backgroundColor: p.band }} />
      <div className="flex h-full flex-col justify-between py-[10%] pr-[8%] pl-[14%]">
        <p className={`font-display leading-tight ${titleSize}`}>{listing.title}</p>
        <div>
          <div className="mb-1 h-px w-8 opacity-60" style={{ backgroundColor: p.ink }} />
          <p className={`font-semibold tracking-wide uppercase ${authorSize}`}>
            {listing.author}
          </p>
        </div>
      </div>
    </div>
  );
}

function ConditionBadge({ condition }: { condition: string }) {
  const color =
    condition === "Like New"
      ? "#2e7d4f"
      : condition === "Very Good"
        ? "#1f5f7a"
        : condition === "Good"
          ? "#b07d1e"
          : "#c2502a";
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ backgroundColor: "var(--surface-alt)", color: "var(--text)" }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      {condition}
    </span>
  );
}

type View = "shop" | "cart" | "sell" | "account" | "login" | "signup";
type Format = "paperback" | "ebook";

export function App() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("shop");
  const [profileId, setProfileId] = useState<number | null>(() => {
    const raw = window.localStorage.getItem("bm-profile-id");
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  });
  const [authOpen, setAuthOpen] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  };

  // Stock the opening shelf once.
  const seed = useMutation({ mutationFn: () => api.seedCatalog({}) });
  const seededRef = useRef(false);
  useEffect(() => {
    if (!seededRef.current) {
      seededRef.current = true;
      seed.mutate(undefined, {
        onSuccess: () =>
          queryClient.invalidateQueries({ queryKey: ["listings"] }),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const listingsQuery = useQuery({
    queryKey: ["listings"],
    queryFn: () => api.listListings({}),
  });
  const listings = useMemo(
    () => listingsQuery.data?.listings ?? [],
    [listingsQuery.data],
  );

  const profileQuery = useQuery({
    queryKey: ["profile", profileId],
    queryFn: () => api.getProfile({ profileId: profileId ?? 0 }),
    enabled: profileId != null,
  });
  const profile: Profile | null = profileQuery.data?.profile ?? null;

  useEffect(() => {
    if (profileId != null && profileQuery.data && profileQuery.data.profile === null) {
      window.localStorage.removeItem("bm-profile-id");
      setProfileId(null);
    }
  }, [profileId, profileQuery.data]);

  const cartQuery = useQuery({
    queryKey: ["cart", profileId],
    queryFn: () => api.getCart({ profileId: profileId ?? 0 }),
    enabled: profileId != null,
  });
  const cartItems = cartQuery.data?.items ?? [];
  const cartCount = cartItems.reduce((s, i) => s + i.qty, 0);

  const wishlistQuery = useQuery({
    queryKey: ["wishlist", profileId],
    queryFn: () => api.listWishlist({ profileId: profileId ?? 0 }),
    enabled: profileId != null,
  });
  const wishlistIds = useMemo(
    () => new Set((wishlistQuery.data?.listings ?? []).map((l) => l.id)),
    [wishlistQuery.data],
  );

  const requireAuth = (): boolean => {
    if (profileId == null) {
      setAuthOpen(true);
      return false;
    }
    return true;
  };

  const addToCart = useMutation({
    mutationFn: (args: { listingId: number; format?: Format } | number) => {
      const listingId = typeof args === "number" ? args : args.listingId;
      const format = typeof args === "number" ? "paperback" : (args.format ?? "paperback");
      return api.addToCart({ profileId: profileId ?? 0, listingId, format });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cart", profileId] });
      showToast("Added to your haul. Your shelf just smiled.");
    },
    onError: (e) => showToast(e.message),
  });

  const toggleWish = useMutation({
    mutationFn: (listingId: number) =>
      api.toggleWishlist({ profileId: profileId ?? 0, listingId }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["wishlist", profileId] });
      showToast(r.saved ? "Saved for later. Future you says thanks." : "Removed from your wishlist.");
    },
    onError: (e) => showToast(e.message),
  });

  const handleSignIn = (p: Profile) => {
    window.localStorage.setItem("bm-profile-id", String(p.id));
    setProfileId(p.id);
    setAuthOpen(false);
    // After sign-up (and sign-in) go straight to the dashboard — My Shelf.
    setView("account");
    showToast(`Welcome, ${p.name.split(" ")[0]}! This is your dashboard — the books missed you.`);
  };

  const handleSignOut = () => {
    window.localStorage.removeItem("bm-profile-id");
    setProfileId(null);
    setView("shop");
    showToast("Signed out. The books will keep your spot warm.");
  };

  const detail = detailId != null ? listings.find((l) => l.id === detailId) ?? null : null;
  const pun = PUNS[new Date().getDate() % PUNS.length]!;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 pt-3 pb-2">
          <button
            type="button"
            onClick={() => setView("shop")}
            className="flex items-center gap-2 text-left"
            aria-label="Chapter and Verse — go to shop"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)]">
              <BookOpenText className="h-5 w-5" />
            </span>
            <span className="font-display text-xl leading-none">
              Chapter <span className="text-[var(--amber)]">&amp;</span> Verse
            </span>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => (profileId ? setView("cart") : setAuthOpen(true))}
              className="relative flex min-h-10 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 font-semibold text-[var(--accent-ink)]"
              aria-label={`Open your book haul, ${cartCount} books`}
            >
              <ShoppingBasket className="h-5 w-5" />
              <span className="hidden sm:inline">Haul</span>
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--coral)] px-1 text-[11px] font-bold text-white">
                  {cartCount}
                </span>
              )}
            </button>
            {profile ? (
            <button
              type="button"
              onClick={() => setView("account")}
              className="flex min-h-10 items-center gap-1.5 rounded-full px-3 font-semibold hover:bg-[var(--surface-alt)]"
              aria-label={`Account for ${profile.name}`}
            >
              <UserRound className="h-5 w-5" />
              <span className="hidden max-w-28 truncate sm:inline">{profile.name.split(" ")[0]}</span>
            </button>
            ) : (
            <>
              <button type="button" onClick={() => setView("login")} className="flex min-h-10 items-center rounded-full px-3 font-semibold hover:bg-[var(--surface-alt)]" aria-label="Log in page">Log in</button>
              <button type="button" onClick={() => setView("signup")} className="flex min-h-10 items-center rounded-full bg-[var(--text)] px-3.5 font-semibold text-[var(--bg)]" aria-label="Sign up page">Sign up</button>
            </>
            )}
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 px-4 pb-2" aria-label="Main">
          {(
            [
              { key: "shop", label: "Shop Books", icon: LibraryBig },
              { key: "sell", label: "Sell a Book", icon: Store },
              { key: "account", label: "My Shelf", icon: UserRound },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setView(t.key)}
              aria-current={view === t.key ? "page" : undefined}
              className={`flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold ${
                view === t.key
                  ? "bg-[var(--text)] text-[var(--bg)]"
                  : "text-[var(--dim)] hover:bg-[var(--surface-alt)]"
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24">
        {view === "shop" && (
          <ShopView
            listings={listings}
            loading={listingsQuery.isPending}
            error={listingsQuery.error ? String(listingsQuery.error) : null}
            pun={pun}
            profileId={profileId}
            wishlistIds={wishlistIds}
            onOpen={(l) => setDetailId(l.id)}
            onAdd={(l, format) => {
              if (requireAuth()) addToCart.mutate({ listingId: l.id, format: format ?? "paperback" });
            }}
            onWish={(l) => {
              if (requireAuth()) toggleWish.mutate(l.id);
            }}
          />
        )}
        {view === "cart" && profileId != null && (
          <CartView
            profileId={profileId}
            items={cartItems}
            loading={cartQuery.isPending}
            onBrowse={() => setView("shop")}
            onCheckedOut={() =>
              queryClient.invalidateQueries({ queryKey: ["listings"] })
            }
          />
        )}
        {view === "cart" && profileId == null && (
          <SignInPrompt onSignUp={() => setView("login")} what="your haul" />
        )}
        {view === "sell" && (
          <SellView
            profile={profile}
            onSignUp={() => setView("login")}
            onListed={() => setView("account")}
          />
        )}
        {(view === "login" || view === "signup") && (
          <AuthPage initialMode={view === "signup" ? "signup" : "signin"} onDone={handleSignIn} onSwitch={(m) => setView(m === "signup" ? "signup" : "login")} />
        )}
        {view === "account" &&
          (profile ? (
            <AccountView
              profile={profile}
              wishlistListings={wishlistQuery.data?.listings ?? []}
              onSignOut={handleSignOut}
              onOpen={(l) => setDetailId(l.id)}
              onAdd={(l, format) => addToCart.mutate({ listingId: l.id, format: format ?? "paperback" })}
              onWish={(l) => toggleWish.mutate(l.id)}
            />
          ) : (
            <SignInPrompt onSignUp={() => setView("login")} what="your shelf" />
          ))}
      </main>

      {/* Book detail modal */}
      {detail && (
        <DetailModal
          listing={detail}
          wished={wishlistIds.has(detail.id)}
          isOwn={profileId != null && detail.sellerId === profileId}
          profileId={profileId}
          onClose={() => setDetailId(null)}
          onAdd={(format) => {
            if (requireAuth()) addToCart.mutate({ listingId: detail.id, format: format ?? "paperback" });
          }}
          onOrderBest={(best, format) => {
            if (requireAuth()) {
              addToCart.mutate({ listingId: best.id, format });
              setDetailId(null);
              setView("cart");
            }
          }}
          onWish={() => {
            if (requireAuth()) toggleWish.mutate(detail.id);
          }}
        />
      )}

      {/* Auth modal */}
      {authOpen && (
        <AuthModal onClose={() => setAuthOpen(false)} onDone={handleSignIn} />
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-5 z-50 mx-auto max-w-md rounded-xl bg-[var(--text)] px-4 py-3 text-center text-sm font-semibold text-[var(--bg)] shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shop
// ---------------------------------------------------------------------------

function ShopView({
  listings,
  loading,
  error,
  pun,
  profileId,
  wishlistIds,
  onOpen,
  onAdd,
  onWish,
}: {
  listings: Listing[];
  loading: boolean;
  error: string | null;
  pun: string;
  profileId: number | null;
  wishlistIds: Set<number>;
  onOpen: (l: Listing) => void;
  onAdd: (l: Listing, format?: Format) => void;
  onWish: (l: Listing) => void;
}) {
  const [search, setSearch] = useState("");
  const [genre, setGenre] = useState("All");
  const [under500, setUnder500] = useState(false);
  const [sort, setSort] = useState("featured");
  const [visibleCount, setVisibleCount] = useState(48);
  useEffect(() => { setVisibleCount(48); }, [search, genre, under500, sort]);

  const deal = useMemo(() => {
    let best: Listing | null = null;
    let bestPct = 0;
    for (const l of listings) {
      const p = discountPct(l);
      if (p != null && p > bestPct) {
        bestPct = p;
        best = l;
      }
    }
    return best;
  }, [listings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let out = listings.filter((l) => {
      if (genre !== "All" && l.genre !== genre) return false;
      if (under500 && l.priceCents >= 50000) return false;
      if (
        q &&
        !`${l.title} ${l.author} ${l.genre}`.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
    if (sort === "price-asc") out = [...out].sort((a, b) => a.priceCents - b.priceCents);
    if (sort === "price-desc") out = [...out].sort((a, b) => b.priceCents - a.priceCents);
    if (sort === "title") out = [...out].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "newest") out = [...out].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (sort === "bestselling") out = [...out].sort((a, b) => a.salesRank - b.salesRank);
    if (sort === "rating") out = [...out].sort((a, b) => b.rating - a.rating);
    return out;
  }, [listings, search, genre, under500, sort]);

  const genresPresent = useMemo(
    () => ["All", ...GENRES.filter((g) => listings.some((l) => l.genre === g))],
    [listings],
  );

  return (
    <div>
      {/* Hero */}
      <section className="pt-6 pb-2">
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">
          Previously loved books,
          <br />
          ready for their next <span className="text-[var(--coral)]">plot twist</span>.
        </h1>
        <p className="mt-2 flex items-center gap-2 text-[var(--dim)]">
          <Sparkles className="h-4 w-4 shrink-0 text-[var(--amber)]" />
          <span className="italic">{pun}</span>
        </p>
        <div className="relative mt-4 max-w-xl">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[var(--dim)]" />
          <input
            type="search"
            aria-label="Search books by title, author, or genre"
            placeholder="Search titles, authors, vibes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-12 w-full rounded-full border border-[var(--border)] bg-[var(--surface)] pr-4 pl-11 text-base shadow-sm outline-none focus:border-[var(--accent)]"
          />
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-sm text-[var(--dim)]">
          <Truck className="h-4 w-4 shrink-0" />
          All prices in ₹, set just above BookChor — the cheapest trusted site — by the lower of 20% or ₹50. Paperback delivery is calculated from your PIN code at checkout and shown in full before you pay. After you pay for an e-book, we buy it from BookChor with the money from your transaction and email it to you. Now stocking {listings.length.toLocaleString("en-IN")}+ real books with real photo covers.
        </p>
      </section>

      {/* Deal of the day */}
      {deal && (
        <button
          type="button"
          onClick={() => onOpen(deal)}
          className="mt-4 flex w-full items-center gap-4 rounded-2xl border border-[var(--amber)] bg-[var(--surface)] p-4 text-left shadow-sm"
          aria-label={`Deal of the day: ${deal.title}, ${discountPct(deal)} percent off`}
        >
          <div className="w-14 shrink-0 sm:w-16">
            <BookCover listing={deal} size="sm" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[var(--coral)] uppercase">
              <BadgePercent className="h-4 w-4" /> Deal of the day
            </p>
            <p className="font-display truncate text-xl">{deal.title}</p>
            <p className="truncate text-sm text-[var(--dim)]">
              {deal.tagline || deal.blurb}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-display text-2xl">{money(deal.priceCents)}</p>
            {deal.originalPriceCents && (
              <p className="text-sm text-[var(--dim)] line-through">
                {money(deal.originalPriceCents)}
              </p>
            )}
            <span className="mt-1 inline-block rounded-full bg-[var(--coral)] px-2 py-0.5 text-xs font-bold text-white">
              {discountPct(deal)}% off
            </span>
          </div>
        </button>
      )}

      {/* Filters */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {genresPresent.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGenre(g)}
            aria-pressed={genre === g}
            className={`min-h-9 rounded-full px-3.5 text-sm font-semibold ${
              genre === g
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-alt)]"
            }`}
          >
            {g}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setUnder500((v) => !v)}
          aria-pressed={under500}
          className={`min-h-9 rounded-full px-3.5 text-sm font-semibold ${
            under500
              ? "bg-[var(--amber)] text-[#33230a]"
              : "border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-alt)]"
          }`}
        >
          Under ₹500 — cheaper than a movie ticket
        </button>
        <label className="ml-auto flex items-center gap-2 text-sm font-medium text-[var(--dim)]">
          Sort
          <select
            aria-label="Sort books"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="min-h-9 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--text)]"
          >
            <option value="featured">Featured</option>
            <option value="bestselling">Top-selling</option>
            <option value="rating">Highest rated</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="newest">Newest on the shelf</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
      </div>

      {/* Top Sellers */}
      {!loading && !search && genre === "All" && !under500 && (
        <section className="mt-8" aria-label="Top selling books">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-2xl">🏆 Top-Selling Books</h2>
            <span className="text-sm text-[var(--dim)]">Ranked by real sales rank</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {[...listings].filter((l) => l.isTopSeller).sort((a,b)=>a.salesRank-b.salesRank).slice(0,8).map((l) => (
              <ListingCard key={`top-${l.id}`} listing={l} wished={wishlistIds.has(l.id)} isOwn={profileId != null && l.sellerId === profileId} onOpen={() => onOpen(l)} onAdd={(f) => onAdd(l, f)} onWish={() => onWish(l)} />
            ))}
          </div>
        </section>
      )}

      {/* Genre sections */}
      {!loading && !search && genre === "All" && !under500 && (
        <>
          {["Fiction","Games","Kids","Fantasy","Sci-Fi","Mystery & Thriller","Non-Fiction","Classics","Romance","Horror","History"].map((g) => {
            const inGenre = listings.filter((l) => l.genre === g);
            if (inGenre.length === 0) return null;
            const emoji = g === "Games" ? "🎮" : g === "Kids" ? "🧸" : g === "Fiction" ? "📖" : g === "Fantasy" ? "🐉" : g === "Sci-Fi" ? "🚀" : g === "Mystery & Thriller" ? "🔍" : g === "Non-Fiction" ? "🧠" : g === "Classics" ? "🏛️" : g === "Romance" ? "💘" : g === "Horror" ? "👻" : "🏺";
            return (
              <section key={g} className="mt-10" aria-label={`${g} books`}>
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display text-2xl">{emoji} {g}</h2>
                  <button type="button" onClick={() => setGenre(g)} className="text-sm font-semibold text-[var(--accent)] underline" aria-label={`See all ${g} books`}>See all {g} →</button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                  {inGenre.slice(0,4).map((l) => (
                    <ListingCard key={`sec-${g}-${l.id}`} listing={l} wished={wishlistIds.has(l.id)} isOwn={profileId != null && l.sellerId === profileId} onOpen={() => onOpen(l)} onAdd={(f) => onAdd(l, f)} onWish={() => onWish(l)} />
                  ))}
                </div>
              </section>
            );
          })}
          <h2 className="font-display mt-12 text-2xl">📚 All Books — Fair Paperback Prices</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">Every price on our site is set just above BookChor — the cheapest trusted site — by the lower of 20% or ₹50, for paperbacks and e-books alike. After you pay for an e-book, we buy it from BookChor with the money from your transaction and email the PDF to you.</p>
        </>
      )}

      {/* Grid */}
      {loading ? (
        <p className="py-16 text-center text-[var(--dim)]">
          Dusting off the shelves…
        </p>
      ) : error ? (
        <p className="py-16 text-center text-[var(--coral)]">
          The shelf collapsed. {error}
        </p>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-display text-2xl">A cliffhanger… no books found.</p>
          <p className="mt-2 text-[var(--dim)]">
            Try a different search — or be the hero who lists this book for sale.
          </p>
        </div>
      ) : (
        <>
          <p className="mt-5 text-sm text-[var(--dim)]">
            {filtered.length} {filtered.length === 1 ? "book" : "books"} on the shelf
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {filtered.slice(0, visibleCount).map((l) => (
              <ListingCard
                key={l.id}
                listing={l}
                wished={wishlistIds.has(l.id)}
                isOwn={profileId != null && l.sellerId === profileId}
                onOpen={() => onOpen(l)}
                onAdd={(f) => onAdd(l, f)}
                onWish={() => onWish(l)}
              />
            ))}
          </div>
          {visibleCount < filtered.length && (
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 48)}
                className="min-h-12 rounded-full bg-[var(--accent)] px-8 font-bold text-[var(--accent-ink)]"
                aria-label={`Show more books, ${filtered.length - visibleCount} more on the shelf`}
              >
                Show more books ({(filtered.length - visibleCount).toLocaleString()} more on the shelf)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ListingCard({
  listing,
  wished,
  isOwn,
  onOpen,
  onAdd,
  onWish,
}: {
  listing: Listing;
  wished: boolean;
  isOwn: boolean;
  onOpen: () => void;
  onAdd: (format: Format) => void;
  onWish: () => void;
}) {
  const [format, setFormat] = useState<Format>("paperback");
  const displayPrice = format === "ebook" ? ebookOf(listing) : listing.priceCents;
  const pct = discountPct(listing);
  return (
    <article className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
      <div className="relative">
        <button
          type="button"
          onClick={onOpen}
          className="block w-full"
          aria-label={`View details for ${listing.title} by ${listing.author}`}
        >
          <BookCover listing={listing} />
        </button>
        {pct != null && (
          <span className="absolute top-2 right-2 rounded-full bg-[var(--coral)] px-2 py-0.5 text-[11px] font-bold text-white">
            −{pct}%
          </span>
        )}
        <button
          type="button"
          onClick={onWish}
          aria-label={wished ? `Remove ${listing.title} from wishlist` : `Save ${listing.title} to wishlist`}
          aria-pressed={wished}
          className="absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface)] shadow"
        >
          <Heart
            className={`h-4.5 w-4.5 ${wished ? "fill-[var(--coral)] text-[var(--coral)]" : "text-[var(--dim)]"}`}
          />
        </button>
      </div>
      <button type="button" onClick={onOpen} className="mt-3 text-left">
        <h3 className="font-display leading-snug">{listing.title}</h3>
        <p className="truncate text-sm text-[var(--dim)]">{listing.author}</p>
        {listing.rating > 0 && <p className="mt-0.5 text-xs font-semibold">⭐ {listing.rating.toFixed(1)} <span className="font-normal text-[var(--dim)]">({fmtCount(listing.ratingsCount)} ratings){listing.pages ? ` · ${listing.pages} pages` : ""}</span></p>}
        {listing.isTopSeller && <p className="mt-0.5 text-[11px] font-bold text-[var(--coral)]">🏆 Top Seller #{listing.salesRank}</p>}
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <ConditionBadge condition={listing.condition} />
        {listing.stock <= 2 && (
          <span className="text-[11px] font-semibold text-[var(--coral)]">
            Only {listing.stock} left!
          </span>
        )}
      </div>
      <p className="mt-1 truncate text-xs text-[var(--dim)]">
        Sold by {listing.sellerName}
      </p>
      <div className="mt-auto pt-3">
        <div className="grid grid-cols-2 gap-1 rounded-full bg-[var(--surface-alt)] p-1" role="group" aria-label={`Choose format for ${listing.title}`}>
          <button type="button" onClick={() => setFormat("paperback")} aria-pressed={format==="paperback"} className={`min-h-8 rounded-full text-xs font-bold ${format==="paperback" ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"}`}>📕 Paperback</button>
          <button type="button" onClick={() => setFormat("ebook")} aria-pressed={format==="ebook"} className={`min-h-8 rounded-full text-xs font-bold ${format==="ebook" ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"}`}>📱 E-book</button>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-display text-xl">{money(displayPrice)}</span>
          {format==="paperback" && listing.originalPriceCents && (
            <span className="text-sm text-[var(--dim)] line-through">{money(listing.originalPriceCents)}</span>
          )}
        </div>
        <p className="text-[11px] text-[var(--dim)]">Paperback {money(listing.priceCents)} · E-book {money(ebookOf(listing))} · PDF to your email</p>
        {isOwn ? (
          <p className="mt-2 rounded-full bg-[var(--surface-alt)] px-3 py-2 text-center text-sm font-semibold text-[var(--dim)]">This one's yours, boss</p>
        ) : (
          <button type="button" onClick={() => onAdd(format)} className="mt-2 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] font-semibold text-[var(--accent-ink)]" aria-label={`Add ${listing.title} ${format} to your haul`}>
            <Plus className="h-4 w-4" /> Add {format === "ebook" ? "E-book" : "Paperback"}
          </button>
        )}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Detail modal
// ---------------------------------------------------------------------------

function DetailModal({
  listing,
  wished,
  isOwn,
  profileId,
  onClose,
  onAdd,
  onOrderBest,
  onWish,
}: {
  listing: Listing;
  wished: boolean;
  isOwn: boolean;
  profileId: number | null;
  onClose: () => void;
  onAdd: (format: Format) => void;
  onOrderBest: (best: Listing, format: Format) => void;
  onWish: () => void;
}) {
  const [format, setFormat] = useState<Format>("paperback");
  const pct = discountPct(listing);
  const displayPrice = format === "ebook" ? ebookOf(listing) : listing.priceCents;
  // Automatically search every seller for the best available copy of this book.
  const bestQuery = useQuery({
    queryKey: ["bestCopy", listing.title, format, profileId],
    queryFn: () =>
      api.findBestCopy({
        title: listing.title,
        format,
        excludeProfileId: profileId,
      }),
  });
  const best = bestQuery.data?.best ?? null;
  const bestPrice = bestQuery.data?.bestPriceCents ?? null;
  // Trusted stores where this same book can be ordered to the same address.
  const externalQuery = useQuery({
    queryKey: ["externalOptions", listing.title, listing.isbn],
    queryFn: () =>
      api.findExternalOptions({
        title: listing.title,
        isbn: listing.isbn,
        author: listing.author,
      }),
    enabled: format === "paperback",
  });
  // E-book: after the buyer pays, we buy it from the cheapest trusted site.
  const ebookStoreQuery = useQuery({
    queryKey: ["ebookOptions", listing.title, listing.isbn],
    queryFn: () =>
      api.findEbookOptions({
        title: listing.title,
        isbn: listing.isbn,
        author: listing.author,
      }),
    enabled: format === "ebook",
  });
  const betterCopy =
    best && bestPrice != null && best.id !== listing.id && bestPrice < displayPrice
      ? best
      : null;
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Details for ${listing.title}`}
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex gap-4">
          <div className="w-28 shrink-0 sm:w-36">
            <BookCover listing={listing} size="lg" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-display text-2xl leading-tight">{listing.title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close details"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-[var(--surface-alt)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-[var(--dim)]">by {listing.author}</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {listing.genre}
              {listing.year ? ` · ${listing.year}` : ""}
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-3xl">{money(displayPrice)}</span>
              {listing.originalPriceCents && (
                <span className="text-[var(--dim)] line-through">
                  {money(listing.originalPriceCents)}
                </span>
              )}
              {pct != null && (
                <span className="rounded-full bg-[var(--coral)] px-2 py-0.5 text-xs font-bold text-white">
                  Save {pct}%
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {listing.stock > 2
                ? `${listing.stock} copies on the shelf`
                : listing.stock === 1
                  ? "Last copy — the shelf is holding its breath"
                  : `Only ${listing.stock} left — no pressure (some pressure)`}
            </p>
          </div>
        </div>

        {listing.tagline && (
          <p className="font-display mt-4 text-lg italic">“{listing.tagline}”</p>
        )}
        {listing.blurb && <p className="mt-2 leading-relaxed">{listing.blurb}</p>}
        <div className="mt-4 rounded-xl border border-[var(--border)] p-3.5">
          <h3 className="font-display text-lg">All the real book data</h3>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            <div><dt className="text-[var(--dim)]">ISBN-13</dt><dd className="font-semibold">{listing.isbn || "—"}</dd></div>
            <div><dt className="text-[var(--dim)]">Publisher</dt><dd className="font-semibold">{listing.publisher || "—"}</dd></div>
            <div><dt className="text-[var(--dim)]">Pages</dt><dd className="font-semibold">{listing.pages ?? "—"}</dd></div>
            <div><dt className="text-[var(--dim)]">Language</dt><dd className="font-semibold">{listing.language}</dd></div>
            <div><dt className="text-[var(--dim)]">Published</dt><dd className="font-semibold">{listing.year ?? "—"}</dd></div>
            <div><dt className="text-[var(--dim)]">Genre</dt><dd className="font-semibold">{listing.genre}</dd></div>
            <div><dt className="text-[var(--dim)]">Rating</dt><dd className="font-semibold">{listing.rating ? `⭐ ${listing.rating.toFixed(1)} (${fmtCount(listing.ratingsCount)} ratings)` : "New — no ratings yet"}</dd></div>
            <div><dt className="text-[var(--dim)]">Sales rank</dt><dd className="font-semibold">{listing.isTopSeller ? `🏆 Top Seller #${listing.salesRank}` : `#${listing.salesRank}`}</dd></div>
            <div><dt className="text-[var(--dim)]">Paperback list price</dt><dd className="font-semibold">{listing.originalPriceCents ? money(listing.originalPriceCents) : money(listing.priceCents)}</dd></div>
            <div><dt className="text-[var(--dim)]">Cheapest site price (BookChor)</dt><dd className="font-semibold">{money(listing.cheapestSitePriceCents)}</dd></div>
            <div><dt className="text-[var(--dim)]">Our paperback price</dt><dd className="font-semibold">{money(listing.priceCents)} — BookChor price + {money(listing.siteMarkupCents)} (the lower of 20% or ₹50)</dd></div>
            <div><dt className="text-[var(--dim)]">BookChor e-book price</dt><dd className="font-semibold">{money(listing.ebookCheapestPriceCents)}</dd></div>
            <div><dt className="text-[var(--dim)]">Our e-book price</dt><dd className="font-semibold">{money(ebookOf(listing))} — BookChor price + {money(listing.ebookMarkupCents)} (the lower of 20% or ₹50)</dd></div>
            <div><dt className="text-[var(--dim)]">Format</dt><dd className="font-semibold">Paperback + E-book (PDF to your email) available</dd></div>
          </dl>
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface-alt)] p-1" role="group" aria-label="Choose format">
            <button type="button" onClick={() => setFormat("paperback")} aria-pressed={format==="paperback"} className={`min-h-9 rounded-full text-sm font-bold ${format==="paperback" ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"}`}>📕 Paperback {money(listing.priceCents)}</button>
            <button type="button" onClick={() => setFormat("ebook")} aria-pressed={format==="ebook"} className={`min-h-9 rounded-full text-sm font-bold ${format==="ebook" ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"}`}>📱 E-book {money(ebookOf(listing))}</button>
          </div>
          <p className="mt-2 text-xs text-[var(--dim)]">{format === "ebook" ? "E-book: after you pay, we take the money from your transaction, buy this e-book from BookChor — the cheapest trusted site — and email the PDF to your account email. Read on any device, never runs out of stock." : "Paperback: delivered by Delhivery — the exact shipping charge for your PIN code is calculated and shown at checkout before you pay."}</p>
        </div>

        {/* Best available copy — searched automatically across all sellers */}
        {!isOwn && (
          <div className="mt-4 rounded-xl border border-[var(--amber)] bg-[var(--surface)] p-3.5" aria-live="polite">
            {bestQuery.isPending ? (
              <p className="text-sm text-[var(--dim)]">🔍 Searching every seller for the best available copy of this book…</p>
            ) : betterCopy && bestPrice != null ? (
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold">
                  <Sparkles className="h-4 w-4 text-[var(--amber)]" /> Best available copy found!
                </p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  We searched {bestQuery.data?.copies ?? 1} {(bestQuery.data?.copies ?? 1) === 1 ? "copy" : "copies"} across all sellers. The best one is{" "}
                  <strong className="text-[var(--text)]">{money(bestPrice)}</strong> from {betterCopy.sellerName} ({betterCopy.condition}) — you save {money(displayPrice - bestPrice)}.
                </p>
                <button
                  type="button"
                  onClick={() => onOrderBest(betterCopy, format)}
                  className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--amber)] font-bold text-[#33230a]"
                  aria-label={`Order the best available copy of ${listing.title} for ${money(bestPrice)}`}
                >
                  <Truck className="h-4 w-4" /> Order the best copy — {money(bestPrice)}
                </button>
              </div>
            ) : best ? (
              <p className="text-sm text-[var(--dim)]">
                ✓ We searched {bestQuery.data?.copies ?? 1} {(bestQuery.data?.copies ?? 1) === 1 ? "copy" : "copies"} across all sellers — this is already the best available copy of this book. Nice eye.
              </p>
            ) : (
              <p className="text-sm text-[var(--dim)]">No other copies to compare right now — this is the copy on the shelf.</p>
            )}
          </div>
        )}

        {/* E-book: bought from the cheapest trusted site after you pay */}
        {format === "ebook" && ebookStoreQuery.data && (
          <div className="mt-4 rounded-xl border border-[var(--border)] p-3.5">
            <p className="flex items-center gap-1.5 text-sm font-bold">
              <ShieldCheck className="h-4 w-4 text-[var(--accent)]" /> After you pay, we buy it from the cheapest trusted site
            </p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              The money from your transaction buys this e-book from <strong className="text-[var(--text)]">BookChor</strong> at the cheapest site price of {money(listing.ebookCheapestPriceCents)} — our price is that plus {money(listing.ebookMarkupCents)}, the lower of 20% or ₹50 — and the e-book is emailed to your account email. Amazon India and Flipkart are the trusted alternatives for new copies.
            </p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {ebookStoreQuery.data.options.map((o) => (
                <li key={o.site} className="flex flex-wrap items-baseline gap-x-2">
                  <a href={o.url} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline">
                    {o.site}
                  </a>
                  {o.site === "BookChor" && (
                    <span className="rounded-full bg-[var(--amber)] px-2 py-0.5 text-[11px] font-bold text-[#33230a]">Cheapest trusted pick</span>
                  )}
                  <span className="text-[var(--dim)]">{o.note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Trusted stores — the same book, orderable to the same address */}
        {format === "paperback" && externalQuery.data && (
          <div className="mt-4 rounded-xl border border-[var(--border)] p-3.5">
            <p className="flex items-center gap-1.5 text-sm font-bold">
              <ShieldCheck className="h-4 w-4 text-[var(--accent)]" /> Or order it from a trusted store
            </p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              The same book, matched by its ISBN — order it there and it ships to the same address you&apos;d use here. Our most affordable trusted pick is marked.
            </p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {externalQuery.data.options.map((o) => (
                <li key={o.site} className="flex flex-wrap items-baseline gap-x-2">
                  <a href={o.url} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline">
                    {o.site}
                  </a>
                  {o.recommended && (
                    <span className="rounded-full bg-[var(--amber)] px-2 py-0.5 text-[11px] font-bold text-[#33230a]">Most affordable pick</span>
                  )}
                  <span className="text-[var(--dim)]">{o.note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 rounded-xl bg-[var(--surface-alt)] p-3.5">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            Condition <ConditionBadge condition={listing.condition} />
          </p>
          {listing.conditionNote && (
            <p className="mt-1.5 text-sm text-[var(--dim)]">{listing.conditionNote}</p>
          )}
          <p className="mt-2 flex items-center gap-1.5 text-sm text-[var(--dim)]">
            <Store className="h-4 w-4" /> Sold by {listing.sellerName}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--dim)]">
            <Truck className="h-4 w-4" /> Delivered by Delhivery — shipping calculated at checkout from your PIN code, shown before you pay
          </p>
        </div>

        <div className="mt-4 flex gap-2">
          {isOwn ? (
            <p className="flex-1 rounded-full bg-[var(--surface-alt)] px-4 py-3 text-center font-semibold text-[var(--dim)]">
              You listed this one — no buying your own homework
            </p>
          ) : (
            <button
              type="button"
              onClick={() => onAdd(format)}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)]"
            >
              <ShoppingBasket className="h-5 w-5" /> Add {format === "ebook" ? "E-book" : "Paperback"} — {money(displayPrice)}
            </button>
          )}
          <button
            type="button"
            onClick={onWish}
            aria-pressed={wished}
            aria-label={wished ? "Remove from wishlist" : "Save to wishlist"}
            className="flex min-h-12 items-center gap-2 rounded-full border border-[var(--border)] px-4 font-semibold"
          >
            <Heart className={`h-5 w-5 ${wished ? "fill-[var(--coral)] text-[var(--coral)]" : ""}`} />
            <span className="hidden sm:inline">{wished ? "Saved" : "Save"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Payment details — the reader saves a UPI id, or a card's brand + last four
// digits so they can recognise it. Full card numbers, expiry dates, and CVVs
// are never asked for or stored.
// ---------------------------------------------------------------------------

function PaymentDetails({
  profileId,
  selectable = false,
  selectedId,
  onSelect,
}: {
  profileId: number;
  selectable?: boolean;
  selectedId?: number | null;
  onSelect?: (id: number | null) => void;
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<"upi" | "card">("upi");
  const [upiId, setUpiId] = useState("");
  const [cardBrand, setCardBrand] = useState("Visa");
  const [cardLast4, setCardLast4] = useState("");
  const [label, setLabel] = useState("");
  const [makeDefault, setMakeDefault] = useState(false);

  const methodsQuery = useQuery({
    queryKey: ["paymentMethods", profileId],
    queryFn: () => api.listPaymentMethods({ profileId }),
  });
  const methods = methodsQuery.data?.methods ?? [];

  const save = useMutation({
    mutationFn: () =>
      api.savePaymentMethod({
        profileId,
        kind,
        label: label.trim(),
        upiId: kind === "upi" ? upiId.trim() : "",
        cardBrand: kind === "card" ? cardBrand : "",
        cardLast4: kind === "card" ? cardLast4.trim() : "",
        makeDefault,
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["paymentMethods", profileId] });
      setUpiId("");
      setCardLast4("");
      setLabel("");
      setMakeDefault(false);
      onSelect?.(r.id);
    },
    onError: (e) => setError(e.message),
  });

  const remove = useMutation({
    mutationFn: (methodId: number) => api.deletePaymentMethod({ profileId, methodId }),
    onSuccess: (_r, methodId) => {
      queryClient.invalidateQueries({ queryKey: ["paymentMethods", profileId] });
      if (selectedId === methodId) onSelect?.(null);
    },
    onError: (e) => setError(e.message),
  });

  const submitAdd = () => {
    setError(null);
    if (kind === "upi" && !/^[\w.\-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/.test(upiId.trim())) {
      setError("That UPI id looks off — it should look like yourname@okhdfcbank.");
      return;
    }
    if (kind === "card" && !/^\d{4}$/.test(cardLast4.trim())) {
      setError("Enter just the last 4 digits of the card — we never ask for the full number.");
      return;
    }
    save.mutate();
  };

  const inputCls = "mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]";

  return (
    <div>
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--surface-alt)] px-4 py-3 text-sm font-semibold text-[var(--coral)]">
          {error}
        </p>
      )}
      {methodsQuery.isPending ? (
        <p className="mt-2 text-sm text-[var(--dim)]">Opening your wallet…</p>
      ) : methods.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--dim)]">No saved payment details yet — add one below and checkout gets a lot lazier.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {methods.map((m) => (
            <li key={m.id} className="flex items-stretch gap-2">
              <button
                type="button"
                disabled={!selectable}
                onClick={() => onSelect?.(m.id)}
                aria-pressed={selectable ? selectedId === m.id : undefined}
                aria-label={selectable ? `Pay with ${m.display}` : m.display}
                className={`flex min-h-11 flex-1 items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm ${
                  selectable && selectedId === m.id
                    ? "border-[var(--accent)] bg-[var(--surface)] font-semibold"
                    : "border-[var(--border)] bg-[var(--surface)]"
                } ${selectable ? "" : "cursor-default"}`}
              >
                {m.kind === "upi" ? <Wallet className="h-5 w-5 shrink-0" /> : <CreditCard className="h-5 w-5 shrink-0" />}
                <span className="min-w-0">
                  <span className="block truncate">{m.display}</span>
                  {(m.label || m.isDefault) && (
                    <span className="block text-xs text-[var(--dim)]">
                      {m.label}
                      {m.label && m.isDefault ? " · " : ""}
                      {m.isDefault ? "Default" : ""}
                    </span>
                  )}
                </span>
                {selectable && selectedId === m.id && <Check className="ml-auto h-5 w-5 shrink-0 text-[var(--accent)]" />}
              </button>
              <button
                type="button"
                onClick={() => remove.mutate(m.id)}
                aria-label={`Delete payment detail ${m.display}`}
                className="flex w-11 shrink-0 items-center justify-center rounded-xl text-[var(--coral)] hover:bg-[var(--surface-alt)]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="font-display text-lg">Add a payment detail</p>
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface-alt)] p-1" role="group" aria-label="Payment detail type">
          <button type="button" onClick={() => setKind("upi")} aria-pressed={kind === "upi"} className={`min-h-9 rounded-full text-sm font-bold ${kind === "upi" ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"}`}>UPI</button>
          <button type="button" onClick={() => setKind("card")} aria-pressed={kind === "card"} className={`min-h-9 rounded-full text-sm font-bold ${kind === "card" ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"}`}>Card</button>
        </div>
        {kind === "upi" ? (
          <div className="mt-3">
            <label htmlFor={`pay-upi-${profileId}`} className="text-sm font-semibold">Your UPI id</label>
            <input id={`pay-upi-${profileId}`} {...FIELDS.savePaymentMethod.upiId} value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="yourname@okhdfcbank" autoComplete="off" className={inputCls} />
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`pay-brand-${profileId}`} className="text-sm font-semibold">Card brand</label>
              <select id={`pay-brand-${profileId}`} value={cardBrand} onChange={(e) => setCardBrand(e.target.value)} className={inputCls}>
                {["Visa", "Mastercard", "RuPay", "American Express", "Maestro", "Other"].map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`pay-last4-${profileId}`} className="text-sm font-semibold">Last 4 digits</label>
              <input id={`pay-last4-${profileId}`} {...FIELDS.savePaymentMethod.cardLast4} inputMode="numeric" value={cardLast4} onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4242" autoComplete="off" className={inputCls} />
            </div>
          </div>
        )}
        <div className="mt-3">
          <label htmlFor={`pay-label-${profileId}`} className="text-sm font-semibold">Nickname (optional)</label>
          <input id={`pay-label-${profileId}`} {...FIELDS.savePaymentMethod.label} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="My everyday card" className={inputCls} />
        </div>
        <label className="mt-3 flex min-h-8 items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} className="h-4 w-4" />
          Make this my default way to pay
        </label>
        <button
          type="button"
          onClick={submitAdd}
          disabled={save.isPending}
          className="mt-3 min-h-11 w-full rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)] disabled:opacity-60"
        >
          {save.isPending ? "Saving…" : "Save payment detail"}
        </button>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--dim)]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>We store only your UPI id, or your card&apos;s brand and last 4 digits — never the full card number, expiry, or CVV. This is a demo marketplace, so no real payment is ever taken.</span>
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cart / checkout
// ---------------------------------------------------------------------------

function CartView({
  profileId,
  items,
  loading,
  onBrowse,
  onCheckedOut,
}: {
  profileId: number;
  items: CartItem[];
  loading: boolean;
  onBrowse: () => void;
  onCheckedOut: () => void;
}) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<"cart" | "address" | "payment" | "review">("cart");
  const [done, setDone] = useState<CheckoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Payment choice: a saved method id, "cod" (pay on delivery), or untouched
  // (undefined → the default saved method, else pay on delivery).
  const [payChoice, setPayChoice] = useState<number | "cod" | undefined>(undefined);
  const payMethodsQuery = useQuery({
    queryKey: ["paymentMethods", profileId],
    queryFn: () => api.listPaymentMethods({ profileId }),
  });
  const payMethods = payMethodsQuery.data?.methods ?? [];
  const effectivePay: number | "cod" =
    payChoice ?? payMethods.find((m) => m.isDefault)?.id ?? payMethods[0]?.id ?? "cod";
  const payMethodId = effectivePay === "cod" ? null : effectivePay;
  const payDisplay =
    effectivePay === "cod"
      ? "Pay on delivery"
      : (payMethods.find((m) => m.id === effectivePay)?.display ?? "Pay on delivery");

  // Delivery address form
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [saveAddress, setSaveAddress] = useState(true);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const prefilledRef = useRef(false);

  const addressesQuery = useQuery({
    queryKey: ["addresses", profileId],
    queryFn: () => api.listAddresses({ profileId }),
  });
  const savedAddresses = addressesQuery.data?.addresses ?? [];

  const fillAddress = (a: Address) => {
    setSelectedAddressId(a.id);
    setFullName(a.fullName);
    setPhone(a.phone);
    setLine1(a.line1);
    setLine2(a.line2);
    setCity(a.city);
    setState(a.state);
    setPinCode(a.pinCode);
  };

  // Pre-fill the newest saved address once, so returning readers skip typing.
  useEffect(() => {
    if (!prefilledRef.current && savedAddresses.length > 0) {
      prefilledRef.current = true;
      fillAddress(savedAddresses[0]!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedAddresses]);

  const deleteAddress = useMutation({
    mutationFn: (addressId: number) => api.deleteAddress({ profileId, addressId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["addresses", profileId] }),
    onError: (e) => setError(e.message),
  });

  const setQty = useMutation({
    mutationFn: (args: { cartItemId: number; qty: number }) =>
      api.setCartQty({ profileId, cartItemId: args.cartItemId, qty: args.qty }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["cart", profileId] }),
    onError: (e) => setError(e.message),
  });

  const pinValid = /^\d{6}$/.test(pinCode.trim());
  const cartSignature = items.map((i) => `${i.cartItemId}:${i.qty}:${i.format}`).join(",");
  const quoteQuery = useQuery({
    queryKey: ["shippingQuote", profileId, pinCode, cartSignature],
    queryFn: () => api.quoteShipping({ profileId, pinCode: pinCode.trim() }),
    enabled: step !== "cart" && pinValid && items.length > 0,
  });
  const quote = quoteQuery.data ?? null;

  const checkout = useMutation({
    mutationFn: () =>
      api.checkout({
        profileId,
        fullName: fullName.trim(),
        phone: phone.trim(),
        line1: line1.trim(),
        line2: line2.trim(),
        city: city.trim(),
        state: state.trim(),
        pinCode: pinCode.trim(),
        saveAddress,
        paymentMethodId: payMethodId,
      }),
    onSuccess: (r) => {
      setDone(r);
      queryClient.invalidateQueries({ queryKey: ["cart", profileId] });
      queryClient.invalidateQueries({ queryKey: ["orders", profileId] });
      queryClient.invalidateQueries({ queryKey: ["addresses", profileId] });
      queryClient.invalidateQueries({ queryKey: ["paymentMethods", profileId] });
      onCheckedOut();
    },
    onError: (e) => setError(e.message),
  });

  const subtotal = items.reduce((s, i) => s + i.unitPriceCents * i.qty, 0);
  const saved = items.reduce(
    (s, i) =>
      s +
      (i.format === "paperback" && i.listing.originalPriceCents
        ? (i.listing.originalPriceCents - i.listing.priceCents) * i.qty
        : i.format === "ebook"
          ? Math.max(0, i.listing.priceCents - ebookOf(i.listing)) * i.qty
          : 0),
    0,
  );
  const hasPaperback = items.some((i) => i.format === "paperback");
  const hasEbook = items.some((i) => i.format === "ebook");

  const validateAddress = (): boolean => {
    if (fullName.trim().length < 2) return setError("Whose door should the books knock on? Add the full name."), false;
    if (phone.replace(/\D/g, "").length < 10) return setError("Add a valid 10-digit mobile number — the delivery partner may call on arrival."), false;
    if (line1.trim().length < 4) return setError("Add your house / flat and street address."), false;
    if (city.trim().length < 2) return setError("Which city is home for these books?"), false;
    if (state.trim().length < 2) return setError("Add your state — it decides how far the books travel."), false;
    if (!pinValid) return setError("Enter a valid 6-digit Indian PIN code — the shipping charge depends on it."), false;
    return true;
  };

  if (done) {
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
            <PackageCheck className="h-8 w-8" />
          </span>
          <h2 className="font-display mt-4 text-3xl">Order #{done.orderId} placed!</h2>
          <p className="mt-2 text-[var(--dim)]">
            Your books are packing their tiny suitcases.
          </p>
        </div>
        <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-[var(--dim)]">Books subtotal</span>
            <span className="font-semibold">{money(done.subtotalCents)}</span>
          </div>
          <div className="mt-1.5 flex justify-between">
            <span className="text-[var(--dim)]">Shipping</span>
            <span className="font-semibold">{done.shippingCents > 0 ? money(done.shippingCents) : "FREE — e-books fly free"}</span>
          </div>
          <div className="mt-2 flex justify-between border-t border-[var(--border)] pt-2">
            <span className="font-display text-lg">Total paid</span>
            <span className="font-display text-lg">{money(done.totalCents)}</span>
          </div>
          <div className="mt-1.5 flex justify-between">
            <span className="text-[var(--dim)]">Payment</span>
            <span className="font-semibold">{done.paymentMethod}</span>
          </div>
          {done.swaps.length > 0 && (
            <div className="mt-3 rounded-xl bg-[var(--surface-alt)] px-3 py-2.5">
              <p className="font-semibold">🤖 Best-copy upgrade applied</p>
              {done.swaps.map((s, idx) => (
                <p key={idx} className="mt-0.5 text-[var(--dim)]">
                  “{s.title}” — we found a better copy from {s.sellerName} and saved you {money(s.savedCents)}.
                </p>
              ))}
            </div>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-[var(--dim)]">
            <Truck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Delivery to {done.shipCity} — {done.shipPin} via {done.partner}. Expected: {done.eta}.{" "}
              <a href={done.partnerUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline">
                Track or manage delivery on {done.partner}
              </a>
            </span>
          </p>
        </div>
        {done.ebookDeliveries.length > 0 && (
          <div className="mt-4 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-4 text-sm">
            <p className="font-display text-lg">📧 Bought from BookChor &amp; emailed to you</p>
            <p className="mt-1 text-[var(--dim)]">
              Transaction complete — we took the money you paid ({done.paymentMethod}), bought your e-book{done.ebookDeliveries.length === 1 ? "" : "s"} from <strong className="text-[var(--text)]">BookChor, the cheapest trusted site</strong>, and emailed {done.ebookDeliveries.length === 1 ? "it" : "them"} to <strong className="text-[var(--text)]">{done.buyerEmail || done.ebookDeliveries[0]?.email}</strong>. Check your inbox — and download the same PDF here anytime:
            </p>
            <ul className="mt-3 space-y-3">
              {done.ebookDeliveries.map((d, idx) => (
                <li key={idx}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-semibold">“{d.title}” <span className="font-normal text-[var(--dim)]">by {d.author}</span></span>
                    <button
                      type="button"
                      onClick={() => downloadEbookPdf(d, done.orderId, d.email || done.buyerEmail, { storeSite: d.storeSite, cheapestPriceCents: d.cheapestPriceCents, amountPaidCents: d.amountPaidCents, paymentMethod: done.paymentMethod })}
                      className="min-h-10 shrink-0 rounded-full bg-[var(--accent)] px-4 font-bold text-[var(--accent-ink)]"
                      aria-label={`Download PDF of ${d.title} sent to ${d.email || done.buyerEmail}`}
                    >
                      Download PDF
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    Bought from{" "}
                    <a href={d.storeUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline">
                      {d.storeSite}
                    </a>{" "}
                    for {money(d.cheapestPriceCents)} (cheapest site price) — you paid {money(d.amountPaidCents)} on our site, which is that price + {money(d.markupCents)}, the lower of 20% or ₹50. Emailed to {d.email || done.buyerEmail}.
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-[var(--dim)]">
              Delivered to the email on your Chapter &amp; Verse account. You can re-download every e-book PDF anytime from My Shelf → My Orders. Honest note: this demo marketplace takes no real payment, holds no BookChor account, and has no mail server connected — so the purchase is recorded against your transaction in-app, the BookChor link above opens that exact book, and the PDF for your email is generated in-app. Keep the download copy as your receipt.
            </p>
          </div>
        )}
        {done.externalOptions.length > 0 && (
          <div className="mt-4 rounded-2xl border border-[var(--amber)] bg-[var(--surface)] p-4 text-sm">
            <p className="flex items-center gap-1.5 font-display text-lg">
              <ShieldCheck className="h-5 w-5 text-[var(--amber)]" /> Same books, lined up at a trusted store
            </p>
            <p className="mt-1 text-[var(--dim)]">
              We matched every paperback in this order by its ISBN at trusted Indian bookstores, so you can have the order fulfilled by the store instead — delivered to the very same address: {done.shipCity} — {done.shipPin}. Our most-affordable trusted pick is marked below.
            </p>
            <div className="mt-3 space-y-2">
              {done.externalOptions.filter((o) => o.recommended).map((o, idx) => (
                <a
                  key={`rec-${idx}`}
                  href={o.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center gap-2 rounded-full bg-[var(--amber)] px-4 font-bold text-[#33230a]"
                  aria-label={`Order ${o.title} from ${o.site}, our recommended store`}
                >
                  <ExternalLink className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 truncate">Order “{o.title}” on {o.site} — our pick</span>
                </a>
              ))}
            </div>
            {done.externalOptions.some((o) => !o.recommended) && (
              <p className="mt-3 text-[var(--dim)]">Also available at:</p>
            )}
            <ul className="mt-1 space-y-1">
              {done.externalOptions.filter((o) => !o.recommended).map((o, idx) => (
                <li key={`alt-${idx}`}>
                  <a href={o.url} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline">
                    {o.site} — “{o.title}”
                  </a>{" "}
                  <span className="text-[var(--dim)]">({o.note})</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-[var(--dim)]">
              Chapter &amp; Verse can&apos;t place orders inside another store&apos;s account, so the store link opens that book ready to order there — use the same delivery address and you&apos;re done. Your marketplace order above stands either way, and no real payment is taken here.
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onBrowse}
          className="mt-6 min-h-11 w-full rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)]"
        >
          Keep browsing (dangerous, we know)
        </button>
      </div>
    );
  }

  if (loading) return <p className="py-16 text-center text-[var(--dim)]">Counting your books…</p>;

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <ShoppingBasket className="mx-auto h-12 w-12 text-[var(--dim)]" />
        <h2 className="font-display mt-3 text-3xl">Your haul is tragically empty</h2>
        <p className="mt-2 text-[var(--dim)]">
          Zero books. A shelf with nothing on it is just… furniture.
        </p>
        <button
          type="button"
          onClick={onBrowse}
          className="mt-6 min-h-11 rounded-full bg-[var(--accent)] px-6 font-bold text-[var(--accent-ink)]"
        >
          Fix this tragedy
        </button>
      </div>
    );
  }

  const inputCls = "mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]";

  return (
    <div className="mx-auto max-w-2xl pt-6">
      <h2 className="font-display text-3xl">Your Book Haul — Cart</h2>
      {/* Steps */}
      <ol className="mt-3 flex items-center gap-1.5 text-xs font-bold sm:text-sm" aria-label="Checkout steps">
        {(
          [
            { key: "cart", label: "1 · Haul" },
            { key: "address", label: "2 · Address & shipping" },
            { key: "payment", label: "3 · Payment" },
            { key: "review", label: "4 · Review & order" },
          ] as const
        ).map((s) => (
          <li
            key={s.key}
            aria-current={step === s.key ? "step" : undefined}
            className={`rounded-full px-3 py-1.5 ${step === s.key ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--surface-alt)] text-[var(--dim)]"}`}
          >
            {s.label}
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-[var(--surface-alt)] px-4 py-3 text-sm font-semibold text-[var(--coral)]">
          {error}
        </p>
      )}

      {step === "cart" && (
        <>
          <p className="mt-2 text-[var(--dim)]">After you pay, e-books are bought from BookChor — the cheapest trusted site — with the money from your transaction, and emailed to you as PDFs. Paperbacks travel by Delhivery — you&apos;ll add your address next and see the exact shipping charge before paying.</p>
          <ul className="mt-4 space-y-3">
            {items.map((item) => (
              <li
                key={item.cartItemId}
                className="flex gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3"
              >
                <div className="w-12 shrink-0">
                  <BookCover listing={item.listing} size="sm" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display truncate">{item.listing.title}</p>
                  <p className="truncate text-sm text-[var(--dim)]">
                    {item.listing.author} · {item.listing.sellerName}
                  </p>
                  <p className="mt-0.5"><span className="rounded-full bg-[var(--surface-alt)] px-2 py-0.5 text-[11px] font-bold">{item.format === "ebook" ? "📱 E-book — PDF to your email" : "📕 Paperback"}</span></p>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Remove one copy of ${item.listing.title}`}
                      onClick={() => setQty.mutate({ cartItemId: item.cartItemId, qty: item.qty - 1 })}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-6 text-center font-bold" aria-label={`Quantity ${item.qty}`}>
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      aria-label={`Add one more copy of ${item.listing.title}`}
                      onClick={() => setQty.mutate({ cartItemId: item.cartItemId, qty: item.qty + 1 })}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.listing.title} from haul`}
                      onClick={() => setQty.mutate({ cartItemId: item.cartItemId, qty: 0 })}
                      className="ml-1 flex h-9 w-9 items-center justify-center rounded-full text-[var(--coral)] hover:bg-[var(--surface-alt)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display text-lg">{money(item.unitPriceCents * item.qty)}</p>
                  {item.qty > 1 && (
                    <p className="text-xs text-[var(--dim)]">{money(item.unitPriceCents)} each</p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex justify-between text-sm">
              <span className="text-[var(--dim)]">Subtotal</span>
              <span className="font-semibold">{money(subtotal)}</span>
            </div>
            <div className="mt-1.5 flex justify-between text-sm">
              <span className="text-[var(--dim)]">Shipping</span>
              <span className="font-semibold">{hasPaperback ? "Calculated from your PIN code in the next step" : "FREE — e-books only"}</span>
            </div>
            {saved > 0 && (
              <div className="mt-1.5 flex justify-between text-sm font-semibold text-[var(--coral)]">
                <span>You saved vs. list prices</span>
                <span>{money(saved)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => { setError(null); setStep("address"); }}
              className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)]"
            >
              <Truck className="h-5 w-5" /> Continue to delivery address
            </button>
            <p className="mt-2 text-center text-xs text-[var(--dim)]">
              Nothing is charged yet — you&apos;ll see books + shipping in full and confirm before the order is placed.
            </p>
          </div>
        </>
      )}

      {step === "address" && (
        <div className="mt-4">
          <h3 className="font-display text-xl">Where should the books go?</h3>
          {savedAddresses.length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-sm font-semibold">Saved addresses</p>
              {savedAddresses.map((a) => (
                <div key={a.id} className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => fillAddress(a)}
                    aria-pressed={selectedAddressId === a.id}
                    aria-label={`Use saved address for ${a.fullName}, ${a.city} ${a.pinCode}`}
                    className={`min-h-11 flex-1 rounded-xl border px-3 py-2 text-left text-sm ${selectedAddressId === a.id ? "border-[var(--accent)] bg-[var(--surface)] font-semibold" : "border-[var(--border)] bg-[var(--surface)]"}`}
                  >
                    {a.fullName} — {a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} — {a.pinCode}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteAddress.mutate(a.id)}
                    aria-label={`Delete saved address for ${a.fullName}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--coral)] hover:bg-[var(--surface-alt)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              if (validateAddress()) setStep("payment");
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="co-name" className="text-sm font-semibold">Full name</label>
                <input id="co-name" {...FIELDS.checkout.fullName} value={fullName} onChange={(e) => { setFullName(e.target.value); setSelectedAddressId(null); }} placeholder="Priya Sharma" autoComplete="name" className={inputCls} />
              </div>
              <div>
                <label htmlFor="co-phone" className="text-sm font-semibold">Mobile number</label>
                <input id="co-phone" {...FIELDS.checkout.phone} type="tel" inputMode="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setSelectedAddressId(null); }} placeholder="98765 43210" autoComplete="tel" className={inputCls} />
              </div>
            </div>
            <div>
              <label htmlFor="co-line1" className="text-sm font-semibold">Address — house / flat, street</label>
              <input id="co-line1" {...FIELDS.checkout.line1} value={line1} onChange={(e) => { setLine1(e.target.value); setSelectedAddressId(null); }} placeholder="Flat 4B, Rose Apartments, MG Road" autoComplete="street-address" className={inputCls} />
            </div>
            <div>
              <label htmlFor="co-line2" className="text-sm font-semibold">Landmark / area (optional)</label>
              <input id="co-line2" {...FIELDS.checkout.line2} value={line2} onChange={(e) => { setLine2(e.target.value); setSelectedAddressId(null); }} placeholder="Near City Library" className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="co-city" className="text-sm font-semibold">City</label>
                <input id="co-city" {...FIELDS.checkout.city} value={city} onChange={(e) => { setCity(e.target.value); setSelectedAddressId(null); }} placeholder="Bengaluru" autoComplete="address-level2" className={inputCls} />
              </div>
              <div>
                <label htmlFor="co-state" className="text-sm font-semibold">State</label>
                <input id="co-state" {...FIELDS.checkout.state} value={state} onChange={(e) => { setState(e.target.value); setSelectedAddressId(null); }} placeholder="Karnataka" autoComplete="address-level1" className={inputCls} />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label htmlFor="co-pin" className="text-sm font-semibold">PIN code</label>
                <input id="co-pin" {...FIELDS.checkout.pinCode} inputMode="numeric" value={pinCode} onChange={(e) => { setPinCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setSelectedAddressId(null); }} placeholder="560001" autoComplete="postal-code" className={inputCls} />
              </div>
            </div>
            <label className="flex min-h-8 items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} className="h-4 w-4" />
              Save this address for my next book emergency
            </label>

            {/* Live shipping quote — the buyer sees the full charge before paying */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4" aria-live="polite">
              <p className="flex items-center gap-1.5 font-display text-lg">
                <Truck className="h-5 w-5" /> Shipping to {pinValid ? pinCode : "…"}
              </p>
              {!hasPaperback ? (
                <p className="mt-1 text-sm text-[var(--dim)]">E-books only — no shipping, no waiting, the PDFs are delivered to your email. Shipping total: <strong className="text-[var(--text)]">₹0</strong></p>
              ) : !pinValid ? (
                <p className="mt-1 text-sm text-[var(--dim)]">Type your 6-digit PIN code and we&apos;ll check the exact Delhivery shipping charge for your area before you pay anything.</p>
              ) : quoteQuery.isPending ? (
                <p className="mt-1 text-sm text-[var(--dim)]">Checking shipping charges for PIN {pinCode}…</p>
              ) : quoteQuery.isError ? (
                <p className="mt-1 text-sm font-semibold text-[var(--coral)]">Couldn&apos;t fetch the shipping charge — check the PIN code and try again.</p>
              ) : quote ? (
                <div className="mt-2 space-y-1.5 text-sm">
                  <div className="flex justify-between"><span className="text-[var(--dim)]">Books subtotal</span><span className="font-semibold">{money(quote.subtotalCents)}</span></div>
                  <div className="flex justify-between font-bold"><span>Shipping total</span><span>{money(quote.shippingCents)}</span></div>
                  <div className="flex justify-between border-t border-[var(--border)] pt-2">
                    <span className="font-display text-lg">You pay</span>
                    <span className="font-display text-lg">{money(quote.totalCents)}</span>
                  </div>
                  <p className="text-xs text-[var(--dim)]">Delivered by {quote.partner} · expected in {quote.eta}. At checkout we also re-check every book and automatically pick the best available copy from any seller.</p>
                </div>
              ) : null}
            </div>

            <div className="flex gap-2">
              <button type="button" onClick={() => setStep("cart")} className="min-h-12 rounded-full border border-[var(--border)] px-5 font-semibold">Back to haul</button>
              <button type="submit" className="min-h-12 flex-1 rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)]">
                Continue to payment
              </button>
            </div>
          </form>
        </div>
      )}

      {step === "payment" && (
        <div className="mt-4">
          <h3 className="font-display text-xl">How would you like to pay?</h3>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Pick a saved payment detail, add a new one, or pay when the books arrive. We only ever store a UPI id or a card&apos;s brand and last 4 digits — never a full card number.
          </p>
          <button
            type="button"
            onClick={() => setPayChoice("cod")}
            aria-pressed={effectivePay === "cod"}
            aria-label="Pay on delivery"
            className={`mt-3 flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm ${effectivePay === "cod" ? "border-[var(--accent)] bg-[var(--surface)] font-semibold" : "border-[var(--border)] bg-[var(--surface)]"}`}
          >
            <Landmark className="h-5 w-5 shrink-0" />
            <span>
              Pay on delivery
              <span className="block text-xs font-normal text-[var(--dim)]">Cash or UPI when the books knock on your door</span>
            </span>
            {effectivePay === "cod" && <Check className="ml-auto h-5 w-5 shrink-0 text-[var(--accent)]" />}
          </button>
          <PaymentDetails
            profileId={profileId}
            selectable
            selectedId={effectivePay === "cod" ? null : effectivePay}
            onSelect={(id) => setPayChoice(id ?? undefined)}
          />
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => setStep("address")} className="min-h-12 rounded-full border border-[var(--border)] px-5 font-semibold">Back to address</button>
            <button
              type="button"
              onClick={() => { setError(null); setStep("review"); }}
              className="min-h-12 flex-1 rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)]"
            >
              Review order — see the full total
            </button>
          </div>
        </div>
      )}

      {step === "review" && (
        <div className="mt-4">
          <h3 className="font-display text-xl">One last look before the books leave</h3>
          <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="flex items-center gap-1.5 font-semibold"><MapPin className="h-4 w-4" /> Deliver to</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {fullName} · {phone}<br />
              {line1}{line2 ? `, ${line2}` : ""}<br />
              {city}, {state} — {pinCode}
            </p>
            <button type="button" onClick={() => setStep("address")} className="mt-2 text-sm font-semibold text-[var(--accent)] underline">Change address</button>
          </div>
          <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="flex items-center gap-1.5 font-semibold"><CreditCard className="h-4 w-4" /> Paying with</p>
            <p className="mt-1 text-sm text-[var(--dim)]">{payDisplay}</p>
            <button type="button" onClick={() => setStep("payment")} className="mt-2 text-sm font-semibold text-[var(--accent)] underline">Change payment</button>
          </div>
          <ul className="mt-3 space-y-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
            {items.map((item) => (
              <li key={item.cartItemId} className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate">{item.listing.title} <span className="text-[var(--dim)]">× {item.qty} · {item.format === "ebook" ? "📱 E-book" : "📕 Paperback"}</span></span>
                <span className="shrink-0 font-semibold">{money(item.unitPriceCents * item.qty)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm" aria-live="polite">
            {quoteQuery.isPending ? (
              <p className="text-[var(--dim)]">Re-checking the shipping charge for PIN {pinCode}…</p>
            ) : quote ? (
              <>
                <div className="flex justify-between"><span className="text-[var(--dim)]">Books subtotal</span><span className="font-semibold">{money(quote.subtotalCents)}</span></div>
                <div className="mt-1.5 flex justify-between font-bold"><span>Shipping total</span><span>{money(quote.shippingCents)}</span></div>
                <div className="mt-2.5 flex justify-between border-t border-[var(--border)] pt-2.5">
                  <span className="font-display text-xl">Total to pay</span>
                  <span className="font-display text-xl">{money(quote.totalCents)}</span>
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--dim)]">
                  <Truck className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Delivery by {quote.partner}, expected in {quote.eta}. When you confirm, we automatically search all sellers once more and order the best available copy of each book — if a cheaper copy turns up, you pay the lower price and we&apos;ll tell you.</span>
                </p>
                {hasPaperback && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs text-[var(--dim)]">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>We&apos;ll also line the same paperbacks up at trusted stores (BookChor, Amazon India, Flipkart), matched by ISBN and deliverable to this same address, with the most affordable trusted pick flagged on the next screen.</span>
                  </p>
                )}
                {hasEbook && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs text-[var(--dim)]">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>For your e-book{items.filter((i) => i.format === "ebook").length === 1 ? "" : "s"}: the moment this transaction completes, we take the money you paid, buy each e-book from BookChor — the cheapest trusted site — at its cheapest site price, and email it to your account email. You&apos;ll see the BookChor price, our markup (the lower of 20% or ₹50), and the store link on the next screen.</span>
                  </p>
                )}
              </>
            ) : (
              <p className="font-semibold text-[var(--coral)]">The shipping quote went missing — go back a step and check your PIN code.</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => { setError(null); checkout.mutate(); }}
            disabled={checkout.isPending || !quote}
            className="mt-4 min-h-12 w-full rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)] disabled:opacity-60"
          >
            {checkout.isPending ? "Placing your order…" : quote ? `Confirm & place order — ${money(quote.totalCents)}` : "Confirm & place order"}
          </button>
          <p className="mt-2 text-center text-xs text-[var(--dim)]">
            This is a demo marketplace: no real payment is taken. Paperbacks are delivered by {quote?.partner ?? "Delhivery"} at the shipping charge shown above.
          </p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sell
// ---------------------------------------------------------------------------

function SellView({
  profile,
  onSignUp,
  onListed,
}: {
  profile: Profile | null;
  onSignUp: () => void;
  onListed: () => void;
}) {
  const queryClient = useQueryClient();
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

  const create = useMutation({
    mutationFn: () =>
      api.createListing({
        profileId: profile?.id ?? 0,
        title: title.trim(),
        author: author.trim(),
        genre,
        year: year.trim() ? Number(year) : null,
        blurb: blurb.trim(),
        priceCents: Math.round(Number(price) * 100),
        condition,
        conditionNote: conditionNote.trim(),
        stock,
        palette,
        isbn: isbn.trim(),
        publisher: publisher.trim(),
        pages: pages.trim() ? Number(pages) : null,
        language: language.trim() || "English",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      queryClient.invalidateQueries({ queryKey: ["myListings", profile?.id] });
      onListed();
    },
    onError: (e) => setFormError(e.message),
  });

  if (!profile) {
    return <SignInPrompt onSignUp={onSignUp} what="your bookshop" />;
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) return setFormError("Every great book needs a title. Even the weird ones.");
    if (!author.trim()) return setFormError("Who wrote it? 'A mysterious stranger' doesn't count.");
    const priceNum = Number(price);
    if (!price || Number.isNaN(priceNum) || priceNum < 10) {
      return setFormError("Price must be at least ₹10 — we're generous, not a charity. (Okay, a little charity.)");
    }
    if (year.trim() && (Number.isNaN(Number(year)) || Number(year) < 1000 || Number(year) > 2100)) {
      return setFormError("That publication year looks suspicious. Time travel isn't a genre. Yet.");
    }
    create.mutate();
  };

  const previewListing = {
    title: title.trim() || "Your Future Bestseller",
    author: author.trim() || "You, Probably",
    palette,
  };

  return (
    <div className="mx-auto max-w-2xl pt-6">
      <h2 className="font-display text-3xl">Sell a book, fund your next book</h2>
      <p className="mt-1 text-[var(--dim)]">
        Listing as <strong className="text-[var(--text)]">{profile.shopName}</strong>. One
        reader's shelf-clearing is another reader's treasure hunt.
      </p>

      <form onSubmit={submit} className="mt-5 space-y-4">
        <div className="flex gap-4">
          <div className="w-24 shrink-0 sm:w-28">
            <BookCover listing={previewListing} />
            <p className="mt-1.5 text-center text-xs text-[var(--dim)]">Live cover preview</p>
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <label htmlFor="sell-title" className="text-sm font-semibold">Title</label>
              <input
                id="sell-title"
                {...FIELDS.createListing.title}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="The Left Hand of Darkness"
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label htmlFor="sell-author" className="text-sm font-semibold">Author</label>
              <input
                id="sell-author"
                {...FIELDS.createListing.author}
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Ursula K. Le Guin"
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="sell-genre" className="text-sm font-semibold">Genre</label>
            <select
              id="sell-genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
            >
              {GENRES.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sell-year" className="text-sm font-semibold">Year published (optional)</label>
            <input
              id="sell-year"
              {...FIELDS.createListing.year}
              type="number"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="1969"
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label htmlFor="sell-price" className="text-sm font-semibold">Your price (₹)</label>
            <input
              id="sell-price"
              type="number"
              min={10}
              step={1}
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="499"
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label htmlFor="sell-stock" className="text-sm font-semibold">Copies you have</label>
            <input
              id="sell-stock"
              {...FIELDS.createListing.stock}
              type="number"
              value={stock}
              onChange={(e) => setStock(Number(e.target.value))}
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="sell-condition" className="text-sm font-semibold">Condition — be honest, karma is real</label>
          <select
            id="sell-condition"
            value={condition}
            onChange={(e) => setCondition(e.target.value as (typeof CONDITIONS)[number])}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
          >
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sell-note" className="text-sm font-semibold">Condition note (optional, honesty + humor encouraged)</label>
          <input
            id="sell-note"
            {...FIELDS.createListing.conditionNote}
            value={conditionNote}
            onChange={(e) => setConditionNote(e.target.value)}
            placeholder="Dog-eared page 42. The dog has great taste."
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
          />
        </div>
        <div>
          <label htmlFor="sell-blurb" className="text-sm font-semibold">What's it about? (optional)</label>
          <textarea
            id="sell-blurb"
            {...FIELDS.createListing.blurb}
            value={blurb}
            onChange={(e) => setBlurb(e.target.value)}
            rows={3}
            placeholder="A short, spoiler-free pitch. Sell the sizzle, not the ending."
            className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="sell-isbn" className="text-sm font-semibold">ISBN-13 (optional)</label>
            <input id="sell-isbn" {...FIELDS.createListing.isbn} value={isbn} onChange={(e) => setIsbn(e.target.value)} placeholder="978..." className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]" />
          </div>
          <div>
            <label htmlFor="sell-publisher" className="text-sm font-semibold">Publisher (optional)</label>
            <input id="sell-publisher" {...FIELDS.createListing.publisher} value={publisher} onChange={(e) => setPublisher(e.target.value)} placeholder="Penguin Books" className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]" />
          </div>
          <div>
            <label htmlFor="sell-pages" className="text-sm font-semibold">Pages (optional)</label>
            <input id="sell-pages" {...FIELDS.createListing.pages} type="number" value={pages} onChange={(e) => setPages(e.target.value)} placeholder="320" className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]" />
          </div>
          <div>
            <label htmlFor="sell-language" className="text-sm font-semibold">Language</label>
            <input id="sell-language" {...FIELDS.createListing.language} value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]" />
          </div>
        </div>
        <p className="rounded-xl bg-[var(--surface-alt)] px-4 py-3 text-sm text-[var(--dim)]">💡 Fair pricing guide: our site prices every book just above BookChor — the cheapest trusted site — by the lower of 20% or ₹50. Your e-book version is added automatically on the same rule{price && !Number.isNaN(Number(price)) && Number(price) > 0 ? ` — that's ${money(ebookPrice(Math.round(Number(price) * 100)))} for this book (BookChor e-book price ${money(Math.floor(Math.round(Number(price) * 100) / 4))} + ${money(ebookExtra(Math.round(Number(price) * 100)))} markup)` : ""}. After a sale, the buyer&apos;s payment buys the e-book from BookChor and the PDF is emailed to the buyer.</p>
        <div>
          <p className="text-sm font-semibold" id="palette-label">Cover color</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="palette-label">
            {Object.entries(PALETTES).map(([key, p]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPalette(key)}
                aria-pressed={palette === key}
                aria-label={`Cover color ${p.label}`}
                className={`flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${
                  palette === key
                    ? "border-[var(--text)] bg-[var(--surface)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <span className="h-4 w-4 rounded-full" style={{ backgroundColor: p.bg }} />
                {p.label}
                {palette === key && <Check className="h-4 w-4" />}
              </button>
            ))}
          </div>
        </div>

        {formError && (
          <p role="alert" className="rounded-xl bg-[var(--surface-alt)] px-4 py-3 text-sm font-semibold text-[var(--coral)]">
            {formError}
          </p>
        )}
        <button
          type="submit"
          disabled={create.isPending}
          className="min-h-12 w-full rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)] disabled:opacity-60"
        >
          {create.isPending ? "Putting it on the shelf…" : "Put it on the shelf"}
        </button>
        <p className="text-center text-xs text-[var(--dim)]">
          Pricing tip: check what similar books go for above. Undercutting politely is a time-honored tradition.
        </p>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Account / My Shelf
// ---------------------------------------------------------------------------

function AccountView({
  profile,
  wishlistListings,
  onSignOut,
  onOpen,
  onAdd,
  onWish,
}: {
  profile: Profile;
  wishlistListings: Listing[];
  onSignOut: () => void;
  onOpen: (l: Listing) => void;
  onAdd: (l: Listing, format?: Format) => void;
  onWish: (l: Listing) => void;
}) {
  const queryClient = useQueryClient();
  const ordersQuery = useQuery({
    queryKey: ["orders", profile.id],
    queryFn: () => api.listOrders({ profileId: profile.id }),
  });
  const myQuery = useQuery({
    queryKey: ["myListings", profile.id],
    queryFn: () => api.listMyListings({ profileId: profile.id }),
  });
  const orders = ordersQuery.data?.orders ?? [];
  const myListings = myQuery.data?.listings ?? [];
  const booksBought = orders.reduce((s, o) => s + o.itemCount, 0);
  const spent = orders.reduce((s, o) => s + o.totalCents, 0);
  const [tab, setTab] = useState<"orders" | "listings" | "wishlist" | "payment">("orders");

  return (
    <div className="mx-auto max-w-3xl pt-6">
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl">{profile.name}</h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-[var(--dim)]">
              <Store className="h-4 w-4" /> {profile.shopName}
            </p>
            <p className="text-sm text-[var(--dim)]">{profile.email}</p>
            {profile.favoriteGenre && (
              <p className="mt-1 text-sm text-[var(--dim)]">
                Weakness: {profile.favoriteGenre} books
              </p>
            )}
            {profile.bio && <p className="mt-2 italic">“{profile.bio}”</p>}
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-9 shrink-0 rounded-full border border-[var(--border)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-alt)]"
          >
            Sign out
          </button>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <div className="rounded-2xl bg-[var(--surface-alt)] p-3">
            <p className="font-display text-2xl">{booksBought}</p>
            <p className="text-xs text-[var(--dim)]">books adopted</p>
          </div>
          <div className="rounded-2xl bg-[var(--surface-alt)] p-3">
            <p className="font-display text-2xl">{money(spent)}</p>
            <p className="text-xs text-[var(--dim)]">invested in joy</p>
          </div>
          <div className="rounded-2xl bg-[var(--surface-alt)] p-3">
            <p className="font-display text-2xl">{myListings.filter((l) => l.status === "active").length}</p>
            <p className="text-xs text-[var(--dim)]">books you're selling</p>
          </div>
        </div>
      </div>

      <div className="mt-5 flex gap-1" role="tablist" aria-label="My shelf sections">
        {(
          [
            { key: "orders", label: `My Orders (${orders.length})` },
            { key: "listings", label: `My Listings (${myListings.length})` },
            { key: "wishlist", label: `Wishlist (${wishlistListings.length})` },
            { key: "payment", label: "Payment details" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`min-h-10 rounded-full px-3.5 text-sm font-semibold ${
              tab === t.key
                ? "bg-[var(--text)] text-[var(--bg)]"
                : "text-[var(--dim)] hover:bg-[var(--surface-alt)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "orders" &&
        (orders.length === 0 ? (
          <EmptyNote
            title="No orders yet"
            body="Your reading history is a blank page. Terrifying. Exciting. Fix it from the shop."
          />
        ) : (
          <>
            {orders.some((o) => o.items.some((i) => i.format === "ebook")) && (
              <div className="mt-4 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-4">
                <h3 className="font-display text-xl">📧 My E-book Library — bought from BookChor, PDFs sent to {profile.email}</h3>
                <p className="mt-1 text-sm text-[var(--dim)]">After each transaction, the money you paid bought these e-books from BookChor — the cheapest trusted site — and the PDF was emailed to your account ({profile.email}). Re-download any of them here:</p>
                <ul className="mt-3 space-y-3">
                  {orders.flatMap((o) => o.items.filter((i) => i.format === "ebook").map((i, idx) => ({ orderId: o.id, item: i, key: `${o.id}-${idx}` }))).map(({ orderId, item, key }) => (
                    <li key={key} className="text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-semibold">“{item.title}” <span className="font-normal text-[var(--dim)]">by {item.author} · Order #{orderId} · PDF sent to {profile.email}</span></span>
                        <button type="button" onClick={() => downloadEbookPdf(item, orderId, profile.email, { storeSite: item.ebookStoreSite || "BookChor", cheapestPriceCents: item.ebookCheapestPriceCents, amountPaidCents: item.priceCents * item.qty })} className="min-h-10 shrink-0 rounded-full bg-[var(--accent)] px-4 font-bold text-[var(--accent-ink)]" aria-label={`Download PDF of ${item.title} sent to ${profile.email}`}>Download PDF</button>
                      </div>
                      {item.ebookStoreSite && (
                        <p className="mt-0.5 text-xs text-[var(--dim)]">
                          Bought from{" "}
                          <a href={item.ebookStoreUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline">{item.ebookStoreSite}</a>{" "}
                          for {money(item.ebookCheapestPriceCents)} (cheapest site price) — you paid {money(item.priceCents * item.qty)} on our site (+{money(item.ebookMarkupCents)}, the lower of 20% or ₹50)
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ul className="mt-4 space-y-3">
              {orders.map((o) => (
                <OrderCard key={o.id} order={o} email={profile.email} />
              ))}
            </ul>
          </>
        ))}

      {tab === "listings" &&
        (myListings.length === 0 ? (
          <EmptyNote
            title="Nothing on your shelf yet"
            body="Got a book gathering dust? Give it a second act — list it from the Sell tab."
          />
        ) : (
          <ul className="mt-4 space-y-3">
            {myListings.map((l) => (
              <MyListingRow
                key={l.id}
                listing={l}
                profileId={profile.id}
                onChanged={() => {
                  queryClient.invalidateQueries({ queryKey: ["myListings", profile.id] });
                  queryClient.invalidateQueries({ queryKey: ["listings"] });
                }}
              />
            ))}
          </ul>
        ))}

      {tab === "payment" && (
        <div className="mt-4">
          <h3 className="font-display text-xl">Your payment details</h3>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Saved here, picked automatically at checkout. Only a UPI id or a card&apos;s brand and last 4 digits are kept — never a full card number.
          </p>
          <PaymentDetails profileId={profile.id} />
        </div>
      )}

      {tab === "wishlist" &&
        (wishlistListings.length === 0 ? (
          <EmptyNote
            title="Wishlist's empty"
            body="Tap the little heart on any book to keep it here, judging you gently until you buy it."
          />
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
            {wishlistListings.map((l) => (
              <ListingCard
                key={l.id}
                listing={l}
                wished
                isOwn={l.sellerId === profile.id}
                onOpen={() => onOpen(l)}
                onAdd={(f) => onAdd(l, f)}
                onWish={() => onWish(l)}
              />
            ))}
          </div>
        ))}
    </div>
  );
}

function EmptyNote({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed border-[var(--border)] p-6 text-center">
      <p className="font-display text-xl">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">{body}</p>
    </div>
  );
}

function OrderCard({ order, email = "" }: { order: Order; email?: string }) {
  const date = new Date(order.createdAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return (
    <li className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-display text-lg">Order #{order.id}</p>
        <p className="text-sm text-[var(--dim)]">{date}</p>
      </div>
      <ul className="mt-2 space-y-1.5">
        {order.items.map((i, idx) => (
          <li key={idx} className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">
              {i.title} <span className="text-[var(--dim)]">× {i.qty} · {i.format === "ebook" ? "📱 E-book" : "📕 Paperback"}</span>
            </span>
            <span className="shrink-0 font-semibold">{money(i.priceCents * i.qty)}</span>
            {i.format === "ebook" && email && (
              <button type="button" onClick={() => downloadEbookPdf(i, order.id, email, { storeSite: i.ebookStoreSite || "BookChor", cheapestPriceCents: i.ebookCheapestPriceCents, amountPaidCents: i.priceCents * i.qty, paymentMethod: order.paymentMethod })} className="min-h-8 shrink-0 rounded-full border border-[var(--border)] px-3 text-xs font-bold" aria-label={`Download PDF of ${i.title} sent to ${email}`}>PDF ↓</button>
            )}
          </li>
        ))}
      </ul>
      {email && order.items.some((i) => i.format === "ebook") && (
        <p className="mt-1.5 text-xs text-[var(--dim)]">📧 E-book PDF{order.items.filter((i) => i.format === "ebook").length === 1 ? "" : "s"} sent to {email} — bought from BookChor, the cheapest trusted site, with the money from this transaction</p>
      )}
      {order.items.filter((i) => i.format === "ebook" && i.ebookStoreSite).map((i, idx) => (
        <p key={`eb-${idx}`} className="mt-1 text-xs">
          <a href={i.ebookStoreUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline">
            “{i.title}” at {i.ebookStoreSite}
          </a>{" "}
          <span className="text-[var(--dim)]">— bought for {money(i.ebookCheapestPriceCents)} (cheapest site price); you paid {money(i.priceCents * i.qty)} here (+{money(i.ebookMarkupCents)}, the lower of 20% or ₹50)</span>
        </p>
      ))}
      {order.shippingCents > 0 && (
        <div className="mt-1.5 flex justify-between text-sm">
          <span className="text-[var(--dim)]">Shipping</span>
          <span className="font-semibold">{money(order.shippingCents)}</span>
        </div>
      )}
      <div className="mt-2 flex justify-between border-t border-[var(--border)] pt-2 text-sm">
        <span className="text-[var(--dim)]">
          {order.itemCount} {order.itemCount === 1 ? "book" : "books"} · status: en route to your heart
        </span>
        <span className="font-display text-base">{money(order.totalCents)}</span>
      </div>
      {order.shipPin && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-[var(--dim)]">
          <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Deliver to {order.shipName}, {order.shipCity}, {order.shipState} — {order.shipPin}
            {order.deliveryPartner ? ` · via ${order.deliveryPartner}` : ""}
            {order.deliveryEta ? ` · expected ${order.deliveryEta}` : ""}
          </span>
        </p>
      )}
      {order.paymentMethod && (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[var(--dim)]">
          <CreditCard className="h-3.5 w-3.5 shrink-0" /> Paid with {order.paymentMethod}
        </p>
      )}
      {order.externalSite && order.externalUrl && (
        <p className="mt-1.5 text-xs">
          <a href={order.externalUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)] underline">
            Order the same books at {order.externalSite}
          </a>{" "}
          <span className="text-[var(--dim)]">— our most affordable trusted pick, deliverable to this same address</span>
        </p>
      )}
    </li>
  );
}

function MyListingRow({
  listing,
  profileId,
  onChanged,
}: {
  listing: Listing;
  profileId: number;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [price, setPrice] = useState((listing.priceCents / 100).toFixed(2));
  const [stock, setStock] = useState(listing.stock);
  const [condition, setCondition] = useState<string>(listing.condition);
  const [error, setError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: () =>
      api.updateListing({
        profileId,
        listingId: listing.id,
        priceCents: Math.round(Number(price) * 100),
        stock,
        condition: condition as (typeof CONDITIONS)[number],
      }),
    onSuccess: () => {
      setEditing(false);
      onChanged();
    },
    onError: (e) => setError(e.message),
  });

  const remove = useMutation({
    mutationFn: () => api.removeListing({ profileId, listingId: listing.id }),
    onSuccess: onChanged,
    onError: (e) => setError(e.message),
  });

  return (
    <li className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
      <div className="flex gap-3">
        <div className="w-12 shrink-0">
          <BookCover listing={listing} size="sm" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display truncate">{listing.title}</p>
          <p className="truncate text-sm text-[var(--dim)]">{listing.author}</p>
          <p className="mt-0.5 text-sm">
            <strong>{money(listing.priceCents)}</strong>
            <span className="text-[var(--dim)]">
              {" "}· {listing.stock} in stock · {listing.condition}
            </span>
            {listing.status === "sold_out" && (
              <span className="ml-2 rounded-full bg-[var(--coral)] px-2 py-0.5 text-[11px] font-bold text-white">
                Sold out
              </span>
            )}
          </p>
        </div>
        {!editing && (
          <div className="flex shrink-0 flex-col gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPrice((listing.priceCents / 100).toFixed(2));
                setStock(listing.stock);
                setCondition(listing.condition);
                setEditing(true);
              }}
              aria-label={`Edit listing ${listing.title}`}
              className="flex min-h-9 items-center gap-1 rounded-full border border-[var(--border)] px-3 text-sm font-semibold"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
            {confirmingRemove ? (
              <button
                type="button"
                onClick={() => remove.mutate()}
                aria-label={`Confirm removing ${listing.title}`}
                className="flex min-h-9 items-center gap-1 rounded-full bg-[var(--coral)] px-3 text-sm font-bold text-white"
              >
                <Trash2 className="h-3.5 w-3.5" /> Really remove?
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingRemove(true)}
                aria-label={`Remove listing ${listing.title}`}
                className="flex min-h-9 items-center gap-1 rounded-full px-3 text-sm font-semibold text-[var(--coral)]"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            )}
          </div>
        )}
      </div>
      {editing && (
        <div className="mt-3 border-t border-[var(--border)] pt-3">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor={`edit-price-${listing.id}`} className="text-xs font-semibold">Price (₹)</label>
              <input
                id={`edit-price-${listing.id}`}
                type="number"
                min={10}
                step={1}
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label htmlFor={`edit-stock-${listing.id}`} className="text-xs font-semibold">Stock</label>
              <input
                id={`edit-stock-${listing.id}`}
                {...FIELDS.updateListing.stock}
                type="number"
                value={stock}
                onChange={(e) => setStock(Number(e.target.value))}
                className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label htmlFor={`edit-cond-${listing.id}`} className="text-xs font-semibold">Condition</label>
              <select
                id={`edit-cond-${listing.id}`}
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 outline-none focus:border-[var(--accent)]"
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-[var(--coral)]">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                const n = Number(price);
                if (!price || Number.isNaN(n) || n < 10) {
                  setError("Price must be at least ₹10.");
                  return;
                }
                setError(null);
                update.mutate();
              }}
              disabled={update.isPending}
              className="min-h-10 flex-1 rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)] disabled:opacity-60"
            >
              Save changes
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="min-h-10 rounded-full border border-[var(--border)] px-4 font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {!editing && error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-[var(--coral)]">{error}</p>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

function SignInPrompt({ onSignUp, what }: { onSignUp: () => void; what: string }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <UserRound className="mx-auto h-12 w-12 text-[var(--dim)]" />
      <h2 className="font-display mt-3 text-3xl">Hold that chapter!</h2>
      <p className="mt-2 text-[var(--dim)]">
        You need a free account to see {what}. It takes 30 seconds — faster than
        finding a bookmark when you need one.
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <button type="button" onClick={onSignUp} className="min-h-11 rounded-full bg-[var(--accent)] px-6 font-bold text-[var(--accent-ink)]">Log in</button>
        <button type="button" onClick={onSignUp} className="min-h-11 rounded-full border border-[var(--border)] px-6 font-bold">Sign up — it's free</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Full-page Login / Sign Up
// ---------------------------------------------------------------------------

function AuthPage({ initialMode, onDone, onSwitch }: { initialMode: "signup" | "signin"; onDone: (p: Profile) => void; onSwitch: (m: "signup" | "signin") => void }) {
  const [name, setName] = useState("");
  const [shopName, setShopName] = useState("");
  const [email, setEmail] = useState("");
  const [favoriteGenre, setFavoriteGenre] = useState("");
  const [bio, setBio] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mode = initialMode;
  const signUp = useMutation({
    mutationFn: () => api.signUp({ name: name.trim(), shopName: shopName.trim(), email: email.trim(), favoriteGenre, bio: bio.trim() }),
    onSuccess: (r) => onDone(r.profile),
    onError: (e) => setError(e.message),
  });
  const signIn = useMutation({
    mutationFn: () => api.signIn({ email: email.trim() }),
    onSuccess: (r) => { if (r.profile) onDone(r.profile); else setError("No account with that email. New here? Switch to Sign up — it's free."); },
    onError: (e) => setError(e.message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (!email.trim() || !email.includes("@")) return setError("That email looks like a plot hole — check it and try again.");
    if (mode === "signup") {
      if (!name.trim()) return setError("We need a name for the bookplate.");
      if (!shopName.trim()) return setError("Your shop needs a name.");
      signUp.mutate();
    } else signIn.mutate();
  };
  const busy = signUp.isPending || signIn.isPending;
  return (
    <div className="mx-auto max-w-md pt-8">
      <h2 className="font-display text-3xl">{mode === "signup" ? "Sign Up — Join Chapter & Verse" : "Log In — Welcome Back"}</h2>
      <p className="mt-1 text-[var(--dim)]">{mode === "signup" ? "Create a free account to buy paperbacks & e-books, use the cart, and sell your own books." : "Log in with the email you signed up with. No password — we're a trusting bookshop."}</p>
      <div className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface-alt)] p-1">
        <button type="button" onClick={() => onSwitch("signin")} aria-pressed={mode==="signin"} className={`min-h-10 rounded-full font-semibold ${mode==="signin" ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"}`}>Log in</button>
        <button type="button" onClick={() => onSwitch("signup")} aria-pressed={mode==="signup"} className={`min-h-10 rounded-full font-semibold ${mode==="signup" ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"}`}>Sign up</button>
      </div>
      <form onSubmit={submit} className="mt-4 space-y-3">
        {mode === "signup" && (<>
          <div><label htmlFor="page-name" className="text-sm font-semibold">Your name</label><input id="page-name" {...FIELDS.signUp.name} value={name} onChange={(e)=>setName(e.target.value)} placeholder="Jo Reader" autoComplete="name" className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]" /></div>
          <div><label htmlFor="page-shop" className="text-sm font-semibold">Your shop name (for selling)</label><input id="page-shop" {...FIELDS.signUp.shopName} value={shopName} onChange={(e)=>setShopName(e.target.value)} placeholder="Jo's Dog-Eared Treasures" className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]" /></div>
        </>)}
        <div><label htmlFor="page-email" className="text-sm font-semibold">Email</label><input id="page-email" {...FIELDS.signUp.email} type="email" value={email} onChange={(e)=>setEmail(e.target.value)} placeholder="jo@example.com" autoComplete="email" className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]" /></div>
        {mode === "signup" && (<>
          <div><label htmlFor="page-genre" className="text-sm font-semibold">Favorite genre</label><select id="page-genre" value={favoriteGenre} onChange={(e)=>setFavoriteGenre(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"><option value="">No favorite — chaotic reader</option>{GENRES.map((g)=>(<option key={g} value={g}>{g}</option>))}</select></div>
          <div><label htmlFor="page-bio" className="text-sm font-semibold">One-line bio (optional)</label><input id="page-bio" {...FIELDS.signUp.bio} value={bio} onChange={(e)=>setBio(e.target.value)} placeholder="Buys books faster than I read them." className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]" /></div>
        </>)}
        {error && <p role="alert" className="rounded-xl bg-[var(--surface-alt)] px-4 py-3 text-sm font-semibold text-[var(--coral)]">{error}</p>}
        <button type="submit" disabled={busy} className="min-h-12 w-full rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)] disabled:opacity-60">{busy ? "Turning the page…" : mode === "signup" ? "Create my free account" : "Log me in"}</button>
        <p className="text-center text-xs text-[var(--dim)]">No password, no spam. Your account lives only in this app.</p>
      </form>
    </div>
  );
}

function AuthModal({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (p: Profile) => void;
}) {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [name, setName] = useState("");
  const [shopName, setShopName] = useState("");
  const [email, setEmail] = useState("");
  const [favoriteGenre, setFavoriteGenre] = useState("");
  const [bio, setBio] = useState("");
  const [error, setError] = useState<string | null>(null);

  const signUp = useMutation({
    mutationFn: () =>
      api.signUp({
        name: name.trim(),
        shopName: shopName.trim(),
        email: email.trim(),
        favoriteGenre,
        bio: bio.trim(),
      }),
    onSuccess: (r) => onDone(r.profile),
    onError: (e) => setError(e.message),
  });

  const signIn = useMutation({
    mutationFn: () => api.signIn({ email: email.trim() }),
    onSuccess: (r) => {
      if (r.profile) onDone(r.profile);
      else setError("No account with that email. New here? Flip to Sign up — it's free and painless.");
    },
    onError: (e) => setError(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !email.includes("@")) {
      return setError("That email looks like a plot hole — check it and try again.");
    }
    if (mode === "signup") {
      if (!name.trim()) return setError("We need a name for the bookplate. Yours will do nicely.");
      if (!shopName.trim()) return setError("Your shop needs a name — 'Dave's Questionable Paperbacks' energy encouraged.");
      signUp.mutate();
    } else {
      signIn.mutate();
    }
  };

  const busy = signUp.isPending || signIn.isPending;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Sign up or sign in"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-2xl">
              {mode === "signup" ? "Join the book club (not a cult)" : "Welcome back, reader"}
            </h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {mode === "signup"
                ? "Free forever. Buy books, sell books, judge books by their covers."
                : "Sign in with the email you signed up with. No password — we're a trusting bookshop."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-[var(--surface-alt)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface-alt)] p-1">
          {(
            [
              { key: "signup", label: "Sign up" },
              { key: "signin", label: "Sign in" },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setMode(t.key);
                setError(null);
              }}
              aria-pressed={mode === t.key}
              className={`min-h-10 rounded-full font-semibold ${
                mode === t.key ? "bg-[var(--surface)] shadow" : "text-[var(--dim)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-4 space-y-3">
          {mode === "signup" && (
            <>
              <div>
                <label htmlFor="auth-name" className="text-sm font-semibold">Your name</label>
                <input
                  id="auth-name"
                  {...FIELDS.signUp.name}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jo Reader"
                  autoComplete="name"
                  className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label htmlFor="auth-shop" className="text-sm font-semibold">Your shop name (for selling)</label>
                <input
                  id="auth-shop"
                  {...FIELDS.signUp.shopName}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="Jo's Dog-Eared Treasures"
                  className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
                />
              </div>
            </>
          )}
          <div>
            <label htmlFor="auth-email" className="text-sm font-semibold">Email</label>
            <input
              id="auth-email"
              {...FIELDS.signUp.email}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jo@example.com"
              autoComplete="email"
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
            />
          </div>
          {mode === "signup" && (
            <>
              <div>
                <label htmlFor="auth-genre" className="text-sm font-semibold">Favorite genre (your weakness)</label>
                <select
                  id="auth-genre"
                  value={favoriteGenre}
                  onChange={(e) => setFavoriteGenre(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
                >
                  <option value="">No favorite — chaotic reader</option>
                  {GENRES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="auth-bio" className="text-sm font-semibold">One-line bio (optional)</label>
                <input
                  id="auth-bio"
                  {...FIELDS.signUp.bio}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Buys books faster than I read them. No regrets."
                  className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--accent)]"
                />
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-[var(--surface-alt)] px-4 py-3 text-sm font-semibold text-[var(--coral)]">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="min-h-12 w-full rounded-full bg-[var(--accent)] font-bold text-[var(--accent-ink)] disabled:opacity-60"
          >
            {busy
              ? "Turning the page…"
              : mode === "signup"
                ? "Create my free account"
                : "Sign me in"}
          </button>
          <p className="text-center text-xs text-[var(--dim)]">
            No password, no spam, no book club meetings at dawn. Your account lives only in this app.
          </p>
        </form>
      </div>
    </div>
  );
}
