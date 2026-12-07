import fs from "node:fs/promises";
import path from "node:path";
import {
  ChannelType,
  OverwriteType,
  PermissionsBitField,
  type CategoryChannel,
  type Guild,
  type GuildMember,
  type OverwriteResolvable,
  type TextChannel,
} from "discord.js";
import {
  and,
  asc,
  auditLogs,
  clanApplications,
  clanSettings,
  desc,
  emitRealtimeEvent,
  ensureActiveSeasonAndSettings,
  eq,
  getDb,
  gt,
  inArray,
  isNull,
  mapMarkers,
  operations,
  operationSignups,
  seasons,
  sql,
  streamChannels,
  userSeasonStats,
  users,
} from "@robrun/db";
import {
  canKickMembers,
  canManageMemberTarget,
  canManagePermabans,
  getAllMappedRoleIds,
  getRoleIdForRank,
  resolveChannelRoleAccess,
  resolveRankFromDiscordRoles,
  type ChannelAccessTier,
  type ClanRank,
  type CreateApplicationInput,
  type RoleMappingConfig,
  type SupportedLang,
} from "@robrun/shared";
import {
  buildApplicationReviewMessage,
  buildOperationMessage,
  buildRecruitmentPanelMessage,
  buildStreamAnnouncement,
} from "../embeds.js";

interface LayoutJson {
  categoryName: string;
  roles: Array<{ key: string; name: string; color: string; hoist?: boolean }>;
  channels: Array<{
    key: string;
    name: string;
    topic: string;
    access?: ChannelAccessTier;
    outsideCategory?: boolean;
    optional?: boolean;
  }>;
}

export async function loadDiscordLayout(): Promise<LayoutJson> {
  const candidates = [
    path.resolve(process.cwd(), "discord/layout.json"),
    path.resolve(process.cwd(), "../../discord/layout.json"),
  ];
  for (const p of candidates) {
    try {
      const raw = await fs.readFile(p, "utf8");
      return JSON.parse(raw) as LayoutJson;
    } catch {
      continue;
    }
  }
  throw new Error("discord/layout.json not found");
}

export function buildPermissionOverwrites(
  guild: Guild,
  mapping: RoleMappingConfig,
  tier: ChannelAccessTier | "category"
): OverwriteResolvable[] {
  const overwrites: OverwriteResolvable[] = [];
  const everyoneId = guild.roles.everyone.id;
  const botId = guild.client.user?.id ?? guild.members.me?.id ?? null;

  if (tier === "category") {
    overwrites.push({
      id: everyoneId,
      type: OverwriteType.Role,
      deny: [PermissionsBitField.Flags.ViewChannel],
    });
    for (const entry of resolveChannelRoleAccess("clan", mapping)) {
      overwrites.push({
        id: entry.roleId,
        type: OverwriteType.Role,
        allow: [PermissionsBitField.Flags.ViewChannel],
      });
    }
    if (botId) {
      overwrites.push({
        id: botId,
        type: OverwriteType.Member,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ManageChannels,
          PermissionsBitField.Flags.ManageMessages,
          PermissionsBitField.Flags.EmbedLinks,
          PermissionsBitField.Flags.Connect,
          PermissionsBitField.Flags.Speak,
          PermissionsBitField.Flags.MoveMembers,
          PermissionsBitField.Flags.MentionEveryone,
        ],
      });
    }
    return overwrites;
  }

  if (tier === "voice") {
    overwrites.push({
      id: everyoneId,
      type: OverwriteType.Role,
      deny: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect],
    });
    for (const entry of resolveChannelRoleAccess("voice", mapping)) {
      overwrites.push({
        id: entry.roleId,
        type: OverwriteType.Role,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.Connect,
          PermissionsBitField.Flags.Speak,
          PermissionsBitField.Flags.Stream,
          PermissionsBitField.Flags.UseVAD,
        ],
      });
    }
    if (botId) {
      overwrites.push({
        id: botId,
        type: OverwriteType.Member,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.ManageChannels,
          PermissionsBitField.Flags.Connect,
          PermissionsBitField.Flags.Speak,
          PermissionsBitField.Flags.MoveMembers,
        ],
      });
    }
    return overwrites;
  }

  if (tier === "public_apply") {
    overwrites.push({
      id: everyoneId,
      type: OverwriteType.Role,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.ReadMessageHistory,
      ],
      deny: [
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.SendMessagesInThreads,
        PermissionsBitField.Flags.CreatePublicThreads,
        PermissionsBitField.Flags.CreatePrivateThreads,
        PermissionsBitField.Flags.AddReactions,
      ],
    });
    for (const entry of resolveChannelRoleAccess("public_apply", mapping)) {
      overwrites.push({
        id: entry.roleId,
        type: OverwriteType.Role,
        deny: [PermissionsBitField.Flags.SendMessages],
      });
    }
  } else if (tier === "staff") {
    overwrites.push({
      id: everyoneId,
      type: OverwriteType.Role,
      deny: [PermissionsBitField.Flags.ViewChannel],
    });
    for (const entry of resolveChannelRoleAccess("staff", mapping)) {
      overwrites.push(
        entry.mode === "allow"
          ? {
              id: entry.roleId,
              type: OverwriteType.Role,
              allow: [
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.SendMessages,
                PermissionsBitField.Flags.ReadMessageHistory,
              ],
            }
          : {
              id: entry.roleId,
              type: OverwriteType.Role,
              deny: [PermissionsBitField.Flags.ViewChannel],
            }
      );
    }
  } else {
    overwrites.push({
      id: everyoneId,
      type: OverwriteType.Role,
      deny: [PermissionsBitField.Flags.ViewChannel],
    });
    for (const entry of resolveChannelRoleAccess("clan", mapping)) {
      overwrites.push({
        id: entry.roleId,
        type: OverwriteType.Role,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
        ],
      });
    }
  }

  if (botId) {
    overwrites.push({
      id: botId,
      type: OverwriteType.Member,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.EmbedLinks,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.ReadMessageHistory,
        PermissionsBitField.Flags.MentionEveryone,
      ],
    });
  }

  return overwrites;
}

