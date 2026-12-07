import { NextRequest, NextResponse } from "next/server";
import {
  and,
  auditLogs,
  desc,
  emitRealtimeEvent,
  eq,
  getDb,
  inArray,
  isNotNull,
  isNull,
  operations,
  operationSignups,
  or,
  reputationLogs,
  seasons,
  streamChannels,
  userSeasonStats,
  users,
} from "@robrun/db";
import {
  canAssignRank,
  canKickMembers,
  canManageMemberTarget,
  canManagePermabans,
  CLAN_RANKS,
  getTrustTier,
  isEligibleForBizwarInGame,
  isEligibleForFighterPromotion,
  KickReasonSchema,
  MAX_PG_INT4,
  StreamSaveSchema,
  type ClanRank,
} from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import { callBotBridge } from "@/lib/bridge";

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const isStaff = canKickMembers(ctx.user.rank);

  const [activeUsers, seasonStats, recentLogs, archivedSeasons, streams, excludedRows] =
    await Promise.all([
      db.select().from(users).where(isNull(users.kickedAt)).orderBy(desc(users.allTimeRep)),
      db
        .select()
        .from(userSeasonStats)
        .where(eq(userSeasonStats.seasonId, ctx.activeSeason.id)),
      db
        .select({
          id: reputationLogs.id,
          userId: reputationLogs.userId,
          displayName: users.displayName,
          delta: reputationLogs.delta,
          reasonCode: reputationLogs.reasonCode,
          note: reputationLogs.note,
          createdAt: reputationLogs.createdAt,
        })
        .from(reputationLogs)
        .innerJoin(users, eq(reputationLogs.userId, users.id))
        .where(eq(reputationLogs.seasonId, ctx.activeSeason.id))
        .orderBy(desc(reputationLogs.createdAt))
        .limit(30),
      db
        .select()
        .from(seasons)
        .where(eq(seasons.status, "archived"))
        .orderBy(desc(seasons.seasonNumber))
        .limit(10),
      db
        .select({
          id: streamChannels.id,
          userId: streamChannels.userId,
          platform: streamChannels.platform,
          handle: streamChannels.handle,
          channelUrl: streamChannels.channelUrl,
          isLive: streamChannels.isLive,
          lastTitle: streamChannels.lastTitle,
          lastAnnouncedAt: streamChannels.lastAnnouncedAt,
          discordMessageId: streamChannels.discordMessageId,
          ownerRank: users.rank,
        })
        .from(streamChannels)
        .innerJoin(users, eq(streamChannels.userId, users.id))
        .where(isNull(users.kickedAt)),
      isStaff
        ? db
            .select()
            .from(users)
            .where(or(isNotNull(users.kickedAt), isNotNull(users.bannedAt)))
            .orderBy(desc(users.updatedAt))
            .limit(50)
        : Promise.resolve([]),
    ]);

  const statsMap = new Map(seasonStats.map((s) => [s.userId, s]));
  const roster = activeUsers.map((u) => {
    const s = statsMap.get(u.id);
    const seasonRep = s?.seasonRep ?? 0;
    const opsAttended = s?.opsAttended ?? 0;
    const opsMissed = s?.opsMissed ?? 0;
    const treasuryContributed = s?.treasuryContributed ?? 0;
    const rank = u.rank as ClanRank;

    return {
      ...u,
      seasonRep,
      opsAttended,
      opsMissed,
      treasuryContributed,
      trustTier: getTrustTier(u.allTimeRep),
      promotionHint: isEligibleForFighterPromotion({
        rank,
        seasonRep,
        opsAttended,
        opsMissed,
        treasuryContributed,
      }),
    };
  });

  let excludedMembers: Array<{
    id: number;
    discordId: string;
    displayName: string;
    username: string;
    rank: string;
    kickedAt: Date | null;
    kickReason: string | null;
    kickedByName: string | null;
    bannedAt: Date | null;
    banReason: string | null;
    bannedByName: string | null;
  }> = [];

  if (isStaff && excludedRows.length > 0) {
    const actorIds = Array.from(
      new Set(
        excludedRows
          .flatMap((u) => [u.kickedByUserId, u.bannedByUserId])
          .filter((id): id is number => typeof id === "number" && id > 0)
      )
    );
    const actorRows =
      actorIds.length > 0
        ? await db
            .select({ id: users.id, displayName: users.displayName })
            .from(users)
            .where(inArray(users.id, actorIds))
        : [];
    const actorMap = new Map(actorRows.map((a) => [a.id, a.displayName]));

    excludedMembers = excludedRows.map((u) => ({
      id: u.id,
      discordId: u.discordId,
      displayName: u.displayName,
      username: u.username,
      rank: u.rank,
      kickedAt: u.kickedAt,
      kickReason: u.kickReason,
      kickedByName: u.kickedByUserId ? actorMap.get(u.kickedByUserId) ?? null : null,
      bannedAt: u.bannedAt,
      banReason: u.banReason,
      bannedByName: u.bannedByUserId ? actorMap.get(u.bannedByUserId) ?? null : null,
    }));
  }

  return NextResponse.json({
    roster,
    recentLogs,
    archivedSeasons,
    streams,
    excludedMembers,
    streamsEnabled: ctx.settings.streamsEnabled,
    currentUser: ctx.user,
  });
}

