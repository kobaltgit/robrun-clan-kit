CREATE TABLE "clan_applications" (
	"id" serial PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"applicant_discord_id" text NOT NULL,
	"applicant_username" text NOT NULL,
	"applicant_display_name" text NOT NULL,
	"in_game_nick" text NOT NULL,
	"hours_and_veteran" text NOT NULL,
	"playstyle_and_prime" text NOT NULL,
	"referral_note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"assigned_rank" text,
	"rejection_reason" text,
	"discord_review_channel_id" text,
	"discord_review_message_id" text,
	"reviewed_by_discord_id" text,
	"reviewed_by_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "clan_settings" ADD COLUMN "applications_channel_id" text;--> statement-breakpoint
ALTER TABLE "clan_settings" ADD COLUMN "applications_review_channel_id" text;--> statement-breakpoint
ALTER TABLE "clan_settings" ADD COLUMN "applications_panel_message_id" text;--> statement-breakpoint
ALTER TABLE "clan_applications" ADD CONSTRAINT "clan_applications_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;