export type SetupChannelKey =
  | "announcements"
  | "raidAlert"
  | "heists"
  | "bizwars"
  | "stash"
  | "streams"
  | "applications"
  | "applicationsReview";

export async function autoProvisionGuildLayout(
  guild: Guild,
  options: {
    clanName?: string;
    defaultLang?: SupportedLang;
    streamsEnabled?: boolean;
    kickMode?: "roles" | "guild";
    roleIds?: Partial<Record<ClanRank, string>>;
    channelIds?: Partial<Record<SetupChannelKey, string>>;
    actorDiscordId?: string;
  }
) {
  const db = getDb();
  const layout = await loadDiscordLayout();
  const { settings: existingSettings } = await ensureActiveSeasonAndSettings(guild.id, db);
  await guild.roles.fetch();
  await guild.channels.fetch();

  const savedRoleByKey: Record<string, string | null> = {
    leader: existingSettings.leaderRoleId,
    officer: existingSettings.officerRoleId,
    fighter: existingSettings.fighterRoleId,
    recruit: existingSettings.recruitRoleId,
  };

  const resolvedRoles: Record<string, string> = {};
  for (const r of layout.roles) {
    const providedId = options.roleIds?.[r.key as ClanRank];
    if (providedId && guild.roles.cache.has(providedId)) {
      resolvedRoles[r.key] = providedId;
      continue;
    }
    const savedId = savedRoleByKey[r.key];
    if (savedId && guild.roles.cache.has(savedId)) {
      resolvedRoles[r.key] = savedId;
      continue;
    }
    const existing = guild.roles.cache.find(
      (gr) => gr.name.toLowerCase() === r.name.toLowerCase()
    );
    if (existing) {
      resolvedRoles[r.key] = existing.id;
    } else {
      const created = await guild.roles.create({
        name: r.name,
        colors: { primaryColor: Number.parseInt(r.color.replace("#", ""), 16) },
        hoist: Boolean(r.hoist),
        reason: "RobRun Clan Kit /setup",
      });
      resolvedRoles[r.key] = created.id;
    }
  }

  const roleMapping: RoleMappingConfig = {
    leaderRoleId: resolvedRoles.leader ?? null,
    officerRoleId: resolvedRoles.officer ?? null,
    fighterRoleId: resolvedRoles.fighter ?? null,
    recruitRoleId: resolvedRoles.recruit ?? null,
  };

  let category = guild.channels.cache.find(
    (c): c is CategoryChannel =>
      c.type === ChannelType.GuildCategory && c.name === layout.categoryName
  );
  const categoryOverwrites = buildPermissionOverwrites(guild, roleMapping, "category");
  if (!category) {
    category = await guild.channels.create({
      name: layout.categoryName,
      type: ChannelType.GuildCategory,
      permissionOverwrites: categoryOverwrites,
      reason: "RobRun Clan Kit /setup",
    });
  } else {
    await category.permissionOverwrites.set(categoryOverwrites, "RobRun Clan Kit /setup");
  }

  const savedChannelByKey: Record<string, string | null> = {
    announcements: existingSettings.announcementsChannelId,
    raidAlert: existingSettings.raidAlertChannelId,
    heists: existingSettings.heistsChannelId,
    bizwars: existingSettings.bizwarsChannelId,
    stash: existingSettings.stashChannelId,
    streams: existingSettings.streamsChannelId,
    applications: existingSettings.applicationsChannelId,
    applicationsReview: existingSettings.applicationsReviewChannelId,
  };

  const resolvedChannels: Record<string, string | null> = {};
  for (const ch of layout.channels) {
    const channelKey = ch.key as SetupChannelKey;
    const providedId = options.channelIds?.[channelKey];
    if (ch.optional && !options.streamsEnabled) {
      resolvedChannels[ch.key] = providedId ?? savedChannelByKey[ch.key] ?? null;
      continue;
    }

    const tier: ChannelAccessTier = ch.access ?? "clan";
    const overwrites = buildPermissionOverwrites(guild, roleMapping, tier);

    let targetChannel =
      (providedId ? guild.channels.cache.get(providedId) : undefined) ??
      (savedChannelByKey[ch.key] ? guild.channels.cache.get(savedChannelByKey[ch.key]!) : undefined) ??
      guild.channels.cache.find(
        (gc) =>
          gc.type === ChannelType.GuildText &&
          (gc.name === ch.name || gc.name.endsWith(ch.name.replace(/^[^-]+-/, "")))
      );

    if (targetChannel && targetChannel.type === ChannelType.GuildText) {
      if (ch.outsideCategory && targetChannel.parentId === category.id) {
        await targetChannel
          .setParent(null, {
            lockPermissions: false,
            reason: "Keep application channel outside closed HQ category",
          })
          .catch(() => null);
      }
      await targetChannel.permissionOverwrites.set(overwrites, "RobRun Clan Kit /setup");
      resolvedChannels[ch.key] = targetChannel.id;
    } else {
      const created = await guild.channels.create({
        name: ch.name,
        type: ChannelType.GuildText,
        parent: ch.outsideCategory ? undefined : category.id,
        topic: ch.topic,
        permissionOverwrites: overwrites,
        reason: "RobRun Clan Kit /setup",
      });
      resolvedChannels[ch.key] = created.id;
    }
  }

  const trimmedClanName = options.clanName?.trim();
  const finalClanName =
    trimmedClanName && trimmedClanName.length > 0
      ? trimmedClanName
      : existingSettings.clanName ?? guild.name;
  const finalLang: SupportedLang = options.defaultLang ?? (existingSettings.defaultLang === "en" ? "en" : "ru");

  const [updated] = await db
    .update(clanSettings)
    .set({
      clanName: finalClanName,
      defaultLang: finalLang,
      leaderRoleId: resolvedRoles.leader ?? null,
      officerRoleId: resolvedRoles.officer ?? null,
      fighterRoleId: resolvedRoles.fighter ?? null,
      recruitRoleId: resolvedRoles.recruit ?? null,
      announcementsChannelId: resolvedChannels.announcements ?? null,
      raidAlertChannelId: resolvedChannels.raidAlert ?? null,
      heistsChannelId: resolvedChannels.heists ?? null,
      bizwarsChannelId: resolvedChannels.bizwars ?? null,
      stashChannelId: resolvedChannels.stash ?? null,
      streamsChannelId: resolvedChannels.streams ?? null,
      applicationsChannelId: resolvedChannels.applications ?? null,
      applicationsReviewChannelId: resolvedChannels.applicationsReview ?? null,
      kickMode: options.kickMode ?? existingSettings.kickMode ?? "roles",
      streamsEnabled: options.streamsEnabled ?? existingSettings.streamsEnabled,
      setupCompleted: true,
      updatedAt: new Date(),
    })
    .where(eq(clanSettings.guildId, guild.id))
    .returning();

  let finalSettings = updated!;

  // Publish or refresh pinned recruitment panel in 📝-apply
  if (resolvedChannels.applications) {
    const appChannel = await guild.channels.fetch(resolvedChannels.applications).catch(() => null);
    if (appChannel && appChannel.isTextBased()) {
      const tc = appChannel as TextChannel;
      const panelPayload = buildRecruitmentPanelMessage(finalClanName, finalLang);
      let panelMessageId = existingSettings.applicationsPanelMessageId;
      let edited = false;

      if (panelMessageId && existingSettings.applicationsChannelId === tc.id) {
        const existingMsg = await tc.messages.fetch(panelMessageId).catch(() => null);
        if (existingMsg) {
          await existingMsg.edit(panelPayload).catch(() => null);
          edited = true;
        }
      }

      if (!edited) {
        const sent = await tc.send(panelPayload);
        await sent.pin().catch(() => null);
        panelMessageId = sent.id;
        const [withPanel] = await db
          .update(clanSettings)
          .set({ applicationsPanelMessageId: panelMessageId, updatedAt: new Date() })
          .where(eq(clanSettings.guildId, guild.id))
          .returning();
        if (withPanel) finalSettings = withPanel;
      }
    }
  }

  // Promote the setup caller to Leader in Discord & DB so they aren't locked out
  if (options.actorDiscordId) {
    await syncMemberDiscordRole(guild, options.actorDiscordId, "leader").catch((err) => {
      console.warn("[bot] Failed to assign Leader role to setup actor:", (err as Error).message);
    });
    const actorMember = await guild.members.fetch(options.actorDiscordId).catch(() => null);
    if (actorMember) {
      await db
        .insert(users)
        .values({
          discordId: actorMember.id,
          username: actorMember.user.username,
          displayName: actorMember.displayName,
          avatarUrl: actorMember.user.displayAvatarURL(),
          rank: "leader",
          lang: finalLang,
        })
        .onConflictDoUpdate({
          target: users.discordId,
          set: {
            username: actorMember.user.username,
            displayName: actorMember.displayName,
            avatarUrl: actorMember.user.displayAvatarURL(),
            rank: "leader",
            kickedAt: null,
            kickReason: null,
            kickedByUserId: null,
            bannedAt: null,
            banReason: null,
            bannedByUserId: null,
            updatedAt: new Date(),
          },
        });
    }
  }

  await emitRealtimeEvent({ topic: "season" });
  await emitRealtimeEvent({ topic: "roster" });

  return finalSettings;
}

