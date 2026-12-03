CREATE TABLE "lootlet_blooks" (
	"id" text PRIMARY KEY,
	"pack" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"art" text NOT NULL,
	"rarity" text NOT NULL,
	"rate" integer NOT NULL,
	"price" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lootlet_ledger" (
	"id" serial PRIMARY KEY,
	"owner" text NOT NULL,
	"reason" text NOT NULL,
	"coins" integer DEFAULT 0 NOT NULL,
	"gems" integer DEFAULT 0 NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"data" jsonb DEFAULT '{}' NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lootlet_messages" (
	"id" serial PRIMARY KEY,
	"room" text NOT NULL,
	"owner" text NOT NULL,
	"body" text NOT NULL,
	"role" text DEFAULT 'player' NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lootlet_packs" (
	"id" text PRIMARY KEY,
	"owner" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"icon" text NOT NULL,
	"background" text NOT NULL,
	"price" integer NOT NULL,
	"status" text NOT NULL,
	"eligible" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"drops" jsonb DEFAULT '[]' NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lootlet_players" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"coins" integer DEFAULT 250 NOT NULL,
	"gems" integer DEFAULT 15 NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"stats" jsonb DEFAULT '{}' NOT NULL,
	"settings" jsonb DEFAULT '{}' NOT NULL,
	"equipped" jsonb DEFAULT '[]' NOT NULL,
	"suspended" boolean DEFAULT false NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"seen" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lootlet_records" (
	"id" text PRIMARY KEY,
	"kind" text NOT NULL,
	"owner" text NOT NULL,
	"related" text DEFAULT '' NOT NULL,
	"status" text DEFAULT '' NOT NULL,
	"data" jsonb DEFAULT '{}' NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"updated" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lootlet_stock" (
	"owner" text,
	"kind" text,
	"item" text,
	"quantity" integer DEFAULT 0 NOT NULL,
	"meta" jsonb DEFAULT '{}' NOT NULL,
	"discovered" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lootlet_stock_pkey" PRIMARY KEY("owner","kind","item")
);
--> statement-breakpoint
CREATE INDEX "lootlet_blooks_pack_idx" ON "lootlet_blooks" ("pack");--> statement-breakpoint
CREATE INDEX "lootlet_ledger_owner_idx" ON "lootlet_ledger" ("owner","id");--> statement-breakpoint
CREATE INDEX "lootlet_messages_room_idx" ON "lootlet_messages" ("room","id");--> statement-breakpoint
CREATE INDEX "lootlet_messages_owner_idx" ON "lootlet_messages" ("owner","id");--> statement-breakpoint
CREATE INDEX "lootlet_packs_owner_idx" ON "lootlet_packs" ("owner");--> statement-breakpoint
CREATE INDEX "lootlet_records_kind_owner_idx" ON "lootlet_records" ("kind","owner");--> statement-breakpoint
CREATE INDEX "lootlet_records_kind_related_idx" ON "lootlet_records" ("kind","related");--> statement-breakpoint
CREATE INDEX "lootlet_records_kind_status_idx" ON "lootlet_records" ("kind","status");--> statement-breakpoint
CREATE INDEX "lootlet_stock_item_idx" ON "lootlet_stock" ("kind","item");--> statement-breakpoint
ALTER TABLE "lootlet_blooks" ADD CONSTRAINT "lootlet_blooks_pack_lootlet_packs_id_fkey" FOREIGN KEY ("pack") REFERENCES "lootlet_packs"("id");--> statement-breakpoint
ALTER TABLE "lootlet_ledger" ADD CONSTRAINT "lootlet_ledger_owner_lootlet_players_id_fkey" FOREIGN KEY ("owner") REFERENCES "lootlet_players"("id");--> statement-breakpoint
ALTER TABLE "lootlet_messages" ADD CONSTRAINT "lootlet_messages_owner_lootlet_players_id_fkey" FOREIGN KEY ("owner") REFERENCES "lootlet_players"("id");--> statement-breakpoint
ALTER TABLE "lootlet_packs" ADD CONSTRAINT "lootlet_packs_owner_lootlet_players_id_fkey" FOREIGN KEY ("owner") REFERENCES "lootlet_players"("id");--> statement-breakpoint
ALTER TABLE "lootlet_stock" ADD CONSTRAINT "lootlet_stock_owner_lootlet_players_id_fkey" FOREIGN KEY ("owner") REFERENCES "lootlet_players"("id");