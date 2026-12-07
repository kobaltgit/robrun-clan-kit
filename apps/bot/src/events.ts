import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  MessageFlags,
  ModalBuilder,
  PermissionsBitField,
  TextInputBuilder,
  TextInputStyle,
  type Client,
  type GuildMember,
  type Interaction,
  type TextChannel,
  type VoiceState,
} from "discord.js";
import {
  and,
  applyReputationDelta,
  clanApplications,
  emitRealtimeEvent,
  ensureActiveSeasonAndSettings,
  eq,
  getDb,
  gte,
  inArray,
  isNull,
  operations,
  operationSignups,
  raidAlerts,
  reputationLogs,
  sql,
  stashRequests,
  streamChannels,
  users,
} from "@robrun/db";
import {
  canKickMembers,
  canManageMemberTarget,
  canManagePermabans,
  canTriggerWipe,
  createApplicationSchema,
  isEligibleForBizwarInGame,
  REPUTATION_DELTAS,
  resolveRankFromDiscordRoles,
  type ClanRank,
  type RoleMappingConfig,
  type SupportedLang,
} from "@robrun/shared";
import {
  buildRaidAlertMessage,
  buildStashRequestMessage,
  buildStreamAnnouncement,
} from "./embeds.js";
import {
  archiveSeasonOnWipe,
  autoProvisionGuildLayout,
  kickMemberEverywhere,
  permabanMemberEverywhere,
  reviewClanApplication,
  revokeMemberInDb,
  submitClanApplication,
  syncOperationEmbed,
} from "./services/clanActions.js";