export async function syncMemberDiscordRole(
  guild: Guild,
  discordId: string,
  targetRank: ClanRank
) {
  if (discordId === guild.ownerId && targetRank !== "leader") {
    throw new Error("OWNER_IMMUTABLE: Cannot downgrade the Discord server owner below Leader");
  }

  const db = getDb();
  const { settings } = await ensureActiveSeasonAndSettings(guild.id, db);
  const mapping: RoleMappingConfig = {
    leaderRoleId: settings.leaderRoleId,
    officerRoleId: settings.officerRoleId,
    fighterRoleId: settings.fighterRoleId,
    recruitRoleId: settings.recruitRoleId,
  };

  const targetRoleId = getRoleIdForRank(targetRank, mapping);
  if (!targetRoleId) {
    throw new Error(`Discord role for rank "${targetRank}" is not configured. Run /setup first.`);
  }

  const member = await guild.members.fetch(discordId);
  const allClanRoleIds = getAllMappedRoleIds(mapping);
  const toRemove = allClanRoleIds.filter(
    (roleId) => roleId !== targetRoleId && member.roles.cache.has(roleId)
  );

  // Add new role BEFORE removing previous roles so access is never momentarily lost
  if (!member.roles.cache.has(targetRoleId)) {
    await member.roles.add(targetRoleId, `RobRun rank sync -> ${targetRank}`);
  }
  if (toRemove.length > 0) {
    await member.roles.remove(toRemove, `RobRun rank sync -> ${targetRank}`);
  }

  return { synced: true, targetRoleId };
}

async function getApplicantKickHistory(discordId: string) {
  const db = getDb();
  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.discordId, discordId))
    .limit(1);

  const logs = await db
    .select()
    .from(auditLogs)
    .where(
      userRow
        ? and(
            inArray(auditLogs.action, ["member_kicked", "member_permabanned"]),
            eq(auditLogs.targetUserId, userRow.id)
          )
        : and(
            inArray(auditLogs.action, ["member_kicked", "member_permabanned"]),
            sql`${auditLogs.detailsJson}->>'discordId' = ${discordId}`
          )
    );

  let lastKickedByName: string | null = null;
  if (userRow?.kickedByUserId) {
    const [kicker] = await db
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, userRow.kickedByUserId))
      .limit(1);
    lastKickedByName = kicker?.displayName ?? null;
  }

  return {
    kickCount: logs.length,
    lastKickReason: userRow?.kickReason ?? null,
    lastKickedByName,
    lastKickAt: userRow?.kickedAt?.toISOString() ?? null,
    isBanned: Boolean(userRow?.bannedAt),
  };
}

