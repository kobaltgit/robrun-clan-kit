import {
  type AnyPgColumn,
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// ============================================================================
// PERMANENT TABLES (Survive 7-day Federal Raid / `/wipe`)
// ============================================================================

export const clanSettings = pgTable("clan_settings", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull().unique(),
  clanName: text("clan_name").notNull().default("RobRun Clan"),
  defaultLang: text("default_lang").notNull().default("ru"),
  leaderRoleId: text("leader_role_id"),
  officerRoleId: text("officer_role_id"),
  fighterRoleId: text("fighter_role_id"),
  recruitRoleId: text("recruit_role_id"),
  announcementsChannelId: text("announcements_channel_id"),
  raidAlertChannelId: text("raid_alert_channel_id"),
  heistsChannelId: text("heists_channel_id"),
  bizwarsChannelId: text("bizwars_channel_id"),
  stashChannelId: text("stash_channel_id"),
  streamsChannelId: text("streams_channel_id"),
  applicationsChannelId: text("applications_channel_id"),
  applicationsReviewChannelId: text("applications_review_channel_id"),
  applicationsPanelMessageId: text("applications_panel_message_id"),
  kickMode: text("kick_mode").notNull().default("roles"), // 'roles' | 'guild'
  streamsEnabled: boolean("streams_enabled").notNull().default(false),
  setupCompleted: boolean("setup_completed").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const seasons = pgTable("seasons", {
  id: serial("id").primaryKey(),
  seasonNumber: integer("season_number").notNull(),
  serverName: text("server_name").notNull().default("EU #1"),
  wipeAt: timestamp("wipe_at", { withTimezone: true }),
  status: text("status").notNull().default("active"), // 'active' | 'archived'
  summaryJson: jsonb("summary_json"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  discordId: text("discord_id").notNull().unique(),
  username: text("username").notNull(),
  displayName: text("display_name").notNull(),
  avatarUrl: text("avatar_url"),
  rank: text("rank").notNull().default("recruit"), // 'leader' | 'officer' | 'fighter' | 'recruit'
  lang: text("lang").notNull().default("ru"),
  jailYears: integer("jail_years").notNull().default(0),
  veteranEligible: boolean("veteran_eligible").notNull().default(false),
  allTimeRep: integer("all_time_rep").notNull().default(0),
  kickedAt: timestamp("kicked_at", { withTimezone: true }),
  kickReason: text("kick_reason"),
  kickedByUserId: integer("kicked_by_user_id").references((): AnyPgColumn => users.id, {
    onDelete: "set null",
  }),
  bannedAt: timestamp("banned_at", { withTimezone: true }),
  banReason: text("ban_reason"),
  bannedByUserId: integer("banned_by_user_id").references((): AnyPgColumn => users.id, {
    onDelete: "set null",
  }),
  sessionVersion: integer("session_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const streamChannels = pgTable("stream_channels", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // 'twitch' | 'youtube' | 'kick'
  handle: text("handle").notNull(),
  channelUrl: text("channel_url").notNull(),
  isLive: boolean("is_live").notNull().default(false),
  lastTitle: text("last_title"),
  lastAnnouncedAt: timestamp("last_announced_at", { withTimezone: true }),
  discordMessageId: text("discord_message_id"),
});

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  action: text("action").notNull(),
  actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  targetUserId: integer("target_user_id").references(() => users.id, { onDelete: "set null" }),
  detailsJson: jsonb("details_json"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clanApplications = pgTable("clan_applications", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  applicantDiscordId: text("applicant_discord_id").notNull(),
  applicantUsername: text("applicant_username").notNull(),
  applicantDisplayName: text("applicant_display_name").notNull(),
  inGameNick: text("in_game_nick").notNull(),
  hoursAndVeteran: text("hours_and_veteran").notNull(),
  playstyleAndPrime: text("playstyle_and_prime").notNull(),
  referralNote: text("referral_note"),
  status: text("status").notNull().default("pending"), // 'pending' | 'approved' | 'rejected'
  assignedRank: text("assigned_rank"), // 'recruit' | 'fighter'
  rejectionReason: text("rejection_reason"),
  discordReviewChannelId: text("discord_review_channel_id"),
  discordReviewMessageId: text("discord_review_message_id"),
  reviewedByDiscordId: text("reviewed_by_discord_id"),
  reviewedByUserId: integer("reviewed_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
});

// ============================================================================
// SEASONAL TABLES (Scoped to `season_id`, archived/reset on `/wipe`)
// ============================================================================

export const userSeasonStats = pgTable(
  "user_season_stats",
  {
    id: serial("id").primaryKey(),
    seasonId: integer("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seasonRep: integer("season_rep").notNull().default(0),
    opsAttended: integer("ops_attended").notNull().default(0),
    opsMissed: integer("ops_missed").notNull().default(0),
    treasuryContributed: integer("treasury_contributed").notNull().default(0),
  },
  (t) => [uniqueIndex("user_season_stats_unique").on(t.seasonId, t.userId)]
);

export const reputationLogs = pgTable("reputation_logs", {
  id: serial("id").primaryKey(),
  seasonId: integer("season_id")
    .notNull()
    .references(() => seasons.id, { onDelete: "cascade" }),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  delta: integer("delta").notNull(),
  reasonCode: text("reason_code").notNull(),
  refType: text("ref_type"),
  refId: integer("ref_id"),
  note: text("note"),
  actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const operations = pgTable("operations", {
  id: serial("id").primaryKey(),
  seasonId: integer("season_id")
    .notNull()
    .references(() => seasons.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // 'heist' | 'bizwar' | 'convoy'
  title: text("title").notNull(),
  targetId: text("target_id"),
  format: text("format").notNull().default("custom"), // '3v3' | '6v6' | '12v12' | 'custom'
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("open"), // 'open' | 'locked' | 'completed' | 'cancelled'
  outcome: text("outcome"), // 'success' | 'failed' | 'cancelled'
  betAmount: integer("bet_amount").notNull().default(0),
  betStatus: text("bet_status").notNull().default("none"), // 'none' | 'pending' | 'won' | 'refunded' | 'burned'
  totalLootUsd: integer("total_loot_usd").notNull().default(0),
  clanSharePct: integer("clan_share_pct").notNull().default(0),
  clanShareUsd: integer("clan_share_usd").notNull().default(0),
  perMemberShareUsd: integer("per_member_share_usd").notNull().default(0),
  payoutWallet: text("payout_wallet").notNull().default("dirty"), // 'dirty' | 'clean'
  summaryNotes: text("summary_notes"),
  notes: text("notes"),
  discordChannelId: text("discord_channel_id"),
  discordMessageId: text("discord_message_id"),
  discordVoiceChannelId: text("discord_voice_channel_id"),
  createdByUserId: integer("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const operationSignups = pgTable(
  "operation_signups",
  {
    id: serial("id").primaryKey(),
    operationId: integer("operation_id")
      .notNull()
      .references(() => operations.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slotRole: text("slot_role").notNull().default("fighter"),
    status: text("status").notNull().default("joined"), // 'joined' | 'reserve' | 'attended' | 'noshow'
    rankWarning: boolean("rank_warning").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("operation_signups_unique").on(t.operationId, t.userId)]
);

export const ledgerEntries = pgTable("ledger_entries", {
  id: serial("id").primaryKey(),
  seasonId: integer("season_id")
    .notNull()
    .references(() => seasons.id, { onDelete: "cascade" }),
  wallet: text("wallet").notNull(), // 'clean' | 'dirty'
  direction: text("direction").notNull(), // 'in' | 'out'
  category: text("category").notNull(),
  amount: integer("amount").notNull(),
  launderFeePct: integer("launder_fee_pct"),
  note: text("note"),
  operationId: integer("operation_id").references(() => operations.id, { onDelete: "set null" }),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const stashItems = pgTable(
  "stash_items",
  {
    id: serial("id").primaryKey(),
    seasonId: integer("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    nameRu: text("name_ru").notNull(),
    nameEn: text("name_en").notNull(),
    category: text("category").notNull(), // 'decoder' | 'fuse' | 'tool' | 'kit' | 'other'
    quantity: integer("quantity").notNull().default(0),
    minThreshold: integer("min_threshold").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("stash_items_season_key_unique").on(t.seasonId, t.itemKey)]
);

export const stashRequests = pgTable("stash_requests", {
  id: serial("id").primaryKey(),
  seasonId: integer("season_id")
    .notNull()
    .references(() => seasons.id, { onDelete: "cascade" }),
  requesterUserId: integer("requester_user_id").references(() => users.id, { onDelete: "set null" }),
  itemKey: text("item_key").notNull(),
  itemName: text("item_name").notNull(),
  qtyNeeded: integer("qty_needed").notNull(),
  qtyFulfilled: integer("qty_fulfilled").notNull().default(0),
  status: text("status").notNull().default("open"), // 'open' | 'fulfilled' | 'cancelled'
  note: text("note"),
  discordChannelId: text("discord_channel_id"),
  discordMessageId: text("discord_message_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const shipmentTargets = pgTable(
  "shipment_targets",
  {
    id: serial("id").primaryKey(),
    seasonId: integer("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    shipmentId: text("shipment_id").notNull(),
    priority: integer("priority").notNull().default(1),
    notes: text("notes"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("shipment_targets_unique").on(t.seasonId, t.shipmentId)]
);

export const userShipments = pgTable(
  "user_shipments",
  {
    id: serial("id").primaryKey(),
    seasonId: integer("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    shipmentId: text("shipment_id").notNull(),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("user_shipments_unique").on(t.seasonId, t.userId, t.shipmentId)]
);

export const settlementOwnership = pgTable(
  "settlement_ownership",
  {
    id: serial("id").primaryKey(),
    seasonId: integer("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    hexId: text("hex_id").notNull(),
    districtId: text("district_id").notNull(),
    ownerType: text("owner_type").notNull().default("clan"), // 'clan' | 'enemy' | 'ally' | 'target'
    taxRatePct: integer("tax_rate_pct").notNull().default(5),
    notes: text("notes"),
    updatedByUserId: integer("updated_by_user_id").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("settlement_ownership_unique").on(t.seasonId, t.hexId)]
);

export const raidAlerts = pgTable("raid_alerts", {
  id: serial("id").primaryKey(),
  seasonId: integer("season_id")
    .notNull()
    .references(() => seasons.id, { onDelete: "cascade" }),
  location: text("location").notNull(),
  status: text("status").notNull().default("active"), // 'active' | 'resolved'
  triggeredByUserId: integer("triggered_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  resolvedByUserId: integer("resolved_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  discordChannelId: text("discord_channel_id"),
  discordMessageId: text("discord_message_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

// ============================================================================
// MIXED PERSISTENCE TABLE (`seasonal` purged on `/wipe`, `permanent` kept)
// ============================================================================

export const mapMarkers = pgTable("map_markers", {
  id: serial("id").primaryKey(),
  mapId: text("map_id").notNull(), // 'looty_bay' | 'settlements' | 'sales_center' | 'lennys_motel' | 'prison'
  x: doublePrecision("x").notNull(),
  y: doublePrecision("y").notNull(),
  category: text("category").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  persistence: text("persistence").notNull().default("seasonal"), // 'seasonal' | 'permanent'
  seasonId: integer("season_id").references(() => seasons.id, { onDelete: "cascade" }),
  approvedUseful: boolean("approved_useful").notNull().default(false),
  createdByUserId: integer("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