function buildApplicationModal(lang: SupportedLang) {
  const isRu = lang === "ru";
  const modal = new ModalBuilder()
    .setCustomId("apply:submit")
    .setTitle(isRu ? "Заявка на вступление в клан" : "Clan Membership Application");

  const nickInput = new TextInputBuilder()
    .setCustomId("inGameNick")
    .setLabel(isRu ? "Игровой ник / Steam" : "In-Game Nickname / Steam")
    .setStyle(TextInputStyle.Short)
    .setMinLength(2)
    .setMaxLength(64)
    .setRequired(true);

  const hoursInput = new TextInputBuilder()
    .setCustomId("hoursAndVeteran")
    .setLabel(isRu ? "Часы в ROB RUN и Veteran-допуск" : "Hours in ROB RUN & Veteran Eligibility")
    .setPlaceholder(isRu ? "Напр.: 350 ч, Veteran открыт" : "e.g. 350h, Veteran eligible")
    .setStyle(TextInputStyle.Short)
    .setMinLength(1)
    .setMaxLength(120)
    .setRequired(true);

  const playstyleInput = new TextInputBuilder()
    .setCustomId("playstyleAndPrime")
    .setLabel(isRu ? "Стиль игры и прайм-тайм (МСК / UTC)" : "Playstyle & Prime Time")
    .setPlaceholder(isRu ? "PvP / Бизвары / Фарм, онлайн 19:00–23:00 МСК" : "PvP / Bizwars / Farming, 18:00-22:00 UTC")
    .setStyle(TextInputStyle.Paragraph)
    .setMinLength(2)
    .setMaxLength(300)
    .setRequired(true);

  const referralInput = new TextInputBuilder()
    .setCustomId("referralNote")
    .setLabel(isRu ? "Кто порекомендовал (необязательно)" : "Referral / How you found us (optional)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(200)
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(nickInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(hoursInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(playstyleInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(referralInput)
  );
  return modal;
}

function buildRejectReasonModal(
  applicationId: number,
  lang: SupportedLang,
  permanent = false
) {
  const isRu = lang === "ru";
  const modal = new ModalBuilder()
    .setCustomId(
      permanent ? `app:reject_ban_modal:${applicationId}` : `app:reject_modal:${applicationId}`
    )
    .setTitle(
      permanent
        ? isRu
          ? `Отклонить + Пермбан #${applicationId}`
          : `Reject & Permaban #${applicationId}`
        : isRu
        ? `Отклонить заявку #${applicationId}`
        : `Reject Application #${applicationId}`
    );

  const reasonInput = new TextInputBuilder()
    .setCustomId("reason")
    .setLabel(
      permanent
        ? isRu
          ? "Причина перманентного бана (обязательно)"
          : "Permanent ban reason (required)"
        : isRu
        ? "Причина отказа (необязательно)"
        : "Rejection reason (optional)"
    )
    .setStyle(TextInputStyle.Paragraph)
    .setMinLength(permanent ? 2 : 0)
    .setMaxLength(300)
    .setRequired(permanent);

  modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(reasonInput));
  return modal;
}

async function checkCanApply(member: GuildMember, lang: SupportedLang) {
  const db = getDb();
  const { settings } = await ensureActiveSeasonAndSettings(member.guild.id, db);
  const isRu = lang === "ru";

  const [existingUser] = await db
    .select({ bannedAt: users.bannedAt, banReason: users.banReason })
    .from(users)
    .where(eq(users.discordId, member.id))
    .limit(1);

  if (existingUser?.bannedAt) {
    return {
      allowed: false as const,
      message: isRu
        ? `Вы находитесь в перманентном бане клана${existingUser.banReason ? ` (${existingUser.banReason})` : ""}.`
        : `You are permanently banned from this clan${existingUser.banReason ? ` (${existingUser.banReason})` : ""}.`,
    };
  }

  const currentRank = resolveRankFromDiscordRoles(
    member.roles.cache.map((r) => r.id),
    {
      leaderRoleId: settings.leaderRoleId,
      officerRoleId: settings.officerRoleId,
      fighterRoleId: settings.fighterRoleId,
      recruitRoleId: settings.recruitRoleId,
    },
    member.id === member.guild.ownerId
  );

  if (currentRank) {
    return {
      allowed: false as const,
      message: isRu
        ? `Вы уже состоите в клане (ранг: \`${currentRank}\`).`
        : `You are already a clan member (rank: \`${currentRank}\`).`,
    };
  }

  const [existingPending] = await db
    .select()
    .from(clanApplications)
    .where(
      and(
        eq(clanApplications.guildId, member.guild.id),
        eq(clanApplications.applicantDiscordId, member.id),
        eq(clanApplications.status, "pending")
      )
    )
    .limit(1);

  if (existingPending) {
    return {
      allowed: false as const,
      message: isRu
        ? `Ваша заявка #${existingPending.id} уже на рассмотрении у офицеров.`
        : `Your application #${existingPending.id} is already pending officer review.`,
    };
  }

  return { allowed: true as const };
}

async function requireClanMember(member: GuildMember, lang: SupportedLang) {
  const db = getDb();
  const { settings } = await ensureActiveSeasonAndSettings(member.guild.id, db);
  const isRu = lang === "ru";
  const mapping: RoleMappingConfig = {
    leaderRoleId: settings.leaderRoleId,
    officerRoleId: settings.officerRoleId,
    fighterRoleId: settings.fighterRoleId,
    recruitRoleId: settings.recruitRoleId,
  };

  const discordRank = resolveRankFromDiscordRoles(
    member.roles.cache.map((r) => r.id),
    mapping,
    member.id === member.guild.ownerId
  );

  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.discordId, member.id))
    .limit(1);

  if (existing?.bannedAt) {
    return {
      ok: false as const,
      message: isRu
        ? "Вы находитесь в перманентном бане клана."
        : "You are permanently banned from Clan HQ.",
    };
  }
  if (existing?.kickedAt) {
    return {
      ok: false as const,
      message: isRu
        ? "Ваш доступ к штабу клана был отозван."
        : "Your Clan HQ access has been revoked.",
    };
  }
  if (!discordRank) {
    return {
      ok: false as const,
      message: isRu
        ? "Эта команда доступна только участникам клана с активной ролью."
        : "This command is only available to active clan members.",
    };
  }

  if (existing) {
    const needsUpdate =
      existing.rank !== discordRank ||
      existing.username !== member.user.username ||
      existing.displayName !== member.displayName;
    if (needsUpdate) {
      const [updated] = await db
        .update(users)
        .set({
          rank: discordRank,
          username: member.user.username,
          displayName: member.displayName,
          avatarUrl: member.user.displayAvatarURL(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      return { ok: true as const, user: updated!, rank: discordRank };
    }
    return { ok: true as const, user: existing, rank: discordRank };
  }

  const [created] = await db
    .insert(users)
    .values({
      discordId: member.id,
      username: member.user.username,
      displayName: member.displayName,
      avatarUrl: member.user.displayAvatarURL(),
      rank: discordRank,
      lang: settings.defaultLang,
    })
    .returning();

  return { ok: true as const, user: created!, rank: discordRank };
}

interface PendingKickConfirmation {
  actorDiscordId: string;
  targetDiscordId: string;
  targetName: string;
  reason: string;
  permanent: boolean;
  expiresAt: number;
}

export function attachBotEvents(client: Client, guildId: string, appUrl: string) {
  const pendingKicks = new Map<string, PendingKickConfirmation>();

  // Auto-kick: Discord member leaves or is kicked from the Discord server
  client.on(Events.GuildMemberRemove, async (member) => {
    if (member.guild.id !== guildId) return;
    console.log(`[bot] GuildMemberRemove -> auto-kicking ${member.id}`);
    await revokeMemberInDb(
      member.guild,
      member.id,
      "Removed from Discord guild",
      null,
      appUrl
    );
  });

  // Auto-kick / role sync: Discord member roles change
  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    if (newMember.guild.id !== guildId) return;
    const db = getDb();
    const { settings } = await ensureActiveSeasonAndSettings(guildId, db);
    if (!settings.setupCompleted) return;

    const mapping: RoleMappingConfig = {
      leaderRoleId: settings.leaderRoleId,
      officerRoleId: settings.officerRoleId,
      fighterRoleId: settings.fighterRoleId,
      recruitRoleId: settings.recruitRoleId,
    };

    const hasAnyMappedRole = Boolean(
      mapping.leaderRoleId ||
        mapping.officerRoleId ||
        mapping.fighterRoleId ||
        mapping.recruitRoleId
    );
    if (!hasAnyMappedRole) return;

    const resolved = resolveRankFromDiscordRoles(
      newMember.roles.cache.map((r) => r.id),
      mapping,
      newMember.id === newMember.guild.ownerId
    );
    const prevRank = !oldMember.partial
      ? resolveRankFromDiscordRoles(
          oldMember.roles.cache.map((r) => r.id),
          mapping,
          oldMember.id === newMember.guild.ownerId
        )
      : null;

    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.discordId, newMember.id))
      .limit(1);

    if (!resolved) {
      if (settings.kickMode !== "guild") {
        // Only auto-kick active DB members
        if (!existing || existing.kickedAt !== null) return;
        console.log(`[bot] GuildMemberUpdate -> no clan role left for ${newMember.id}, auto-kicking`);
        await revokeMemberInDb(
          newMember.guild,
          newMember.id,
          "Clan role removed in Discord",
          null,
          appUrl
        );
      }
      return;
    }

    if (!existing) return;
    if (existing.bannedAt) return;

    const isExplicitRestore = !oldMember.partial && prevRank === null && existing.kickedAt !== null;
    if (existing.kickedAt !== null && !isExplicitRestore) {
      return;
    }

    const rankChanged = existing.rank !== resolved;
    await db
      .update(users)
      .set({
        rank: resolved,
        ...(isExplicitRestore
          ? { kickedAt: null, kickReason: null, kickedByUserId: null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id));

    if (rankChanged) {
      // Update rankWarning on open operations and resync Discord embeds
      const openSignups = await db
        .select({
          signupId: operationSignups.id,
          opId: operations.id,
          opType: operations.type,
        })
        .from(operationSignups)
        .innerJoin(operations, eq(operationSignups.operationId, operations.id))
        .where(and(eq(operationSignups.userId, existing.id), eq(operations.status, "open")));

      const eligibleForBizwar = isEligibleForBizwarInGame(resolved);
      for (const s of openSignups) {
        const nextWarn = s.opType === "bizwar" && !eligibleForBizwar;
        await db
          .update(operationSignups)
          .set({ rankWarning: nextWarn, slotRole: resolved, updatedAt: new Date() })
          .where(eq(operationSignups.id, s.signupId));
        await syncOperationEmbed(newMember.guild, s.opId, appUrl).catch(() => null);
      }
      await emitRealtimeEvent({ topic: "roster" });
      if (openSignups.length > 0) {
        await emitRealtimeEvent({ topic: "operations" });
      }
    }
  });

  // Auto-clean finished/cancelled operation voice channel once empty
  client.on(Events.VoiceStateUpdate, async (oldState: VoiceState, newState: VoiceState) => {
    if (oldState.guild.id !== guildId) return;
    const leftChannelId = oldState.channelId;
    if (!leftChannelId || leftChannelId === newState.channelId) return;

    const remainingMembers = oldState.channel?.members.size ?? 0;
    if (remainingMembers > 0) return;

    const db = getDb();
    const [op] = await db
      .select({ id: operations.id, status: operations.status })
      .from(operations)
      .where(eq(operations.discordVoiceChannelId, leftChannelId))
      .limit(1);

    if (!op || op.status === "open") return;
    await oldState.channel?.delete("Operation finished and voice channel emptied").catch(() => null);
    await db
      .update(operations)
      .set({ discordVoiceChannelId: null })
      .where(eq(operations.id, op.id));
  });

  // Sync manual voice channel deletion in Discord
  client.on(Events.ChannelDelete, async (channel) => {
    if (!("guild" in channel) || channel.guild.id !== guildId) return;
    const db = getDb();
    const cleared = await db
      .update(operations)
      .set({ discordVoiceChannelId: null })
      .where(eq(operations.discordVoiceChannelId, channel.id))
      .returning({ id: operations.id });
    if (cleared.length > 0) {
      await emitRealtimeEvent({ topic: "operations" });
    }
  });

  client.on(Events.InteractionCreate, async (interaction: Interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        if (!interaction.guild || interaction.guild.id !== guildId) {
          await interaction.reply({
            content: "This bot only operates on the configured clan guild.",
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const db = getDb();
        const { settings, activeSeason } = await ensureActiveSeasonAndSettings(guildId, db);
        const lang = (settings.defaultLang as SupportedLang) || "ru";
        const isRu = lang === "ru";

        if (interaction.commandName === "apply") {
          const eligibility = await checkCanApply(member, lang);
          if (!eligibility.allowed) {
            await interaction.reply({
              content: eligibility.message,
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          await interaction.showModal(buildApplicationModal(lang));
          return;
        }

        if (interaction.commandName === "setup") {
          const isDiscordAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const actorRank = resolveRankFromDiscordRoles(
            member.roles.cache.map((r) => r.id),
            {
              leaderRoleId: settings.leaderRoleId,
              officerRoleId: settings.officerRoleId,
              fighterRoleId: settings.fighterRoleId,
              recruitRoleId: settings.recruitRoleId,
            },
            member.id === interaction.guild.ownerId
          );
          if (!isDiscordAdmin && actorRank !== "leader") {
            await interaction.reply({
              content: isRu
                ? "Настройку /setup может запускать только Лидер или Администратор Discord."
                : "Only Clan Leader or a Discord Administrator can run /setup.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const clanName =
            interaction.options.getString("clan_name")?.trim() ||
            settings.clanName ||
            interaction.guild.name;
          const reqLang = (interaction.options.getString("lang") as SupportedLang | null) ?? lang;
          const streams = interaction.options.getBoolean("streams") ?? settings.streamsEnabled;
          const updated = await autoProvisionGuildLayout(interaction.guild, {
            clanName,
            defaultLang: reqLang,
            streamsEnabled: streams,
            actorDiscordId: interaction.user.id,
          });
          await interaction.guild.members.fetch({ user: interaction.user.id, force: true }).catch(() => null);
          await interaction.editReply({
            content: isRu
              ? `Штаб **${updated?.clanName}** настроен! Сайт: ${appUrl}`
              : `Clan HQ **${updated?.clanName}** configured! Web URL: ${appUrl}`,
          });
          return;
        }

        const membership = await requireClanMember(member, lang);
        if (!membership.ok) {
          await interaction.reply({
            content: membership.message,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        const actor = membership.user;

        if (interaction.commandName === "raid") {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const location = interaction.options.getString("location", true).trim().slice(0, 200);
          const [alert] = await db
            .insert(raidAlerts)
            .values({
              seasonId: activeSeason.id,
              location,
              status: "active",
              triggeredByUserId: actor.id,
            })
            .returning();

          if (settings.raidAlertChannelId) {
            const ch = await interaction.guild.channels
              .fetch(settings.raidAlertChannelId)
              .catch(() => null);
            if (ch && ch.isTextBased()) {
              const payload = buildRaidAlertMessage(
                alert!.id,
                location,
                actor.displayName,
                "active",
                lang,
                appUrl
              );
              const sent = await (ch as TextChannel).send({
                content: "@here",
                ...payload,
              });
              await db
                .update(raidAlerts)
                .set({ discordChannelId: ch.id, discordMessageId: sent.id })
                .where(eq(raidAlerts.id, alert!.id));
            }
          }

          await emitRealtimeEvent({ topic: "raid", id: alert!.id });
          await interaction.editReply({
            content: isRu
              ? `Тревога отправлена для **${location}**!`
              : `Raid alert sent for **${location}**!`,
          });
          return;
        }

        if (interaction.commandName === "wipe") {
          if (!canTriggerWipe(membership.rank)) {
            await interaction.reply({
              content: isRu ? "Только Лидер может запускать /wipe." : "Only Leader can run /wipe.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          const serverName = interaction.options.getString("server_name", true).trim();
          if (!serverName || serverName.length > 80) {
            await interaction.reply({
              content: isRu
                ? "Название сервера должно быть от 1 до 80 символов."
                : "Server name must be 1..80 characters.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          try {
            const next = await archiveSeasonOnWipe(interaction.guild, serverName, actor.id);
            await interaction.editReply({
              content: isRu
                ? `Сезон #${next.seasonNumber} открыт! Сервер: **${next.serverName}**.`
                : `Season #${next.seasonNumber} started! Server: **${next.serverName}**.`,
            });
          } catch (err) {
            const msg = (err as Error).message;
            await interaction.editReply({
              content: msg.startsWith("ALREADY_ARCHIVED")
                ? isRu
                  ? "Сезон уже был закрыт другим действием."
                  : "Current season was already archived."
                : msg,
            });
          }
          return;
        }

        if (interaction.commandName === "kick") {
          if (!canKickMembers(membership.rank)) {
            await interaction.reply({
              content: isRu ? "Недостаточно прав для кика." : "Insufficient permissions.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          const target = interaction.options.getUser("member", true);
          const reason = interaction.options.getString("reason", true).trim();
          const permanent = interaction.options.getBoolean("permanent") ?? false;

          if (reason.length < 2 || reason.length > 300) {
            await interaction.reply({
              content: isRu
                ? "Укажите причину от 2 до 300 символов."
                : "Reason must be 2..300 characters.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          if (permanent && !canManagePermabans(membership.rank)) {
            await interaction.reply({
              content: isRu
                ? "Только Лидер может выдавать перманентный бан в Discord."
                : "Only Clan Leader can issue permanent Discord bans.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          if (target.id === interaction.user.id || target.id === interaction.guild.ownerId) {
            await interaction.reply({
              content: isRu
                ? "Нельзя исключить себя или владельца Discord-сервера."
                : "Cannot kick yourself or the Discord server owner.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          const [targetDb] = await db
            .select()
            .from(users)
            .where(eq(users.discordId, target.id))
            .limit(1);
          const targetMember = await interaction.guild.members.fetch(target.id).catch(() => null);
          const targetDiscordRank = targetMember
            ? resolveRankFromDiscordRoles(
                targetMember.roles.cache.map((r) => r.id),
                {
                  leaderRoleId: settings.leaderRoleId,
                  officerRoleId: settings.officerRoleId,
                  fighterRoleId: settings.fighterRoleId,
                  recruitRoleId: settings.recruitRoleId,
                },
                false
              )
            : null;
          const effectiveTargetRank = (targetDb?.rank as ClanRank | undefined) ?? targetDiscordRank;
          if (
            effectiveTargetRank &&
            !canManageMemberTarget(membership.rank, effectiveTargetRank, false)
          ) {
            await interaction.reply({
              content: isRu
                ? "Недостаточно прав: ваш ранг должен быть строго выше ранга цели."
                : "Insufficient rank: your rank must be strictly higher than target's rank.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          const token = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
          pendingKicks.set(token, {
            actorDiscordId: interaction.user.id,
            targetDiscordId: target.id,
            targetName: targetMember?.displayName ?? target.username,
            reason,
            permanent,
            expiresAt: Date.now() + 60_000,
          });

          const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(`kick_confirm:${token}`)
              .setLabel(
                permanent
                  ? isRu
                    ? "Подтвердить ПЕРМБАН"
                    : "Confirm PERMABAN"
                  : isRu
                  ? "Подтвердить кик"
                  : "Confirm Kick"
              )
              .setStyle(ButtonStyle.Danger),
            new ButtonBuilder()
              .setCustomId(`kick_cancel:${token}`)
              .setLabel(isRu ? "Отмена" : "Cancel")
              .setStyle(ButtonStyle.Secondary)
          );

          await interaction.reply({
            content: isRu
              ? `⚠️ **Подтверждение ${permanent ? "перманентного бана" : "исключения"}** (60 сек.):\nУчастник: <@${target.id}> (**${targetMember?.displayName ?? target.username}**)\nПричина: \`${reason}\``
              : `⚠️ **Confirm ${permanent ? "permanent ban" : "kick"}** (60s):\nMember: <@${target.id}> (**${targetMember?.displayName ?? target.username}**)\nReason: \`${reason}\``,
            components: [row],
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (interaction.commandName === "stream") {
          if (!settings.streamsEnabled) {
            await interaction.reply({
              content: isRu
                ? "Модуль анонсов стримов выключен в настройках штаба."
                : "Stream announcements are disabled in Clan HQ settings.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const action = interaction.options.getString("action", true);
          const rawTitle = interaction.options.getString("title")?.trim() ?? null;
          const title = rawTitle ? rawTitle.slice(0, 200) : null;
          const [channelRow] = await db
            .select()
            .from(streamChannels)
            .where(eq(streamChannels.userId, actor.id))
            .limit(1);

          if (!channelRow) {
            await interaction.editReply({
              content: isRu
                ? "Сначала добавьте ссылку на свой стрим в разделе «Состав» на сайте."
                : "Add your stream URL in the Roster page on Web HQ first.",
            });
            return;
          }

          const isLive = action === "start";
          let nextMessageId = channelRow.discordMessageId;

          if (settings.streamsChannelId) {
            const ch = await interaction.guild.channels
              .fetch(settings.streamsChannelId)
              .catch(() => null);
            if (ch && ch.isTextBased()) {
              const tc = ch as TextChannel;
              if (isLive) {
                const payload = buildStreamAnnouncement(
                  actor.displayName,
                  channelRow.platform,
                  channelRow.channelUrl,
                  title ?? channelRow.lastTitle,
                  lang
                );
                if (channelRow.discordMessageId) {
                  const existingMsg = await tc.messages
                    .fetch(channelRow.discordMessageId)
                    .catch(() => null);
                  if (existingMsg) {
                    await existingMsg.edit(payload).catch(() => null);
                    nextMessageId = existingMsg.id;
                  } else {
                    const sent = await tc.send(payload);
                    nextMessageId = sent.id;
                  }
                } else {
                  const sent = await tc.send(payload);
                  nextMessageId = sent.id;
                }
              } else {
                if (channelRow.discordMessageId) {
                  const existingMsg = await tc.messages
                    .fetch(channelRow.discordMessageId)
                    .catch(() => null);
                  if (existingMsg) {
                    await existingMsg
                      .edit(
                        buildStreamAnnouncement(
                          actor.displayName,
                          channelRow.platform,
                          channelRow.channelUrl,
                          channelRow.lastTitle,
                          lang,
                          { isOffline: true }
                        )
                      )
                      .catch(() => null);
                  }
                }
                nextMessageId = null;
              }
            }
          }

          await db
            .update(streamChannels)
            .set({
              isLive,
              lastTitle: title ?? channelRow.lastTitle,
              lastAnnouncedAt: isLive ? new Date() : channelRow.lastAnnouncedAt,
              discordMessageId: isLive ? nextMessageId : null,
            })
            .where(eq(streamChannels.id, channelRow.id));

          await emitRealtimeEvent({ topic: "roster" });

          await interaction.editReply({
            content: isLive
              ? isRu
                ? "Анонс стрима опубликован! Не забудьте включить Streamer Mode в игре."
                : "Stream announced! Remember to turn on in-game Streamer Mode."
              : isRu
              ? "Статус стрима снят."
              : "Stream marked offline.",
          });
          return;
        }
      }

      if (interaction.isButton() && interaction.guild) {
        if (interaction.guild.id !== guildId) return;
        const parts = interaction.customId.split(":");
        const db = getDb();
        const { settings, activeSeason } = await ensureActiveSeasonAndSettings(interaction.guild.id, db);
        const lang = (settings.defaultLang as SupportedLang) || "ru";
        const isRu = lang === "ru";

        // Handle kick confirmation buttons before full member fetch/sync
        if (parts[0] === "kick_cancel" || parts[0] === "kick_confirm") {
          const token = parts[1] ?? "";
          const pending = pendingKicks.get(token);
          if (!pending || pending.expiresAt < Date.now()) {
            pendingKicks.delete(token);
            await interaction.update({
              content: isRu ? "Запрос подтверждения истёк." : "Confirmation expired.",
              components: [],
            });
            return;
          }
          if (interaction.user.id !== pending.actorDiscordId) {
            await interaction.reply({
              content: isRu ? "Это подтверждение не для вас." : "This confirmation is not for you.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          pendingKicks.delete(token);
          if (parts[0] === "kick_cancel") {
            await interaction.update({
              content: isRu ? "Действие отменено." : "Action cancelled.",
              components: [],
            });
            return;
          }

          const actorMember = await interaction.guild.members.fetch(interaction.user.id);
          const membership = await requireClanMember(actorMember, lang);
          if (!membership.ok || !canKickMembers(membership.rank)) {
            await interaction.update({
              content: isRu ? "Недостаточно прав." : "Insufficient permissions.",
              components: [],
            });
            return;
          }

          await interaction.deferUpdate();
          try {
            if (pending.permanent) {
              await permabanMemberEverywhere(
                interaction.guild,
                pending.targetDiscordId,
                pending.reason,
                membership.user.id,
                { appUrl }
              );
              await interaction.editReply({
                content: isRu
                  ? `Участник **${pending.targetName}** исключён и перманентно забанен в Discord.\nПричина: \`${pending.reason}\``
                  : `Member **${pending.targetName}** kicked and permanently banned from Discord.\nReason: \`${pending.reason}\``,
                components: [],
              });
            } else {
              await kickMemberEverywhere(
                interaction.guild,
                pending.targetDiscordId,
                pending.reason,
                membership.user.id,
                appUrl
              );
              await interaction.editReply({
                content: isRu
                  ? `Участник **${pending.targetName}** исключён с сайта и из клана Discord.\nПричина: \`${pending.reason}\``
                  : `Member **${pending.targetName}** kicked from Web HQ and Discord clan roles.\nReason: \`${pending.reason}\``,
                components: [],
              });
            }
          } catch (err) {
            await interaction.editReply({
              content: isRu
                ? `Ошибка при выполнении: ${(err as Error).message}`
                : `Failed: ${(err as Error).message}`,
              components: [],
            });
          }
          return;
        }

        const member = await interaction.guild.members.fetch(interaction.user.id);

        if (interaction.customId === "apply:open") {
          const eligibility = await checkCanApply(member, lang);
          if (!eligibility.allowed) {
            await interaction.reply({
              content: eligibility.message,
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          await interaction.showModal(buildApplicationModal(lang));
          return;
        }

        if (parts[0] === "app") {
          const membership = await requireClanMember(member, lang);
          if (!membership.ok || !canKickMembers(membership.rank)) {
            await interaction.reply({
              content: isRu
                ? "Рассматривать заявки могут только Офицеры и Лидер."
                : "Only Officers and Leader can review applications.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          const appId = Number(parts[2]);
          if (parts[1] === "reject") {
            await interaction.showModal(buildRejectReasonModal(appId, lang, false));
            return;
          }
          if (parts[1] === "reject_ban") {
            if (!canManagePermabans(membership.rank)) {
              await interaction.reply({
                content: isRu
                  ? "Только Лидер может выдавать перманентный бан по заявке."
                  : "Only Leader can permanently ban applicants.",
                flags: MessageFlags.Ephemeral,
              });
              return;
            }
            await interaction.showModal(buildRejectReasonModal(appId, lang, true));
            return;
          }

          await interaction.deferUpdate();
          const assignedRank = parts[1] === "approve_fighter" ? "fighter" : "recruit";
          const res = await reviewClanApplication(
            interaction.guild,
            {
              applicationId: appId,
              decision: "approve",
              assignedRank,
              actorUserId: membership.user.id,
              actorDiscordId: interaction.user.id,
            },
            appUrl
          );
          if (!res.ok) {
            await interaction.followUp({
              content: res.error,
              flags: MessageFlags.Ephemeral,
            });
          }
          return;
        }

        const membership = await requireClanMember(member, lang);
        if (!membership.ok) {
          await interaction.reply({
            content: membership.message,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        const actor = membership.user;

        if (parts[0] === "op") {
          const [, action, idStr] = parts;
          const opId = Number(idStr);
          const [op] = await db.select().from(operations).where(eq(operations.id, opId)).limit(1);
          if (!op || op.status !== "open") {
            await interaction.reply({
              content: isRu ? "Операция уже закрыта или не найдена." : "Operation is no longer open.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          if (action === "leave") {
            await db
              .delete(operationSignups)
              .where(
                and(eq(operationSignups.operationId, opId), eq(operationSignups.userId, actor.id))
              );
          } else {
            const status = action === "reserve" ? "reserve" : "joined";
            const rankWarning =
              op.type === "bizwar" && !isEligibleForBizwarInGame(membership.rank);

            const [existingSignup] = await db
              .select()
              .from(operationSignups)
              .where(
                and(eq(operationSignups.operationId, opId), eq(operationSignups.userId, actor.id))
              )
              .limit(1);

            if (existingSignup) {
              await db
                .update(operationSignups)
                .set({ status, rankWarning, updatedAt: new Date() })
                .where(eq(operationSignups.id, existingSignup.id));
            } else {
              await db.insert(operationSignups).values({
                operationId: opId,
                userId: actor.id,
                slotRole: membership.rank,
                status,
                rankWarning,
              });
            }
          }

          await interaction.deferUpdate();
          await emitRealtimeEvent({ topic: "operations", id: opId });
          await syncOperationEmbed(interaction.guild, opId, appUrl);
          return;
        }

        if (parts[0] === "raid" && parts[1] === "resolve") {
          const alertId = Number(parts[2]);
          const [alert] = await db
            .select()
            .from(raidAlerts)
            .where(eq(raidAlerts.id, alertId))
            .limit(1);
          if (!alert) return;

          await db
            .update(raidAlerts)
            .set({ status: "resolved", resolvedByUserId: actor.id, resolvedAt: new Date() })
            .where(eq(raidAlerts.id, alertId));

          const [initiator] = alert.triggeredByUserId
            ? await db
                .select({ displayName: users.displayName })
                .from(users)
                .where(eq(users.id, alert.triggeredByUserId))
                .limit(1)
            : [];

          const payload = buildRaidAlertMessage(
            alert.id,
            alert.location,
            initiator?.displayName ?? "Clan HQ",
            "resolved",
            lang,
            appUrl,
            actor.displayName
          );
          await interaction.update(payload);
          await emitRealtimeEvent({ topic: "raid", id: alertId });
          return;
        }

        if (parts[0] === "stash" && parts[1] === "fulfill") {
          const reqId = Number(parts[2]);
          const [updatedReq] = await db
            .update(stashRequests)
            .set({
              qtyFulfilled: sql`least(${stashRequests.qtyNeeded}, ${stashRequests.qtyFulfilled} + 1)`,
              status: sql`case when ${stashRequests.qtyFulfilled} + 1 >= ${stashRequests.qtyNeeded} then 'fulfilled' else 'open' end`,
            })
            .where(and(eq(stashRequests.id, reqId), eq(stashRequests.status, "open")))
            .returning();

          if (!updatedReq) {
            await interaction.reply({
              content: isRu ? "Запрос уже закрыт." : "Request already closed.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          // Award stash reputation with 20 Rep / 24h anti-farming cap when helping another member
          if (updatedReq.requesterUserId !== actor.id) {
            const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
            const [repSum] = await db
              .select({
                total: sql<string>`coalesce(sum(${reputationLogs.delta}), 0)::bigint`,
              })
              .from(reputationLogs)
              .where(
                and(
                  eq(reputationLogs.userId, actor.id),
                  eq(reputationLogs.reasonCode, "stash_fulfilled"),
                  gte(reputationLogs.createdAt, since24h)
                )
              );
            const usedRep = Number(repSum?.total || 0);
            if (usedRep + REPUTATION_DELTAS.stash_fulfilled <= 20) {
              await applyReputationDelta({
                userId: actor.id,
                seasonId: activeSeason.id,
                delta: REPUTATION_DELTAS.stash_fulfilled,
                reasonCode: "stash_fulfilled",
                note: updatedReq.itemName,
                actorUserId: actor.id,
              });
            }
          }

          const [requester] = updatedReq.requesterUserId
            ? await db
                .select({ displayName: users.displayName })
                .from(users)
                .where(eq(users.id, updatedReq.requesterUserId))
                .limit(1)
            : [];

          await interaction.update(
            buildStashRequestMessage(
              {
                id: updatedReq.id,
                itemName: updatedReq.itemName,
                qtyNeeded: updatedReq.qtyNeeded,
                qtyFulfilled: updatedReq.qtyFulfilled,
                requester: requester?.displayName ?? "Clan",
                status: updatedReq.status,
                note: updatedReq.note,
                fulfilledBy: actor.displayName,
              },
              lang
            )
          );
          await emitRealtimeEvent({ topic: "treasury" });
        }
      }

      if (interaction.isModalSubmit() && interaction.guild) {
        if (interaction.guild.id !== guildId) return;
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const db = getDb();
        const { settings } = await ensureActiveSeasonAndSettings(interaction.guild.id, db);
        const lang = (settings.defaultLang as SupportedLang) || "ru";
        const isRu = lang === "ru";

        if (interaction.customId === "apply:submit") {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const parsed = createApplicationSchema.safeParse({
            inGameNick: interaction.fields.getTextInputValue("inGameNick"),
            hoursAndVeteran: interaction.fields.getTextInputValue("hoursAndVeteran"),
            playstyleAndPrime: interaction.fields.getTextInputValue("playstyleAndPrime"),
            referralNote: interaction.fields.getTextInputValue("referralNote") || undefined,
          });
          if (!parsed.success) {
            await interaction.editReply({
              content: isRu
                ? "Проверьте заполнение полей анкеты (минимум 2 символа в нике и стиле игры)."
                : "Please check the form fields (minimum 2 characters for nick and playstyle).",
            });
            return;
          }

          const res = await submitClanApplication(interaction.guild, member, parsed.data, appUrl);
          if (!res.ok) {
            await interaction.editReply({
              content:
                res.code === "PERMANENTLY_BANNED"
                  ? isRu
                    ? `Вы находитесь в перманентном бане клана${res.banReason ? ` (${res.banReason})` : ""}.`
                    : `You are permanently banned from this clan${res.banReason ? ` (${res.banReason})` : ""}.`
                  : res.code === "ALREADY_IN_CLAN"
                  ? isRu
                    ? `Вы уже состоите в клане (ранг: \`${res.rank}\`).`
                    : `You are already in the clan (rank: \`${res.rank}\`).`
                  : isRu
                  ? `У вас уже есть активная заявка #${res.applicationId} на рассмотрении.`
                  : `You already have pending application #${res.applicationId}.`,
            });
            return;
          }

          await interaction.editReply({
            content: isRu
              ? `✅ Заявка **#${res.application.id}** отправлена офицерам на рассмотрение!`
              : `✅ Application **#${res.application.id}** has been submitted for officer review!`,
          });
          return;
        }

        if (
          interaction.customId.startsWith("app:reject_modal:") ||
          interaction.customId.startsWith("app:reject_ban_modal:")
        ) {
          const isBan = interaction.customId.startsWith("app:reject_ban_modal:");
          const membership = await requireClanMember(member, lang);
          if (!membership.ok || !canKickMembers(membership.rank)) {
            await interaction.reply({
              content: isRu
                ? "Рассматривать заявки могут только Офицеры и Лидер."
                : "Only Officers and Leader can review applications.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          if (isBan && !canManagePermabans(membership.rank)) {
            await interaction.reply({
              content: isRu
                ? "Только Лидер может выдавать перманентный бан по заявке."
                : "Only Leader can permanently ban applicants.",
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const appId = Number(interaction.customId.split(":")[2]);
          const reason = interaction.fields.getTextInputValue("reason").trim() || undefined;
          const res = await reviewClanApplication(
            interaction.guild,
            {
              applicationId: appId,
              decision: isBan ? "reject_ban" : "reject",
              reason,
              actorUserId: membership.user.id,
              actorDiscordId: interaction.user.id,
            },
            appUrl
          );

          await interaction.editReply({
            content: res.ok
              ? isBan
                ? isRu
                  ? `Заявка **#${appId}** отклонена с перманентным баном.`
                  : `Application **#${appId}** rejected & permanently banned.`
                : isRu
                ? `Заявка **#${appId}** отклонена.`
                : `Application **#${appId}** rejected.`
              : res.error,
          });
          return;
        }
      }
    } catch (err) {
      console.error("[bot] Interaction error:", err);
    }
  });
}