export async function submitClanApplication(
  guild: Guild,
  member: GuildMember,
  formData: CreateApplicationInput,
  appUrl: string
) {
  const db = getDb();
  const { settings } = await ensureActiveSeasonAndSettings(guild.id, db);
  const lang = (settings.defaultLang as SupportedLang) || "ru";

  const currentRank = resolveRankFromDiscordRoles(
    member.roles.cache.map((r) => r.id),
    {
      leaderRoleId: settings.leaderRoleId,
      officerRoleId: settings.officerRoleId,
      fighterRoleId: settings.fighterRoleId,
      recruitRoleId: settings.recruitRoleId,
    },
    member.id === guild.ownerId
  );

  const [existingUser] = await db
    .select()
    .from(users)
    .where(eq(users.discordId, member.id))
    .limit(1);

  if (existingUser?.bannedAt) {
    return {
      ok: false as const,
      code: "PERMANENTLY_BANNED" as const,
      banReason: existingUser.banReason,
    };
  }

  if (currentRank) {
    return { ok: false as const, code: "ALREADY_IN_CLAN" as const, rank: currentRank };
  }

  const [existingPending] = await db
    .select()
    .from(clanApplications)
    .where(
      and(
        eq(clanApplications.guildId, guild.id),
        eq(clanApplications.applicantDiscordId, member.id),
        eq(clanApplications.status, "pending")
      )
    )
    .limit(1);

  if (existingPending) {
    return {
      ok: false as const,
      code: "DUPLICATE_PENDING" as const,
      applicationId: existingPending.id,
    };
  }

  const [created] = await db
    .insert(clanApplications)
    .values({
      guildId: guild.id,
      applicantDiscordId: member.id,
      applicantUsername: member.user.username,
      applicantDisplayName: member.displayName,
      inGameNick: formData.inGameNick,
      hoursAndVeteran: formData.hoursAndVeteran,
      playstyleAndPrime: formData.playstyleAndPrime,
      referralNote: formData.referralNote?.trim() || null,
      status: "pending",
    })
    .returning();

  let finalApp = created!;
  const kickHistory = await getApplicantKickHistory(member.id);

  if (settings.applicationsReviewChannelId) {
    const ch = await guild.channels
      .fetch(settings.applicationsReviewChannelId)
      .catch(() => null);
    if (ch && ch.isTextBased()) {
      const payload = buildApplicationReviewMessage(
        { ...finalApp, kickHistory },
        lang,
        appUrl
      );
      const sent = await (ch as TextChannel).send(payload);
      const [updatedApp] = await db
        .update(clanApplications)
        .set({
          discordReviewChannelId: ch.id,
          discordReviewMessageId: sent.id,
        })
        .where(eq(clanApplications.id, finalApp.id))
        .returning();
      if (updatedApp) finalApp = updatedApp;
    }
  }

  await emitRealtimeEvent({ topic: "applications" });

  return { ok: true as const, application: finalApp };
}

