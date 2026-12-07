import { NextRequest, NextResponse } from "next/server";
import { clanSettings, emitRealtimeEvent, eq, getDb, seasons } from "@robrun/db";
import { canManageSetup } from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import { callBotBridge } from "@/lib/bridge";

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageSetup(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const guildMeta = await callBotBridge<{
    guildId: string;
    guildName: string;
    roles: Array<{ id: string; name: string }>;
    channels: Array<{ id: string; name: string }>;
  }>("/internal/guild-metadata", "GET");

  return NextResponse.json({
    settings: ctx.settings,
    activeSeason: ctx.activeSeason,
    guildMeta: guildMeta.ok ? guildMeta.data : null,
    bridgeError: guildMeta.ok ? null : guildMeta.error,
  });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageSetup(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  let nextClanName: string | undefined;
  if (typeof body.clanName === "string") {
    const trimmed = body.clanName.trim();
    if (trimmed.length > 80) {
      return NextResponse.json({ error: "clanName must be <= 80 characters" }, { status: 400 });
    }
    if (trimmed.length > 0) nextClanName = trimmed;
  }

  let nextServerName: string | undefined;
  if (typeof body.serverName === "string") {
    const trimmed = body.serverName.trim();
    if (trimmed.length > 80) {
      return NextResponse.json({ error: "serverName must be <= 80 characters" }, { status: 400 });
    }
    if (trimmed.length > 0) nextServerName = trimmed;
  }

  let nextWipeAt: Date | undefined | null;
  if (body.wipeAt !== undefined && body.wipeAt !== null && body.wipeAt !== "") {
    if (typeof body.wipeAt !== "string") {
      return NextResponse.json({ error: "Invalid wipeAt" }, { status: 400 });
    }
    const parsedDate = new Date(body.wipeAt);
    if (Number.isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: "Invalid wipeAt timestamp" }, { status: 400 });
    }
    nextWipeAt = parsedDate;
  }

  const db = getDb();
  if (nextServerName !== undefined || nextWipeAt !== undefined) {
    await db
      .update(seasons)
      .set({
        ...(nextServerName !== undefined ? { serverName: nextServerName } : {}),
        ...(nextWipeAt !== undefined ? { wipeAt: nextWipeAt } : {}),
      })
      .where(eq(seasons.id, ctx.activeSeason.id));
  }

  let bridgeError: string | null = null;
  if (body.autoProvisionDiscord) {
    const res = await callBotBridge<{ settings: unknown }>("/internal/setup/apply", "POST", {
      ...body,
      clanName: nextClanName,
      actorDiscordId: ctx.user.discordId,
    });
    if (res.ok && res.data) {
      await emitRealtimeEvent({ topic: "season" });
      await emitRealtimeEvent({ topic: "roster" });
      return NextResponse.json({ ok: true, settings: res.data.settings, botSynced: true });
    }
    bridgeError = res.error ?? "Bot bridge unavailable";
  }

  const roleIds = (body.roleIds as Record<string, string> | undefined) ?? {};
  const channelIds = (body.channelIds as Record<string, string> | undefined) ?? {};
  const pickId = (val: unknown, fallback: string | null) =>
    typeof val === "string" ? (val.trim() ? val.trim() : null) : fallback;

  const [updated] = await db
    .update(clanSettings)
    .set({
      clanName: nextClanName ?? ctx.settings.clanName,
      defaultLang: body.defaultLang === "en" ? "en" : "ru",
      kickMode: body.kickMode === "guild" ? "guild" : "roles",
      streamsEnabled: Boolean(body.streamsEnabled),
      leaderRoleId: pickId(roleIds.leader, ctx.settings.leaderRoleId),
      officerRoleId: pickId(roleIds.officer, ctx.settings.officerRoleId),
      fighterRoleId: pickId(roleIds.fighter, ctx.settings.fighterRoleId),
      recruitRoleId: pickId(roleIds.recruit, ctx.settings.recruitRoleId),
      announcementsChannelId: pickId(channelIds.announcements, ctx.settings.announcementsChannelId),
      raidAlertChannelId: pickId(channelIds.raidAlert, ctx.settings.raidAlertChannelId),
      heistsChannelId: pickId(channelIds.heists, ctx.settings.heistsChannelId),
      bizwarsChannelId: pickId(channelIds.bizwars, ctx.settings.bizwarsChannelId),
      stashChannelId: pickId(channelIds.stash, ctx.settings.stashChannelId),
      streamsChannelId: pickId(channelIds.streams, ctx.settings.streamsChannelId),
      applicationsChannelId: pickId(channelIds.applications, ctx.settings.applicationsChannelId),
      applicationsReviewChannelId: pickId(
        channelIds.applicationsReview,
        ctx.settings.applicationsReviewChannelId
      ),
      setupCompleted: true,
      updatedAt: new Date(),
    })
    .where(eq(clanSettings.id, ctx.settings.id))
    .returning();

  await emitRealtimeEvent({ topic: "season" });
  await emitRealtimeEvent({ topic: "roster" });
  return NextResponse.json({ ok: true, settings: updated, botSynced: false, bridgeError });
}
