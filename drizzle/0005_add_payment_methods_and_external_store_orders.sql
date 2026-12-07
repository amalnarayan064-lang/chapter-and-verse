CREATE TABLE `payment_methods` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `profile_id` integer NOT NULL,
  `kind` text NOT NULL,
  `label` text DEFAULT '' NOT NULL,
  `upi_id` text DEFAULT '' NOT NULL,
  `card_brand` text DEFAULT '' NOT NULL,
  `card_last4` text DEFAULT '' NOT NULL,
  `is_default` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `payment_method` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `external_site` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD COLUMN `external_url` text DEFAULT '' NOT NULL;