export async function reviewClanApplication(
  guild: Guild,
  params: {
    applicationId: number;
    decision: "approve" | "reject" | "reject_ban";
    assignedRank?: "recruit" | "fighter";
    reason?: string;
    actorUserId?: number | null;
    actorDiscordId?: string | null;
  },
  appUrl: string
) {
  const db = getDb();
  const { settings } = await ensureActiveSeasonAndSettings(guild.id, db);
  const lang = (settings.defaultLang as SupportedLang) || "ru";
  const isRu = lang === "ru";

  // Verify Officer+ permission (and Leader for reject_ban) when actor info is supplied
  let actorRank: ClanRank | null = null;
  if (params.actorUserId) {
    const [actor] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, params.actorUserId), isNull(users.kickedAt), isNull(users.bannedAt)))
      .limit(1);
    if (!actor || !canKickMembers(actor.rank as ClanRank)) {
      return { ok: false as const, code: "FORBIDDEN" as const, error: "Insufficient permissions" };
    }
    actorRank = actor.rank as ClanRank;
  } else if (params.actorDiscordId) {
    const actorMember = await guild.members.fetch(params.actorDiscordId).catch(() => null);
    actorRank = actorMember
      ? resolveRankFromDiscordRoles(
          actorMember.roles.cache.map((r) => r.id),
          {
            leaderRoleId: settings.leaderRoleId,
            officerRoleId: settings.officerRoleId,
            fighterRoleId: settings.fighterRoleId,
            recruitRoleId: settings.recruitRoleId,
          },
          actorMember.id === guild.ownerId
        )
      : null;
    if (!actorRank || !canKickMembers(actorRank)) {
      return { ok: false as const, code: "FORBIDDEN" as const, error: "Insufficient permissions" };
    }
  }

  if (params.decision === "reject_ban") {
    if (actorRank && !canManagePermabans(actorRank)) {
      return {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Only Leader can permanently ban applicants",
      };
    }
    if (!params.reason || params.reason.trim().length < 2) {
      return {
        ok: false as const,
        code: "BAD_REQUEST" as const,
        error: "Ban reason is required (min 2 characters)",
      };
    }
  }

  const [existingApp] = await db
    .select()
    .from(clanApplications)
    .where(and(eq(clanApplications.id, params.applicationId), eq(clanApplications.guildId, guild.id)))
    .limit(1);

  if (!existingApp || existingApp.status !== "pending") {
    return {
      ok: false as const,
      code: "NOT_PENDING_OR_NOT_FOUND" as const,
      error: "Application not found or already reviewed",
    };
  }

  if (params.decision === "approve") {
    const [bannedCheck] = await db
      .select({ bannedAt: users.bannedAt })
      .from(users)
      .where(eq(users.discordId, existingApp.applicantDiscordId))
      .limit(1);
    if (bannedCheck?.bannedAt) {
      return {
        ok: false as const,
        code: "PERMANENTLY_BANNED" as const,
        error: "Applicant is permanently banned. Leader must unban first.",
      };
    }
  }

  const assignedRank = params.assignedRank ?? "recruit";
  const nextStatus = params.decision === "approve" ? "approved" : "rejected";
  const rejectionReason =
    params.decision === "reject" || params.decision === "reject_ban"
      ? params.reason?.trim() || null
      : null;

  const [claimed] = await db
    .update(clanApplications)
    .set({
      status: nextStatus,
      assignedRank: params.decision === "approve" ? assignedRank : null,
      rejectionReason,
      reviewedByDiscordId: params.actorDiscordId ?? null,
      reviewedByUserId: params.actorUserId ?? null,
      reviewedAt: new Date(),
    })
    .where(
      and(
        eq(clanApplications.id, params.applicationId),
        eq(clanApplications.guildId, guild.id),
        eq(clanApplications.status, "pending")
      )
    )
    .returning();

  if (!claimed) {
    return {
      ok: false as const,
      code: "NOT_PENDING_OR_NOT_FOUND" as const,
      error: "Application not found or already reviewed",
    };
  }

  const rollbackClaim = async () => {
    await db
      .update(clanApplications)
      .set({
        status: "pending",
        assignedRank: null,
        rejectionReason: null,
        reviewedByDiscordId: null,
        reviewedByUserId: null,
        reviewedAt: null,
      })
      .where(eq(clanApplications.id, claimed.id));
  };

  let targetUserId: number | null = null;
  if (params.decision === "approve") {
    try {
      await syncMemberDiscordRole(guild, claimed.applicantDiscordId, assignedRank);
    } catch (err) {
      await rollbackClaim();
      return {
        ok: false as const,
        code: "DISCORD_SYNC_FAILED" as const,
        error: (err as Error).message,
      };
    }

    const member = await guild.members.fetch(claimed.applicantDiscordId).catch(() => null);
    const avatarUrl = member?.user.displayAvatarURL() ?? null;
    const displayName = member?.displayName ?? claimed.applicantDisplayName;
    const username = member?.user.username ?? claimed.applicantUsername;

    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.discordId, claimed.applicantDiscordId))
      .limit(1);

    if (existingUser) {
      const [updatedUser] = await db
        .update(users)
        .set({
          username,
          displayName,
          avatarUrl,
          rank: assignedRank,
          kickedAt: null,
          kickReason: null,
          kickedByUserId: null,
          bannedAt: null,
          banReason: null,
          bannedByUserId: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingUser.id))
        .returning();
      targetUserId = updatedUser?.id ?? existingUser.id;
    } else {
      const [createdUser] = await db
        .insert(users)
        .values({
          discordId: claimed.applicantDiscordId,
          username,
          displayName,
          avatarUrl,
          rank: assignedRank,
          lang: settings.defaultLang,
        })
        .returning();
      targetUserId = createdUser?.id ?? null;
    }

    await db.insert(auditLogs).values({
      action: "application_approved",
      actorUserId: params.actorUserId ?? null,
      targetUserId,
      detailsJson: {
        applicationId: claimed.id,
        applicantDiscordId: claimed.applicantDiscordId,
        assignedRank,
      },
    });
  } else if (params.decision === "reject_ban") {
    try {
      await permabanMemberEverywhere(
        guild,
        claimed.applicantDiscordId,
        rejectionReason ?? "Permanently banned on application review",
        params.actorUserId ?? null,
        {
          fallbackUsername: claimed.applicantUsername,
          fallbackDisplayName: claimed.applicantDisplayName,
          appUrl,
        }
      );
    } catch (err) {
      await rollbackClaim();
      return {
        ok: false as const,
        code: "DISCORD_BAN_FAILED" as const,
        error: (err as Error).message,
      };
    }

    await db.insert(auditLogs).values({
      action: "application_rejected",
      actorUserId: params.actorUserId ?? null,
      targetUserId: null,
      detailsJson: {
        applicationId: claimed.id,
        applicantDiscordId: claimed.applicantDiscordId,
        reason: rejectionReason,
        permanentBan: true,
      },
    });
  } else {
    await db.insert(auditLogs).values({
      action: "application_rejected",
      actorUserId: params.actorUserId ?? null,
      targetUserId: null,
      detailsJson: {
        applicationId: claimed.id,
        applicantDiscordId: claimed.applicantDiscordId,
        reason: rejectionReason,
      },
    });
  }

  const kickHistory = await getApplicantKickHistory(claimed.applicantDiscordId);

  // Update review embed in 📋-applications-review
  const reviewChannelId = claimed.discordReviewChannelId || settings.applicationsReviewChannelId;
  if (reviewChannelId && claimed.discordReviewMessageId) {
    const ch = await guild.channels.fetch(reviewChannelId).catch(() => null);
    if (ch && ch.isTextBased()) {
      const msg = await (ch as TextChannel).messages
        .fetch(claimed.discordReviewMessageId)
        .catch(() => null);
      if (msg) {
        await msg
          .edit(buildApplicationReviewMessage({ ...claimed, kickHistory }, lang, appUrl))
          .catch(() => null);
      }
    }
  }

  // Notify applicant via DM (best-effort)
  const dmText =
    params.decision === "approve"
      ? isRu
        ? `🎉 Ваша заявка #${claimed.id} в клан **${settings.clanName}** одобрена! Выдан ранг \`${assignedRank}\`.\nВеб-штаб: ${appUrl}`
        : `🎉 Your application #${claimed.id} to **${settings.clanName}** was approved! Assigned rank: \`${assignedRank}\`.\nWeb HQ: ${appUrl}`
      : isRu
      ? `Ваша заявка #${claimed.id} в клан **${settings.clanName}** отклонена.${
          rejectionReason ? `\nПричина: ${rejectionReason}` : ""
        }`
      : `Your application #${claimed.id} to **${settings.clanName}** was rejected.${
          rejectionReason ? `\nReason: ${rejectionReason}` : ""
        }`;

  await guild.client.users.send(claimed.applicantDiscordId, dmText).catch(() => null);

  await emitRealtimeEvent({ topic: "applications" });
  if (params.decision !== "reject") {
    await emitRealtimeEvent({ topic: "roster" });
  }

  return { ok: true as const, application: claimed };
}

export async function cleanupOperationVoiceChannel(
  guild: Guild,
  operationId: number
) {
  const db = getDb();
  const [op] = await db
    .select({
      id: operations.id,
      discordVoiceChannelId: operations.discordVoiceChannelId,
    })
    .from(operations)
    .where(eq(operations.id, operationId))
    .limit(1);

  if (!op?.discordVoiceChannelId) return false;

  const ch = await guild.channels.fetch(op.discordVoiceChannelId).catch(() => null);
  if (ch) {
    await ch.delete("Operation completed or cancelled").catch((err) => {
      console.warn(
        `[bot] Could not delete voice channel ${op.discordVoiceChannelId}:`,
        (err as Error).message
      );
    });
  }

  await db
    .update(operations)
    .set({ discordVoiceChannelId: null })
    .where(eq(operations.id, op.id));

  return true;
}

