import { NextRequest, NextResponse } from "next/server";
import {
  and,
  auditLogs,
  desc,
  emitRealtimeEvent,
  eq,
  getDb,
  isNull,
  mapMarkers,
  operations,
  raidAlerts,
  seasons,
  stashRequests,
  userSeasonStats,
  users,
} from "@robrun/db";
import { canManageTerritory, canTriggerWipe } from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import { callBotBridge } from "@/lib/bridge";

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const allSeasons = await db
    .select()
    .from(seasons)
    .orderBy(desc(seasons.seasonNumber))
    .limit(20);

  return NextResponse.json({
    activeSeason: ctx.activeSeason,
    history: allSeasons,
  });
}

export async function PATCH(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageTerritory(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    serverName?: unknown;
    wipeAt?: string | null;
  };

  let nextServerName = ctx.activeSeason.serverName;
  if (body.serverName !== undefined) {
    const trimmed = typeof body.serverName === "string" ? body.serverName.trim() : "";
    if (!trimmed || trimmed.length > 80) {
      return NextResponse.json({ error: "serverName must be 1..80 characters" }, { status: 400 });
    }
    nextServerName = trimmed;
  }

  let nextWipeAt = ctx.activeSeason.wipeAt;
  if (body.wipeAt !== undefined) {
    if (body.wipeAt === null || body.wipeAt === "") {
      nextWipeAt = null;
    } else if (typeof body.wipeAt === "string") {
      const parsedDate = new Date(body.wipeAt);
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json({ error: "Invalid wipeAt date" }, { status: 400 });
      }
      nextWipeAt = parsedDate;
    } else {
      return NextResponse.json({ error: "Invalid wipeAt value" }, { status: 400 });
    }
  }

  const db = getDb();
  const [updated] = await db
    .update(seasons)
    .set({
      serverName: nextServerName,
      wipeAt: nextWipeAt,
    })
    .where(eq(seasons.id, ctx.activeSeason.id))
    .returning();

  if (nextServerName !== ctx.activeSeason.serverName) {
    await callBotBridge("/internal/season/announce", "POST", {
      previousServer: ctx.activeSeason.serverName,
      serverName: nextServerName,
      actorName: ctx.user.displayName,
    });
  }

  await emitRealtimeEvent({ topic: "season" });
  return NextResponse.json({ ok: true, season: updated });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canTriggerWipe(ctx.user.rank)) {
    return NextResponse.json({ error: "Only Leader can trigger /wipe" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { newServerName?: unknown };
  const rawName = typeof body.newServerName === "string" ? body.newServerName.trim() : "";
  const serverName = rawName || ctx.activeSeason.serverName;
  if (serverName.length > 80) {
    return NextResponse.json({ error: "newServerName must be <= 80 characters" }, { status: 400 });
  }

  const bridgeRes = await callBotBridge<{ ok: boolean; season: unknown }>("/internal/wipe", "POST", {
    serverName,
    actorUserId: ctx.user.id,
  });
  if (bridgeRes.ok) {
    return NextResponse.json({ ok: true, season: bridgeRes.data?.season, botSynced: true });
  }
  if (bridgeRes.status !== undefined && bridgeRes.status < 500) {
    return NextResponse.json(
      { error: bridgeRes.error || "Wipe rejected" },
      { status: bridgeRes.status }
    );
  }

  // Fallback DB wipe if bot is temporarily offline
  const db = getDb();
  const topStats = await db
    .select({
      displayName: users.displayName,
      seasonRep: userSeasonStats.seasonRep,
      opsAttended: userSeasonStats.opsAttended,
      treasuryContributed: userSeasonStats.treasuryContributed,
    })
    .from(userSeasonStats)
    .innerJoin(users, eq(userSeasonStats.userId, users.id))
    .where(eq(userSeasonStats.seasonId, ctx.activeSeason.id))
    .orderBy(desc(userSeasonStats.seasonRep))
    .limit(5);

  const summary = {
    archivedServer: ctx.activeSeason.serverName,
    topMembers: topStats,
    archivedAt: new Date().toISOString(),
  };

  const [archived] = await db
    .update(seasons)
    .set({ status: "archived", endedAt: new Date(), summaryJson: summary })
    .where(and(eq(seasons.id, ctx.activeSeason.id), eq(seasons.status, "active")))
    .returning();

  if (!archived) {
    return NextResponse.json({ error: "Season already archived" }, { status: 409 });
  }

  await Promise.all([
    db
      .delete(mapMarkers)
      .where(and(eq(mapMarkers.persistence, "seasonal"), eq(mapMarkers.seasonId, archived.id))),
    db
      .update(raidAlerts)
      .set({ status: "resolved", resolvedByUserId: ctx.user.id, resolvedAt: new Date() })
      .where(and(eq(raidAlerts.seasonId, archived.id), eq(raidAlerts.status, "active"))),
    db
      .update(stashRequests)
      .set({ status: "cancelled" })
      .where(and(eq(stashRequests.seasonId, archived.id), eq(stashRequests.status, "open"))),
    db
      .update(operations)
      .set({ status: "cancelled", outcome: "cancelled" })
      .where(and(eq(operations.seasonId, archived.id), eq(operations.status, "open"))),
    db
      .delete(operations)
      .where(
        and(
          eq(operations.seasonId, archived.id),
          eq(operations.status, "cancelled"),
          isNull(operations.discordVoiceChannelId)
        )
      ),
  ]);

  const [next] = await db
    .insert(seasons)
    .values({
      seasonNumber: archived.seasonNumber + 1,
      serverName,
      wipeAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "active",
    })
    .returning();

  await db.insert(auditLogs).values({
    action: "season_wipe",
    actorUserId: ctx.user.id,
    detailsJson: {
      previousSeasonId: archived.id,
      newSeasonId: next!.id,
      newServerName: serverName,
      fallback: true,
    },
  });

  await Promise.all([
    emitRealtimeEvent({ topic: "season" }),
    emitRealtimeEvent({ topic: "operations" }),
    emitRealtimeEvent({ topic: "raid" }),
    emitRealtimeEvent({ topic: "treasury" }),
    emitRealtimeEvent({ topic: "shipments" }),
    emitRealtimeEvent({ topic: "maps" }),
    emitRealtimeEvent({ topic: "roster" }),
  ]);

  return NextResponse.json({ ok: true, season: next, botSynced: false });
}
