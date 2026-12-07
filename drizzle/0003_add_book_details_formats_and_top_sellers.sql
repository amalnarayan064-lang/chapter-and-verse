ALTER TABLE listings ADD COLUMN isbn TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN publisher TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN pages INTEGER;
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN language TEXT NOT NULL DEFAULT 'English';
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN rating REAL NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN ratings_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN sales_rank INTEGER NOT NULL DEFAULT 999;
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN is_top_seller INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN ebook_price_cents INTEGER;
--> statement-breakpoint
ALTER TABLE cart_items ADD COLUMN format TEXT NOT NULL DEFAULT 'paperback';
--> statement-breakpoint
ALTER TABLE order_items ADD COLUMN format TEXT NOT NULL DEFAULT 'paperback';
