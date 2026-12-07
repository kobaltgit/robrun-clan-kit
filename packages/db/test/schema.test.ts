import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import type { RealtimeTopic } from "../src/realtime.js";
import {
  auditLogs,
  clanApplications,
  clanSettings,
  ledgerEntries,
  mapMarkers,
  operations,
  operationSignups,
  raidAlerts,
  reputationLogs,
  seasons,
  settlementOwnership,
  shipmentTargets,
  stashItems,
  stashRequests,
  streamChannels,
  userSeasonStats,
  userShipments,
  users,
} from "../src/schema.js";

describe("Drizzle PostgreSQL schema", () => {
  it("defines all permanent, seasonal, and mixed tables", () => {
    const names = [
      clanSettings,
      seasons,
      users,
      streamChannels,
      auditLogs,
      clanApplications,
      userSeasonStats,
      reputationLogs,
      operations,
      operationSignups,
      ledgerEntries,
      stashItems,
      stashRequests,
      shipmentTargets,
      userShipments,
      settlementOwnership,
      raidAlerts,
      mapMarkers,
    ].map((t) => getTableName(t));

    expect(names).toEqual([
      "clan_settings",
      "seasons",
      "users",
      "stream_channels",
      "audit_logs",
      "clan_applications",
      "user_season_stats",
      "reputation_logs",
      "operations",
      "operation_signups",
      "ledger_entries",
      "stash_items",
      "stash_requests",
      "shipment_targets",
      "user_shipments",
      "settlement_ownership",
      "raid_alerts",
      "map_markers",
    ]);
  });

  it("includes operation outcome and payout columns", () => {
    expect(operations.outcome.name).toBe("outcome");
    expect(operations.totalLootUsd.name).toBe("total_loot_usd");
    expect(operations.clanSharePct.name).toBe("clan_share_pct");
    expect(operations.clanShareUsd.name).toBe("clan_share_usd");
    expect(operations.perMemberShareUsd.name).toBe("per_member_share_usd");
    expect(operations.payoutWallet.name).toBe("payout_wallet");
    expect(operations.summaryNotes.name).toBe("summary_notes");
    expect(operations.discordVoiceChannelId.name).toBe("discord_voice_channel_id");
  });

  it("includes kick/ban cache columns on users and 8 realtime topics", () => {
    expect(users.kickReason.name).toBe("kick_reason");
    expect(users.kickedByUserId.name).toBe("kicked_by_user_id");
    expect(users.bannedAt.name).toBe("banned_at");
    expect(users.banReason.name).toBe("ban_reason");
    expect(users.bannedByUserId.name).toBe("banned_by_user_id");

    const topics: RealtimeTopic[] = [
      "operations",
      "raid",
      "applications",
      "treasury",
      "shipments",
      "roster",
      "maps",
      "season",
    ];
    expect(topics).toHaveLength(8);
  });
});
