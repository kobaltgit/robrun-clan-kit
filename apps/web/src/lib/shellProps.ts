import { and, desc, eq, getDb, isNull, raidAlerts, streamChannels, users } from "@robrun/db";
import type { ClanRank, SupportedLang } from "@robrun/shared";
import { requireUser } from "@/lib/auth";

export async function loadShellData(ctx: {
  user: {
    id: number;
    displayName: string;
    avatarUrl: string | null;
    rank: ClanRank;
    lang: SupportedLang;
    allTimeRep: number;
  };
  settings: { clanName: string; streamsEnabled: boolean };
  activeSeason: { id: number; serverName: string; wipeAt: Date | null };
}) {
  const db = getDb();

  const [activeAlerts, liveStreams] = await Promise.all([
    db
      .select({ id: raidAlerts.id, location: raidAlerts.location })
      .from(raidAlerts)
      .where(and(eq(raidAlerts.seasonId, ctx.activeSeason.id), eq(raidAlerts.status, "active")))
      .orderBy(desc(raidAlerts.createdAt))
      .limit(1),
    ctx.settings.streamsEnabled
      ? db
          .select({
            id: streamChannels.id,
            handle: streamChannels.handle,
            channelUrl: streamChannels.channelUrl,
            platform: streamChannels.platform,
          })
          .from(streamChannels)
          .innerJoin(users, eq(streamChannels.userId, users.id))
          .where(and(eq(streamChannels.isLive, true), isNull(users.kickedAt)))
      : Promise.resolve([]),
  ]);

  return {
    lang: ctx.user.lang,
    clanName: ctx.settings.clanName,
    serverName: ctx.activeSeason.serverName,
    wipeAtIso: ctx.activeSeason.wipeAt?.toISOString() ?? null,
    user: ctx.user,
    activeRaid: activeAlerts[0] ?? null,
    liveStreams,
  };
}

export async function loadPageContext() {
  const ctx = await requireUser();
  const shellProps = await loadShellData(ctx);
  return {
    ...ctx,
    shellProps,
  };
}