export async function PATCH(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    userId?: number;
    jailYears?: number;
    veteranEligible?: boolean;
    rank?: ClanRank;
  };
  const targetUserId = body.userId === undefined ? ctx.user.id : Number(body.userId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId > MAX_PG_INT4) {
    return NextResponse.json({ error: "Invalid userId" }, { status: 400 });
  }
  const isSelf = targetUserId === ctx.user.id;

  if (isSelf && body.rank !== undefined) {
    return NextResponse.json({ error: "Cannot change your own rank" }, { status: 403 });
  }
  if (!isSelf && !canKickMembers(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (body.jailYears !== undefined) {
    if (!Number.isInteger(body.jailYears) || body.jailYears < 0 || body.jailYears > 1_000_000) {
      return NextResponse.json({ error: "jailYears must be an integer 0..1000000" }, { status: 400 });
    }
  }
  if (body.veteranEligible !== undefined && typeof body.veteranEligible !== "boolean") {
    return NextResponse.json({ error: "Invalid veteranEligible" }, { status: 400 });
  }
  if (body.rank !== undefined && !CLAN_RANKS.includes(body.rank)) {
    return NextResponse.json({ error: "Invalid rank" }, { status: 400 });
  }

  const db = getDb();
  const [target] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, targetUserId), isNull(users.kickedAt)))
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "Active user not found" }, { status: 404 });
  }

  if (!isSelf && !canManageMemberTarget(ctx.user.rank, target.rank as ClanRank, false)) {
    return NextResponse.json(
      { error: "Insufficient hierarchy rank to manage this member" },
      { status: 403 }
    );
  }

  if (body.rank !== undefined && !canAssignRank(ctx.user.rank, body.rank)) {
    return NextResponse.json(
      { error: "Insufficient permissions to assign this rank" },
      { status: 403 }
    );
  }

  let bridgeRes: { ok: boolean; status?: number; error?: string } | null = null;
  const rankChanged = body.rank !== undefined && body.rank !== target.rank;
  if (rankChanged && body.rank) {
    bridgeRes = await callBotBridge("/internal/members/sync-role", "POST", {
      discordId: target.discordId,
      rank: body.rank,
    });
    if (!bridgeRes.ok && bridgeRes.status === 403) {
      return NextResponse.json(
        { error: bridgeRes.error || "Forbidden to change Discord role for this member" },
        { status: 403 }
      );
    }
  }

  const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (body.jailYears !== undefined) {
    updates.jailYears = body.jailYears;
  }
  if (body.veteranEligible !== undefined) {
    updates.veteranEligible = body.veteranEligible;
  }
  if (body.rank !== undefined) {
    updates.rank = body.rank;
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, target.id))
    .returning();

  if (rankChanged && body.rank) {
    const openOps = await db
      .select({ id: operations.id, type: operations.type })
      .from(operations)
      .where(
        and(eq(operations.seasonId, ctx.activeSeason.id), eq(operations.status, "open"))
      );
    if (openOps.length > 0) {
      const bizwarOpIds = openOps.filter((o) => o.type === "bizwar").map((o) => o.id);
      const nextWarning = !isEligibleForBizwarInGame(body.rank);
      if (bizwarOpIds.length > 0) {
        const affected = await db
          .update(operationSignups)
          .set({ rankWarning: nextWarning, updatedAt: new Date() })
          .where(
            and(
              eq(operationSignups.userId, target.id),
              inArray(operationSignups.operationId, bizwarOpIds)
            )
          )
          .returning({ operationId: operationSignups.operationId });
        for (const row of affected) {
          await callBotBridge(`/internal/operations/${row.operationId}/sync`, "POST");
        }
      }
    }
    await emitRealtimeEvent({ topic: "operations" });
  }

  await emitRealtimeEvent({ topic: "roster" });

  if (bridgeRes) {
    return NextResponse.json({
      ok: true,
      user: updated,
      discordRoleSynced: bridgeRes.ok,
      syncError: bridgeRes.ok ? null : bridgeRes.error,
    });
  }

  return NextResponse.json({ ok: true, user: updated });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    action?: "kick" | "permaban" | "unban" | "save_stream" | "toggle_stream";
    targetUserId?: number;
    reason?: string;
    platform?: "twitch" | "youtube" | "kick";
    handle?: string;
    channelUrl?: string;
    streamId?: number;
    isLive?: boolean;
    title?: string;
  };
  const db = getDb();

  if (body.action === "kick") {
    if (!canKickMembers(ctx.user.rank)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const targetUserId = Number(body.targetUserId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId > MAX_PG_INT4) {
      return NextResponse.json({ error: "Invalid targetUserId" }, { status: 400 });
    }
    const reasonParsed = KickReasonSchema.safeParse(body.reason);
    if (!reasonParsed.success) {
      return NextResponse.json(
        { error: "Kick reason is required (2..300 characters)" },
        { status: 400 }
      );
    }

    const [target] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, targetUserId), isNull(users.kickedAt)))
      .limit(1);
    if (!target) return NextResponse.json({ error: "Active user not found" }, { status: 404 });

    if (
      !canManageMemberTarget(
        ctx.user.rank,
        target.rank as ClanRank,
        target.id === ctx.user.id
      )
    ) {
      return NextResponse.json(
        { error: "Insufficient hierarchy rank to kick this member" },
        { status: 403 }
      );
    }

    const bridgeRes = await callBotBridge("/internal/kick", "POST", {
      discordId: target.discordId,
      reason: reasonParsed.data,
      actorUserId: ctx.user.id,
    });

    if (!bridgeRes.ok && bridgeRes.status !== undefined && bridgeRes.status < 500) {
      return NextResponse.json(
        { error: bridgeRes.error || "Discord kick rejected" },
        { status: bridgeRes.status }
      );
    }

    // DB fallback only when bot bridge is unavailable or returned >= 500
    if (!bridgeRes.ok) {
      await db
        .update(users)
        .set({
          kickedAt: new Date(),
          kickReason: reasonParsed.data,
          kickedByUserId: ctx.user.id,
          sessionVersion: target.sessionVersion + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, target.id), isNull(users.kickedAt)));

      await db
        .update(streamChannels)
        .set({ isLive: false, discordMessageId: null })
        .where(eq(streamChannels.userId, target.id));

      const openOps = await db
        .select({ id: operations.id })
        .from(operations)
        .where(eq(operations.status, "open"));
      if (openOps.length > 0) {
        await db.delete(operationSignups).where(
          and(
            eq(operationSignups.userId, target.id),
            inArray(
              operationSignups.operationId,
              openOps.map((o) => o.id)
            )
          )
        );
      }

      await db.insert(auditLogs).values({
        action: "member_kicked",
        actorUserId: ctx.user.id,
        targetUserId: target.id,
        detailsJson: { reason: reasonParsed.data, discordId: target.discordId, fallback: true },
      });

      await emitRealtimeEvent({ topic: "roster" });
      await emitRealtimeEvent({ topic: "operations" });
    }

    return NextResponse.json({ ok: true, botSynced: bridgeRes.ok });
  }

  if (body.action === "permaban") {
    if (!canManagePermabans(ctx.user.rank)) {
      return NextResponse.json({ error: "Only Leader can permanently ban members" }, { status: 403 });
    }
    const targetUserId = Number(body.targetUserId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId > MAX_PG_INT4) {
      return NextResponse.json({ error: "Invalid targetUserId" }, { status: 400 });
    }
    const reasonParsed = KickReasonSchema.safeParse(body.reason);
    if (!reasonParsed.success) {
      return NextResponse.json(
        { error: "Ban reason is required (2..300 characters)" },
        { status: 400 }
      );
    }

    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
    if (target.id === ctx.user.id || target.rank === "leader") {
      return NextResponse.json(
        { error: "Cannot permanently ban yourself or a Leader" },
        { status: 403 }
      );
    }

    const bridgeRes = await callBotBridge("/internal/permaban", "POST", {
      discordId: target.discordId,
      reason: reasonParsed.data,
      actorUserId: ctx.user.id,
    });
    if (!bridgeRes.ok) {
      return NextResponse.json(
        { error: bridgeRes.error || "Bot bridge error during Discord ban" },
        { status: bridgeRes.status ?? 502 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "unban") {
    if (!canManagePermabans(ctx.user.rank)) {
      return NextResponse.json({ error: "Only Leader can unban members" }, { status: 403 });
    }
    const targetUserId = Number(body.targetUserId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId > MAX_PG_INT4) {
      return NextResponse.json({ error: "Invalid targetUserId" }, { status: 400 });
    }
    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const bridgeRes = await callBotBridge("/internal/unban", "POST", {
      discordId: target.discordId,
      actorUserId: ctx.user.id,
    });
    if (!bridgeRes.ok) {
      return NextResponse.json(
        { error: bridgeRes.error || "Bot bridge error during Discord unban" },
        { status: bridgeRes.status ?? 502 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "save_stream") {
    if (!ctx.settings.streamsEnabled) {
      return NextResponse.json({ error: "Streams module is disabled" }, { status: 400 });
    }
    const parsedStream = StreamSaveSchema.safeParse({
      platform: body.platform ?? "twitch",
      handle: body.handle,
      channelUrl: body.channelUrl,
    });
    if (!parsedStream.success) {
      return NextResponse.json({ error: parsedStream.error.flatten() }, { status: 400 });
    }

    let ownerId = ctx.user.id;
    let ownerDisplayName = ctx.user.displayName;
    if (body.targetUserId !== undefined && body.targetUserId !== ctx.user.id) {
      const targetUserId = Number(body.targetUserId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId > MAX_PG_INT4) {
        return NextResponse.json({ error: "Invalid targetUserId" }, { status: 400 });
      }
      const [target] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, targetUserId), isNull(users.kickedAt)))
        .limit(1);
      if (!target) return NextResponse.json({ error: "Active user not found" }, { status: 404 });
      if (!canManageMemberTarget(ctx.user.rank, target.rank as ClanRank, false)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      ownerId = target.id;
      ownerDisplayName = target.displayName;
    }

    const [existing] = await db
      .select()
      .from(streamChannels)
      .where(eq(streamChannels.userId, ownerId))
      .limit(1);

    const resolvedHandle = parsedStream.data.handle || ownerDisplayName;
    if (existing) {
      const [updated] = await db
        .update(streamChannels)
        .set({
          platform: parsedStream.data.platform,
          handle: parsedStream.data.handle ?? existing.handle,
          channelUrl: parsedStream.data.channelUrl,
        })
        .where(eq(streamChannels.id, existing.id))
        .returning();
      await emitRealtimeEvent({ topic: "roster" });
      return NextResponse.json({ ok: true, stream: updated });
    }

    const [created] = await db
      .insert(streamChannels)
      .values({
        userId: ownerId,
        platform: parsedStream.data.platform,
        handle: resolvedHandle,
        channelUrl: parsedStream.data.channelUrl,
      })
      .returning();
    await emitRealtimeEvent({ topic: "roster" });
    return NextResponse.json({ ok: true, stream: created });
  }

  if (body.action === "toggle_stream") {
    if (!ctx.settings.streamsEnabled) {
      return NextResponse.json({ error: "Streams module is disabled" }, { status: 400 });
    }
    const streamId = Number(body.streamId);
    if (!Number.isInteger(streamId) || streamId <= 0 || streamId > MAX_PG_INT4) {
      return NextResponse.json({ error: "Invalid streamId" }, { status: 400 });
    }

    const [streamRow] = await db
      .select({
        stream: streamChannels,
        ownerRank: users.rank,
        ownerKickedAt: users.kickedAt,
      })
      .from(streamChannels)
      .innerJoin(users, eq(streamChannels.userId, users.id))
      .where(eq(streamChannels.id, streamId))
      .limit(1);

    if (!streamRow || streamRow.ownerKickedAt !== null) {
      return NextResponse.json({ error: "Stream not found" }, { status: 404 });
    }
    const isSelf = streamRow.stream.userId === ctx.user.id;
    if (
      !isSelf &&
      !canManageMemberTarget(ctx.user.rank, streamRow.ownerRank as ClanRank, false)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const isLive = Boolean(body.isLive);
    const nextTitle =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 200)
        : streamRow.stream.lastTitle;

    await db
      .update(streamChannels)
      .set({
        isLive,
        lastTitle: nextTitle,
        lastAnnouncedAt: isLive ? new Date() : streamRow.stream.lastAnnouncedAt,
      })
      .where(eq(streamChannels.id, streamRow.stream.id));

    await callBotBridge("/internal/stream", "POST", {
      streamChannelId: streamRow.stream.id,
      isLive,
    });
    await emitRealtimeEvent({ topic: "roster" });
    return NextResponse.json({ ok: true, isLive });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
