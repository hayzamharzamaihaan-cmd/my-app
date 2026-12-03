ALTER TABLE "lootlet_blooks" ADD CONSTRAINT "lootlet_blooks_rate_and_price_valid" CHECK ("rate" between 0 and 10000 and "price" >= 0);--> statement-breakpoint
ALTER TABLE "lootlet_packs" ADD CONSTRAINT "lootlet_packs_price_valid" CHECK ("price" >= 1);--> statement-breakpoint
ALTER TABLE "lootlet_players" ADD CONSTRAINT "lootlet_players_balances_valid" CHECK ("coins" >= 0 and "gems" >= 0 and "xp" >= 0);--> statement-breakpoint
ALTER TABLE "lootlet_stock" ADD CONSTRAINT "lootlet_stock_quantity_valid" CHECK ("quantity" >= 0);