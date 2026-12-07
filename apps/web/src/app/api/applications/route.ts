import { NextRequest, NextResponse } from "next/server";
import {
  and,
  auditLogs,
  clanApplications,
  desc,
  eq,
  getDb,
  inArray,
  ne,
  or,
  sql,
  users,
} from "@robrun/db";
import {
  canKickMembers,
  canManagePermabans,
  reviewApplicationSchema,
} from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import { callBotBridge } from "@/lib/bridge";

export interface KickHistorySummary {
  kickCount: number;
  lastKickReason: string | null;
  lastKickAt: string | null;
  lastKickedByName: string | null;
  isBanned: boolean;
}

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canKickMembers(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = getDb();
  const guildId = ctx.settings.guildId;

  const [pending, recent] = await Promise.all([
    db
      .select()
      .from(clanApplications)
      .where(and(eq(clanApplications.guildId, guildId), eq(clanApplications.status, "pending")))
      .orderBy(desc(clanApplications.createdAt)),
    db
      .select()
      .from(clanApplications)
      .where(and(eq(clanApplications.guildId, guildId), ne(clanApplications.status, "pending")))
      .orderBy(desc(clanApplications.reviewedAt), desc(clanApplications.createdAt))
      .limit(20),
  ]);

  const allApps = [...pending, ...recent];
  const discordIds = Array.from(new Set(allApps.map((a) => a.applicantDiscordId)));
  const historyMap = new Map<string, KickHistorySummary>();

  if (discordIds.length > 0) {
    const matchedUsers = await db
      .select()
      .from(users)
      .where(inArray(users.discordId, discordIds));
    const userByDiscord = new Map(matchedUsers.map((u) => [u.discordId, u]));
    const targetUserIds = matchedUsers.map((u) => u.id);

    const logCondition =
      targetUserIds.length > 0
        ? or(
            inArray(auditLogs.targetUserId, targetUserIds),
            sql`${auditLogs.detailsJson}->>'discordId' = ANY(ARRAY[${sql.join(
              discordIds.map((id) => sql`${id}`),
              sql`, `
            )}]::text[])`
          )
        : sql`${auditLogs.detailsJson}->>'discordId' = ANY(ARRAY[${sql.join(
            discordIds.map((id) => sql`${id}`),
            sql`, `
          )}]::text[])`;

    const kickLogs = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          inArray(auditLogs.action, ["member_kicked", "member_permabanned"]),
          logCondition
        )
      )
      .orderBy(desc(auditLogs.createdAt));

    const actorIds = Array.from(
      new Set(
        [
          ...kickLogs.map((l) => l.actorUserId),
          ...matchedUsers.map((u) => u.kickedByUserId),
          ...matchedUsers.map((u) => u.bannedByUserId),
        ].filter((id): id is number => typeof id === "number" && id > 0)
      )
    );
    const actors =
      actorIds.length > 0
        ? await db
            .select({ id: users.id, displayName: users.displayName })
            .from(users)
            .where(inArray(users.id, actorIds))
        : [];
    const actorNameMap = new Map(actors.map((a) => [a.id, a.displayName]));

    for (const did of discordIds) {
      const u = userByDiscord.get(did);
      const matchingLogs = kickLogs.filter((l) => {
        const dId =
          l.detailsJson && typeof l.detailsJson === "object"
            ? (l.detailsJson as Record<string, unknown>).discordId
            : undefined;
        return (u && l.targetUserId === u.id) || dId === did;
      });

      const latestLog = matchingLogs[0];
      const latestDetails =
        latestLog?.detailsJson && typeof latestLog.detailsJson === "object"
          ? (latestLog.detailsJson as Record<string, unknown>)
          : undefined;
      const lastReason =
        (typeof latestDetails?.reason === "string" ? latestDetails.reason : null) ??
        u?.banReason ??
        u?.kickReason ??
        null;
      const lastAt =
        latestLog?.createdAt?.toISOString() ??
        u?.bannedAt?.toISOString() ??
        u?.kickedAt?.toISOString() ??
        null;
      const lastActorId = latestLog?.actorUserId ?? u?.bannedByUserId ?? u?.kickedByUserId ?? null;
      const lastActorName = lastActorId ? actorNameMap.get(lastActorId) ?? null : null;

      historyMap.set(did, {
        kickCount: matchingLogs.length || (u?.kickedAt || u?.bannedAt ? 1 : 0),
        lastKickReason: lastReason,
        lastKickAt: lastAt,
        lastKickedByName: lastActorName,
        isBanned: Boolean(u?.bannedAt),
      });
    }
  }

  const attachHistory = <T extends (typeof allApps)[number]>(row: T) => ({
    ...row,
    kickHistory: historyMap.get(row.applicantDiscordId) ?? {
      kickCount: 0,
      lastKickReason: null,
      lastKickAt: null,
      lastKickedByName: null,
      isBanned: false,
    },
  });

  return NextResponse.json({
    pending: pending.map(attachHistory),
    recent: recent.map(attachHistory),
  });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canKickMembers(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const applicationId = Number(body.applicationId);
  if (!Number.isInteger(applicationId) || applicationId <= 0) {
    return NextResponse.json({ error: "Invalid applicationId" }, { status: 400 });
  }

  const parsed = reviewApplicationSchema.safeParse({
    decision: body.decision,
    assignedRank: body.assignedRank,
    reason: body.reason,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid review payload", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  if (parsed.data.decision === "reject_ban" && !canManagePermabans(ctx.user.rank)) {
    return NextResponse.json(
      { error: "Only Leader can reject with permanent ban" },
      { status: 403 }
    );
  }

  const res = await callBotBridge<{ ok: boolean; application?: unknown }>(
    `/internal/applications/${applicationId}/review`,
    "POST",
    {
      ...parsed.data,
      actorUserId: ctx.user.id,
      actorDiscordId: ctx.user.discordId,
    }
  );

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "Bot bridge error" },
      { status: res.status ?? 502 }
    );
  }

  return NextResponse.json({ ok: true, application: res.data?.application });
}