export async function revokeMemberInDb(
  guild: Guild,
  discordId: string,
  reason: string,
  actorUserId?: number | null,
  appUrl?: string
) {
  const db = getDb();
  const { settings } = await ensureActiveSeasonAndSettings(guild.id, db);
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.discordId, discordId))
    .limit(1);

  if (!user) return null;

  const [updated] = await db
    .update(users)
    .set({
      kickedAt: new Date(),
      kickReason: reason,
      kickedByUserId: actorUserId ?? null,
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, user.id), isNull(users.kickedAt)))
    .returning();

  // Remove from upcoming/open operations & re-sync their Discord embeds
  const openOps = await db
    .select({ id: operations.id })
    .from(operations)
    .where(and(eq(operations.status, "open"), gt(operations.scheduledAt, new Date())));
  if (openOps.length > 0) {
    const deletedSignups = await db
      .delete(operationSignups)
      .where(
        and(
          eq(operationSignups.userId, user.id),
          inArray(
            operationSignups.operationId,
            openOps.map((o) => o.id)
          )
        )
      )
      .returning({ operationId: operationSignups.operationId });

    if (appUrl && deletedSignups.length > 0) {
      const uniqueOpIds = Array.from(new Set(deletedSignups.map((s) => s.operationId)));
      for (const opId of uniqueOpIds) {
        await syncOperationEmbed(guild, opId, appUrl).catch(() => null);
      }
    }
  }

  // Put active stream offline & update Discord announcement
  const liveStreams = await db
    .select()
    .from(streamChannels)
    .where(eq(streamChannels.userId, user.id));
  for (const st of liveStreams) {
    if (st.discordMessageId && settings.streamsChannelId) {
      const ch = await guild.channels.fetch(settings.streamsChannelId).catch(() => null);
      if (ch && ch.isTextBased()) {
        const msg = await (ch as TextChannel).messages.fetch(st.discordMessageId).catch(() => null);
        if (msg) {
          await msg
            .edit(
              buildStreamAnnouncement(
                st.handle || user.displayName,
                st.platform,
                st.channelUrl,
                st.lastTitle,
                (settings.defaultLang as SupportedLang) || "ru",
                { isOffline: true }
              )
            )
            .catch(() => null);
        }
      }
    }
    await db
      .update(streamChannels)
      .set({ isLive: false, discordMessageId: null })
      .where(eq(streamChannels.id, st.id));
  }

  if (updated) {
    await db.insert(auditLogs).values({
      action: "member_kicked",
      actorUserId: actorUserId ?? null,
      targetUserId: user.id,
      detailsJson: { reason, discordId },
    });
  }

  await emitRealtimeEvent({ topic: "roster" });
  await emitRealtimeEvent({ topic: "operations" });

  return updated ?? user;
}

async function assertCanManageTargetInGuild(
  guild: Guild,
  targetDiscordId: string,
  actorUserId?: number | null
) {
  if (targetDiscordId === guild.ownerId) {
    throw new Error("FORBIDDEN_TARGET: Cannot kick or ban the Discord server owner");
  }

  const db = getDb();
  const { settings } = await ensureActiveSeasonAndSettings(guild.id, db);
  const mapping: RoleMappingConfig = {
    leaderRoleId: settings.leaderRoleId,
    officerRoleId: settings.officerRoleId,
    fighterRoleId: settings.fighterRoleId,
    recruitRoleId: settings.recruitRoleId,
  };

  let actorRank: ClanRank | null = null;
  let actorDiscordId: string | null = null;
  if (actorUserId) {
    const [actor] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, actorUserId), isNull(users.kickedAt), isNull(users.bannedAt)))
      .limit(1);
    if (!actor || !canKickMembers(actor.rank as ClanRank)) {
      throw new Error("FORBIDDEN: Insufficient permissions");
    }
    actorRank = actor.rank as ClanRank;
    actorDiscordId = actor.discordId;
  }

  const [targetDb] = await db
    .select()
    .from(users)
    .where(eq(users.discordId, targetDiscordId))
    .limit(1);

  if (actorRank && targetDb) {
    if (
      !canManageMemberTarget(
        actorRank,
        targetDb.rank as ClanRank,
        actorDiscordId === targetDiscordId
      )
    ) {
      throw new Error("FORBIDDEN_TARGET: Insufficient rank to manage this member");
    }
  }

  const discordMember = await guild.members.fetch(targetDiscordId).catch(() => null);
  if (actorRank && discordMember) {
    const targetDiscordRank = resolveRankFromDiscordRoles(
      discordMember.roles.cache.map((r) => r.id),
      mapping,
      discordMember.id === guild.ownerId
    );
    if (
      targetDiscordRank &&
      !canManageMemberTarget(
        actorRank,
        targetDiscordRank,
        actorDiscordId === targetDiscordId
      )
    ) {
      throw new Error("FORBIDDEN_TARGET: Insufficient rank to manage target's Discord role");
    }
  }

  return { settings, mapping, targetDb, discordMember, actorRank };
}

