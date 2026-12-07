ALTER TABLE "operations" ADD COLUMN "discord_voice_channel_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "kick_reason" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "kicked_by_user_id" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "banned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "ban_reason" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "banned_by_user_id" integer;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_kicked_by_user_id_users_id_fk" FOREIGN KEY ("kicked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_banned_by_user_id_users_id_fk" FOREIGN KEY ("banned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;