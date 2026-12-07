ALTER TABLE "operations" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN "total_loot_usd" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN "clan_share_pct" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN "clan_share_usd" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN "per_member_share_usd" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN "payout_wallet" text DEFAULT 'dirty' NOT NULL;--> statement-breakpoint
ALTER TABLE "operations" ADD COLUMN "summary_notes" text;