export async function kickMemberEverywhere(
  guild: Guild,
  targetDiscordId: string,
  reason: string,
  actorUserId?: number | null,
  appUrl?: string
) {
  const db = getDb();
  const { settings, targetDb, discordMember } = await assertCanManageTargetInGuild(
    guild,
    targetDiscordId,
    actorUserId
  );

  // Execute Discord kick / role strip BEFORE revoking in DB so 403/50013 prevents DB divergence
  if (discordMember) {
    if (settings.kickMode === "guild") {
      await discordMember.kick(reason);
    } else {
      const roleIds = [
        settings.leaderRoleId,
        settings.officerRoleId,
        settings.fighterRoleId,
        settings.recruitRoleId,
      ].filter((r): r is string => Boolean(r));
      if (roleIds.length > 0) {
        await discordMember.roles.remove(roleIds, reason);
      }
    }
  } else {
    // Verify whether missing from guild (10007 Unknown Member) vs permission/network error
    try {
      await guild.members.fetch({ user: targetDiscordId, force: true });
    } catch (err) {
      const code = (err as { code?: number }).code;
      if (code !== 10007) {
        throw err;
      }
    }
  }

  if (!targetDb) {
    await db
      .insert(users)
      .values({
        discordId: targetDiscordId,
        username: discordMember?.user.username ?? targetDiscordId,
        displayName: discordMember?.displayName ?? targetDiscordId,
        avatarUrl: discordMember?.user.displayAvatarURL() ?? null,
        rank: "recruit",
        lang: (settings.defaultLang as SupportedLang) || "ru",
      })
      .onConflictDoNothing();
  }

  return revokeMemberInDb(guild, targetDiscordId, reason, actorUserId, appUrl);
}

export async function permabanMemberEverywhere(
  guild: Guild,
  targetDiscordId: string,
  reason: string,
  actorUserId?: number | null,
  options?: {
    fallbackUsername?: string;
    fallbackDisplayName?: string;
    appUrl?: string;
  }
) {
  const db = getDb();
  const { settings, actorRank, discordMember, targetDb } = await assertCanManageTargetInGuild(
    guild,
    targetDiscordId,
    actorUserId
  );

  if (actorRank && !canManagePermabans(actorRank)) {
    throw new Error("FORBIDDEN: Only Leader can permanently ban members");
  }

  await guild.members.ban(targetDiscordId, { reason });

  if (!targetDb) {
    await db
      .insert(users)
      .values({
        discordId: targetDiscordId,
        username:
          discordMember?.user.username ?? options?.fallbackUsername ?? targetDiscordId,
        displayName:
          discordMember?.displayName ?? options?.fallbackDisplayName ?? targetDiscordId,
        avatarUrl: discordMember?.user.displayAvatarURL() ?? null,
        rank: "recruit",
        lang: (settings.defaultLang as SupportedLang) || "ru",
      })
      .onConflictDoNothing();
  }

  await revokeMemberInDb(guild, targetDiscordId, reason, actorUserId, options?.appUrl);

  const [updated] = await db
    .update(users)
    .set({
      bannedAt: new Date(),
      banReason: reason,
      bannedByUserId: actorUserId ?? null,
      updatedAt: new Date(),
    })
    .where(eq(users.discordId, targetDiscordId))
    .returning();

  if (updated) {
    await db.insert(auditLogs).values({
      action: "member_permabanned",
      actorUserId: actorUserId ?? null,
      targetUserId: updated.id,
      detailsJson: { reason, discordId: targetDiscordId },
    });
  }

  await emitRealtimeEvent({ topic: "roster" });
  await emitRealtimeEvent({ topic: "applications" });

  return updated;
}

export async function unbanMemberEverywhere(
  guild: Guild,
  targetDiscordId: string,
  actorUserId?: number | null
) {
  const db = getDb();
  if (actorUserId) {
    const [actor] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, actorUserId), isNull(users.kickedAt), isNull(users.bannedAt)))
      .limit(1);
    if (!actor || !canManagePermabans(actor.rank as ClanRank)) {
      throw new Error("FORBIDDEN: Only Leader can unban members");
    }
  }

  try {
    await guild.bans.remove(targetDiscordId, "Unbanned by Clan Leader");
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code !== 10026) {
      throw err;
    }
  }

  const [updated] = await db
    .update(users)
    .set({
      bannedAt: null,
      banReason: null,
      bannedByUserId: null,
      updatedAt: new Date(),
    })
    .where(eq(users.discordId, targetDiscordId))
    .returning();

  if (updated) {
    await db.insert(auditLogs).values({
      action: "member_unbanned",
      actorUserId: actorUserId ?? null,
      targetUserId: updated.id,
      detailsJson: { discordId: targetDiscordId },
    });
  }

  await emitRealtimeEvent({ topic: "roster" });
  await emitRealtimeEvent({ topic: "applications" });

  return updated ?? null;
}

