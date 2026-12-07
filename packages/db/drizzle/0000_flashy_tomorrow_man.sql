CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"action" text NOT NULL,
	"actor_user_id" integer,
	"target_user_id" integer,
	"details_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clan_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"clan_name" text DEFAULT 'RobRun Clan' NOT NULL,
	"default_lang" text DEFAULT 'ru' NOT NULL,
	"leader_role_id" text,
	"officer_role_id" text,
	"fighter_role_id" text,
	"recruit_role_id" text,
	"announcements_channel_id" text,
	"raid_alert_channel_id" text,
	"heists_channel_id" text,
	"bizwars_channel_id" text,
	"stash_channel_id" text,
	"streams_channel_id" text,
	"kick_mode" text DEFAULT 'roles' NOT NULL,
	"streams_enabled" boolean DEFAULT false NOT NULL,
	"setup_completed" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clan_settings_guild_id_unique" UNIQUE("guild_id")
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"wallet" text NOT NULL,
	"direction" text NOT NULL,
	"category" text NOT NULL,
	"amount" integer NOT NULL,
	"launder_fee_pct" integer,
	"note" text,
	"operation_id" integer,
	"user_id" integer,
	"actor_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "map_markers" (
	"id" serial PRIMARY KEY NOT NULL,
	"map_id" text NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"persistence" text DEFAULT 'seasonal' NOT NULL,
	"season_id" integer,
	"approved_useful" boolean DEFAULT false NOT NULL,
	"created_by_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operation_signups" (
	"id" serial PRIMARY KEY NOT NULL,
	"operation_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"slot_role" text DEFAULT 'fighter' NOT NULL,
	"status" text DEFAULT 'joined' NOT NULL,
	"rank_warning" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operations" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"target_id" text,
	"format" text DEFAULT 'custom' NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"bet_amount" integer DEFAULT 0 NOT NULL,
	"bet_status" text DEFAULT 'none' NOT NULL,
	"notes" text,
	"discord_channel_id" text,
	"discord_message_id" text,
	"created_by_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "raid_alerts" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"location" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"triggered_by_user_id" integer,
	"resolved_by_user_id" integer,
	"discord_channel_id" text,
	"discord_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reputation_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"delta" integer NOT NULL,
	"reason_code" text NOT NULL,
	"ref_type" text,
	"ref_id" integer,
	"note" text,
	"actor_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seasons" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_number" integer NOT NULL,
	"server_name" text DEFAULT 'EU #1' NOT NULL,
	"wipe_at" timestamp with time zone,
	"status" text DEFAULT 'active' NOT NULL,
	"summary_json" jsonb,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "settlement_ownership" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"hex_id" text NOT NULL,
	"district_id" text NOT NULL,
	"owner_type" text DEFAULT 'clan' NOT NULL,
	"tax_rate_pct" integer DEFAULT 5 NOT NULL,
	"notes" text,
	"updated_by_user_id" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_targets" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"shipment_id" text NOT NULL,
	"priority" integer DEFAULT 1 NOT NULL,
	"notes" text,
	"created_by_user_id" integer
);
--> statement-breakpoint
CREATE TABLE "stash_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"item_key" text NOT NULL,
	"name_ru" text NOT NULL,
	"name_en" text NOT NULL,
	"category" text NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	"min_threshold" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stash_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"requester_user_id" integer,
	"item_key" text NOT NULL,
	"item_name" text NOT NULL,
	"qty_needed" integer NOT NULL,
	"qty_fulfilled" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"note" text,
	"discord_channel_id" text,
	"discord_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stream_channels" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"platform" text NOT NULL,
	"handle" text NOT NULL,
	"channel_url" text NOT NULL,
	"is_live" boolean DEFAULT false NOT NULL,
	"last_title" text,
	"last_announced_at" timestamp with time zone,
	"discord_message_id" text
);
--> statement-breakpoint
CREATE TABLE "user_season_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"season_rep" integer DEFAULT 0 NOT NULL,
	"ops_attended" integer DEFAULT 0 NOT NULL,
	"ops_missed" integer DEFAULT 0 NOT NULL,
	"treasury_contributed" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_shipments" (
	"id" serial PRIMARY KEY NOT NULL,
	"season_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"shipment_id" text NOT NULL,
	"unlocked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"discord_id" text NOT NULL,
	"username" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"rank" text DEFAULT 'recruit' NOT NULL,
	"lang" text DEFAULT 'ru' NOT NULL,
	"jail_years" integer DEFAULT 0 NOT NULL,
	"veteran_eligible" boolean DEFAULT false NOT NULL,
	"all_time_rep" integer DEFAULT 0 NOT NULL,
	"kicked_at" timestamp with time zone,
	"session_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_discord_id_unique" UNIQUE("discord_id")
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_operation_id_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "public"."operations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_markers" ADD CONSTRAINT "map_markers_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_markers" ADD CONSTRAINT "map_markers_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_signups" ADD CONSTRAINT "operation_signups_operation_id_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "public"."operations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_signups" ADD CONSTRAINT "operation_signups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations" ADD CONSTRAINT "operations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raid_alerts" ADD CONSTRAINT "raid_alerts_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raid_alerts" ADD CONSTRAINT "raid_alerts_triggered_by_user_id_users_id_fk" FOREIGN KEY ("triggered_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raid_alerts" ADD CONSTRAINT "raid_alerts_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reputation_logs" ADD CONSTRAINT "reputation_logs_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reputation_logs" ADD CONSTRAINT "reputation_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reputation_logs" ADD CONSTRAINT "reputation_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_ownership" ADD CONSTRAINT "settlement_ownership_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_ownership" ADD CONSTRAINT "settlement_ownership_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_targets" ADD CONSTRAINT "shipment_targets_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_targets" ADD CONSTRAINT "shipment_targets_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stash_items" ADD CONSTRAINT "stash_items_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stash_requests" ADD CONSTRAINT "stash_requests_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stash_requests" ADD CONSTRAINT "stash_requests_requester_user_id_users_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stream_channels" ADD CONSTRAINT "stream_channels_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_season_stats" ADD CONSTRAINT "user_season_stats_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_season_stats" ADD CONSTRAINT "user_season_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_shipments" ADD CONSTRAINT "user_shipments_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_shipments" ADD CONSTRAINT "user_shipments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "operation_signups_unique" ON "operation_signups" USING btree ("operation_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_ownership_unique" ON "settlement_ownership" USING btree ("season_id","hex_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shipment_targets_unique" ON "shipment_targets" USING btree ("season_id","shipment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stash_items_season_key_unique" ON "stash_items" USING btree ("season_id","item_key");--> statement-breakpoint
CREATE UNIQUE INDEX "user_season_stats_unique" ON "user_season_stats" USING btree ("season_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_shipments_unique" ON "user_shipments" USING btree ("season_id","user_id","shipment_id");