CREATE TABLE "lootlet_accounts" (
	"id" text PRIMARY KEY,
	"email" text UNIQUE NOT NULL,
	"password_hash" text NOT NULL,
	"player_id" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lootlet_accounts" ADD CONSTRAINT "lootlet_accounts_player_id_lootlet_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "lootlet_players"("id");