export async function syncOperationEmbed(
  guild: Guild,
  operationId: number,
  appUrl: string,
  options?: { createVoiceChannel?: boolean }
) {
  const db = getDb();
  const { settings } = await ensureActiveSeasonAndSettings(guild.id, db);
  const [op] = await db
    .select()
    .from(operations)
    .where(eq(operations.id, operationId))
    .limit(1);
  if (!op) return null;

  const signupsRows = await db
    .select({
      displayName: users.displayName,
      rank: users.rank,
      slotRole: operationSignups.slotRole,
      status: operationSignups.status,
      rankWarning: operationSignups.rankWarning,
    })
    .from(operationSignups)
    .innerJoin(users, eq(operationSignups.userId, users.id))
    .where(eq(operationSignups.operationId, operationId))
    .orderBy(asc(operationSignups.id));

  const targetChannelId =
    op.discordChannelId ||
    (op.type === "bizwar" ? settings.bizwarsChannelId : settings.heistsChannelId);

  if (!targetChannelId) return null;

  const channel = await guild.channels.fetch(targetChannelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return null;

  let voiceChannelId = op.discordVoiceChannelId;
  if (op.status === "open" && options?.createVoiceChannel && !voiceChannelId) {
    try {
      const parentId = (channel as TextChannel).parentId ?? undefined;
      const mapping: RoleMappingConfig = {
        leaderRoleId: settings.leaderRoleId,
        officerRoleId: settings.officerRoleId,
        fighterRoleId: settings.fighterRoleId,
        recruitRoleId: settings.recruitRoleId,
      };
      const voiceName = `🎙 ${op.title}`.slice(0, 100);
      const voiceCh = await guild.channels.create({
        name: voiceName,
        type: ChannelType.GuildVoice,
        parent: parentId,
        permissionOverwrites: buildPermissionOverwrites(guild, mapping, "voice"),
        reason: `Operation #${op.id} voice channel`,
      });
      voiceChannelId = voiceCh.id;
      await db
        .update(operations)
        .set({ discordVoiceChannelId: voiceChannelId })
        .where(eq(operations.id, op.id));
    } catch (err) {
      console.warn(
        `[bot] Could not create voice channel for op #${op.id}:`,
        (err as Error).message
      );
    }
  }

  const payload = buildOperationMessage(
    {
      id: op.id,
      type: op.type as "heist" | "bizwar" | "convoy",
      title: op.title,
      format: op.format,
      scheduledAt: op.scheduledAt,
      status: op.status,
      outcome: op.outcome,
      betAmount: op.betAmount,
      totalLootUsd: op.totalLootUsd,
      clanSharePct: op.clanSharePct,
      clanShareUsd: op.clanShareUsd,
      perMemberShareUsd: op.perMemberShareUsd,
      payoutWallet: op.payoutWallet,
      summaryNotes: op.summaryNotes,
      notes: op.notes,
      discordVoiceChannelId: voiceChannelId,
      signups: signupsRows,
    },
    (settings.defaultLang as SupportedLang) || "ru",
    appUrl
  );

  const textChannel = channel as TextChannel;
  if (op.discordMessageId) {
    try {
      const msg = await textChannel.messages.fetch(op.discordMessageId);
      await msg.edit(payload);
      return { channelId: textChannel.id, messageId: msg.id, voiceChannelId };
    } catch {
      // Message deleted in Discord -> send a fresh one
    }
  }

  const sent = await textChannel.send(payload);
  await db
    .update(operations)
    .set({ discordChannelId: textChannel.id, discordMessageId: sent.id })
    .where(eq(operations.id, op.id));

  return { channelId: textChannel.id, messageId: sent.id, voiceChannelId };
}

export async function archiveSeasonOnWipe(
  guild: Guild,
  newServerName: string,
  actorUserId?: number | null
) {
  const db = getDb();
  const { settings, activeSeason } = await ensureActiveSeasonAndSettings(guild.id, db);

  const topStats = await db
    .select({
      displayName: users.displayName,
      seasonRep: userSeasonStats.seasonRep,
      opsAttended: userSeasonStats.opsAttended,
      treasuryContributed: userSeasonStats.treasuryContributed,
    })
    .from(userSeasonStats)
    .innerJoin(users, eq(userSeasonStats.userId, users.id))
    .where(eq(userSeasonStats.seasonId, activeSeason.id))
    .orderBy(desc(userSeasonStats.seasonRep))
    .limit(5);

  const summary = {
    archivedServer: activeSeason.serverName,
    topMembers: topStats,
    archivedAt: new Date().toISOString(),
  };

  const [archived] = await db
    .update(seasons)
    .set({
      status: "archived",
      endedAt: new Date(),
      summaryJson: summary,
    })
    .where(and(eq(seasons.id, activeSeason.id), eq(seasons.status, "active")))
    .returning();

  if (!archived) {
    throw new Error("ALREADY_ARCHIVED: Current season was already wiped/archived");
  }

  // Cancel open operations of the archived season and delete their voice channels
  const staleOps = await db
    .update(operations)
    .set({ status: "cancelled" })
    .where(and(eq(operations.seasonId, activeSeason.id), eq(operations.status, "open")))
    .returning({ id: operations.id, discordVoiceChannelId: operations.discordVoiceChannelId });

  for (const staleOp of staleOps) {
    if (staleOp.discordVoiceChannelId) {
      await cleanupOperationVoiceChannel(guild, staleOp.id).catch(() => null);
    }
  }

  // Purge seasonal map markers; keep permanent markers untouched
  await db
    .delete(mapMarkers)
    .where(and(eq(mapMarkers.persistence, "seasonal"), eq(mapMarkers.seasonId, activeSeason.id)));

  const nextWipeAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const [nextSeason] = await db
    .insert(seasons)
    .values({
      seasonNumber: activeSeason.seasonNumber + 1,
      serverName: newServerName,
      wipeAt: nextWipeAt,
      status: "active",
    })
    .returning();

  await db.insert(auditLogs).values({
    action: "season_wipe",
    actorUserId: actorUserId ?? null,
    detailsJson: {
      previousSeasonId: activeSeason.id,
      newSeasonId: nextSeason!.id,
      newServerName,
    },
  });

  if (settings.announcementsChannelId) {
    const ch = await guild.channels.fetch(settings.announcementsChannelId).catch(() => null);
    if (ch && ch.isTextBased()) {
      const isRu = settings.defaultLang !== "en";
      const hallOfFame =
        topStats.length > 0
          ? topStats
              .map(
                (m, i) =>
                  `${i + 1}. **${m.displayName}** — ${m.seasonRep} rep · ${m.opsAttended} ops · $${m.treasuryContributed.toLocaleString("en-US")}`
              )
              .join("\n")
          : isRu
          ? "Нет записей за сезон."
          : "No seasonal records.";

      await (ch as TextChannel).send({
        content: isRu
          ? `🔄 **ВАЙП / НОВЫЙ СЕЗОН #${nextSeason!.seasonNumber}**\nПрошлый сервер \`${activeSeason.serverName}\` перенесён в архив.\n**Новый сервер клана:** \`${newServerName}\`\n\n🏆 **Доска почёта сезона #${activeSeason!.seasonNumber}:**\n${hallOfFame}`
          : `🔄 **WIPE / NEW SEASON #${nextSeason!.seasonNumber}**\nPrevious server \`${activeSeason.serverName}\` archived.\n**New Clan Server:** \`${newServerName}\`\n\n🏆 **Season #${activeSeason!.seasonNumber} Hall of Fame:**\n${hallOfFame}`,
      });
    }
  }

  await Promise.all([
    emitRealtimeEvent({ topic: "season" }),
    emitRealtimeEvent({ topic: "treasury" }),
    emitRealtimeEvent({ topic: "shipments" }),
    emitRealtimeEvent({ topic: "maps" }),
    emitRealtimeEvent({ topic: "operations" }),
    emitRealtimeEvent({ topic: "raid" }),
    emitRealtimeEvent({ topic: "roster" }),
  ]);

  return nextSeason!;
}
