import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";
import type { SupportedLang } from "@robrun/shared";

function truncateText(text: string, max = 1024): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 3))}...`;
}

export interface OperationEmbedData {
  id: number;
  type: "heist" | "bizwar" | "convoy";
  title: string;
  format: string;
  scheduledAt: Date;
  status: string;
  outcome?: string | null;
  betAmount: number;
  totalLootUsd?: number;
  clanSharePct?: number;
  clanShareUsd?: number;
  perMemberShareUsd?: number;
  payoutWallet?: string;
  summaryNotes?: string | null;
  notes?: string | null;
  discordVoiceChannelId?: string | null;
  signups: Array<{
    displayName: string;
    rank: string;
    slotRole: string;
    status: string;
    rankWarning: boolean;
  }>;
}

export function buildOperationMessage(
  op: OperationEmbedData,
  lang: SupportedLang,
  appUrl: string
) {
  const isRu = lang === "ru";
  const color =
    op.type === "bizwar" ? 0xf59e0b : op.type === "convoy" ? 0x34acb2 : 0x22c55e;
  const typeLabel =
    op.type === "bizwar"
      ? isRu
        ? "БИЗВАР"
        : "BIZWAR"
      : op.type === "convoy"
      ? isRu
        ? "ЗАЩИТА СБЫТА / КОНВОЙ"
        : "SALES DEFENSE / CONVOY"
      : isRu
      ? "ОГРАБЛЕНИЕ"
      : "HEIST";

  const joined = op.signups.filter((s) => s.status === "joined");
  const reserves = op.signups.filter((s) => s.status === "reserve");

  const formatLine = (s: OperationEmbedData["signups"][number]) => {
    const warn = s.rankWarning
      ? isRu
        ? " [! Recruit — в игре не пустит в бой]"
        : " [! Recruit — ineligible in-game]"
      : "";
    return `• **${s.displayName}** (${s.slotRole}, \`${s.rank}\`)${warn}`;
  };

  const unix = Math.floor(op.scheduledAt.getTime() / 1000);
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(truncateText(`[${typeLabel}] ${op.title}`, 256))
    .setURL(`${appUrl}/operations`)
    .addFields(
      {
        name: isRu ? "Формат / Время" : "Format / Time",
        value: `\`${op.format}\` · <t:${unix}:F> (<t:${unix}:R>)`,
        inline: true,
      },
      {
        name: isRu ? "Статус" : "Status",
        value: `\`${op.status.toUpperCase()}\`${op.betAmount > 0 ? ` · Bet: $${op.betAmount.toLocaleString("en-US")}` : ""}`,
        inline: true,
      },
      {
        name: isRu ? `Основной состав (${joined.length})` : `Main Squad (${joined.length})`,
        value:
          joined.length > 0
            ? truncateText(joined.map(formatLine).join("\n"), 1024)
            : isRu
            ? "Пока пусто"
            : "Empty",
      },
      {
        name: isRu ? `Запас (${reserves.length})` : `Reserve (${reserves.length})`,
        value: reserves.length > 0 ? truncateText(reserves.map(formatLine).join("\n"), 1024) : "—",
      }
    )
    .setTimestamp(op.scheduledAt);

  if (op.discordVoiceChannelId && op.status === "open") {
    embed.addFields({
      name: isRu ? "Голосовой канал" : "Voice Channel",
      value: `<#${op.discordVoiceChannelId}>`,
      inline: true,
    });
  }

  if (op.status === "completed" && (op.outcome || (op.totalLootUsd ?? 0) > 0 || (op.clanShareUsd ?? 0) > 0 || op.summaryNotes)) {
    const outcomeLines: string[] = [];
    if (op.outcome === "success") {
      outcomeLines.push(isRu ? "✅ **Успешно**" : "✅ **Success**");
    } else if (op.outcome === "failed") {
      outcomeLines.push(isRu ? "❌ **Провал**" : "❌ **Failed**");
    }
    const walletLabel =
      op.payoutWallet === "clean"
        ? isRu
          ? "чистые"
          : "clean"
        : isRu
        ? "грязные"
        : "dirty";
    if ((op.totalLootUsd ?? 0) > 0) {
      outcomeLines.push(
        isRu
          ? `Добыча: **$${(op.totalLootUsd ?? 0).toLocaleString("en-US")}** · Казна (${op.clanSharePct ?? 0}%): **$${(op.clanShareUsd ?? 0).toLocaleString("en-US")}** (${walletLabel}) · На бойца: **$${(op.perMemberShareUsd ?? 0).toLocaleString("en-US")}**`
          : `Loot: **$${(op.totalLootUsd ?? 0).toLocaleString("en-US")}** · Clan (${op.clanSharePct ?? 0}%): **$${(op.clanShareUsd ?? 0).toLocaleString("en-US")}** (${walletLabel}) · Per member: **$${(op.perMemberShareUsd ?? 0).toLocaleString("en-US")}**`
      );
    } else if ((op.clanShareUsd ?? 0) > 0) {
      outcomeLines.push(
        isRu
          ? `В казну: **$${(op.clanShareUsd ?? 0).toLocaleString("en-US")}** (${walletLabel})`
          : `Treasury deposit: **$${(op.clanShareUsd ?? 0).toLocaleString("en-US")}** (${walletLabel})`
      );
    }
    if (op.summaryNotes) {
      outcomeLines.push(op.summaryNotes);
    }
    if (outcomeLines.length > 0) {
      embed.addFields({
        name: isRu ? "Итоги операции" : "Operation Summary",
        value: truncateText(outcomeLines.join("\n"), 1024),
      });
    }
  }

  if (op.notes) {
    embed.setDescription(truncateText(op.notes, 2048));
  }
  if (op.type === "bizwar") {
    embed.setFooter({
      text: isRu
        ? "Напоминание: распустите пати перед входом! При смерти снаряжение теряется полностью."
        : "Reminder: disband party before entering! Death in conflict drops all equipped gear.",
    });
  }

  const disabled = op.status === "completed" || op.status === "cancelled";
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`op:join:${op.id}`)
      .setLabel(isRu ? "Иду в основу" : "Join Squad")
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`op:reserve:${op.id}`)
      .setLabel(isRu ? "В запас" : "Reserve")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`op:leave:${op.id}`)
      .setLabel(isRu ? "Выйти" : "Leave")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled)
  );

  return { embeds: [embed], components: [row] };
}

export function buildRaidAlertMessage(
  alertId: number,
  location: string,
  triggeredBy: string,
  status: "active" | "resolved",
  lang: SupportedLang,
  appUrl: string,
  resolvedBy?: string | null
) {
  const isRu = lang === "ru";
  const isActive = status === "active";

  const baseDesc = isRu
    ? `Локация: **${location}**\nИнициатор: **${triggeredBy}**`
    : `Location: **${location}**\nTriggered by: **${triggeredBy}**`;
  const resolvedLine =
    !isActive && resolvedBy
      ? isRu
        ? `\nЗакрыл: **${resolvedBy}**`
        : `\nResolved by: **${resolvedBy}**`
      : "";

  const embed = new EmbedBuilder()
    .setColor(isActive ? 0xef4444 : 0x22c55e)
    .setTitle(
      isActive
        ? isRu
          ? "ТРЕВОГА: НАПАДЕНИЕ / РЕЙД!"
          : "RAID ALERT: BASE UNDER ATTACK!"
        : isRu
        ? "ОТБОЙ ТРЕВОГИ"
        : "RAID ALERT RESOLVED"
    )
    .setDescription(truncateText(`${baseDesc}${resolvedLine}`, 2048))
    .setURL(appUrl)
    .setTimestamp();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`raid:resolve:${alertId}`)
      .setLabel(isRu ? "Отбой тревоги" : "All Clear")
      .setStyle(ButtonStyle.Success)
      .setDisabled(!isActive)
  );

  return { embeds: [embed], components: [row] };
}

export function buildStashRequestMessage(
  req: {
    id: number;
    itemName: string;
    qtyNeeded: number;
    qtyFulfilled: number;
    requester: string;
    status: string;
    note?: string | null;
    fulfilledBy?: string | null;
  },
  lang: SupportedLang
) {
  const isRu = lang === "ru";
  const done = req.status !== "open";
  const embed = new EmbedBuilder()
    .setColor(done ? 0x22c55e : 0xf59e0b)
    .setTitle(
      truncateText(
        isRu ? `Запрос в общак: ${req.itemName}` : `Stash Request: ${req.itemName}`,
        256
      )
    )
    .setDescription(
      truncateText(
        `${isRu ? "Запросил" : "Requested by"}: **${req.requester}**\n` +
          `${isRu ? "Прогресс" : "Progress"}: **${req.qtyFulfilled} / ${req.qtyNeeded}**` +
          (req.fulfilledBy
            ? `\n${isRu ? "Последний вклад" : "Last contributor"}: **${req.fulfilledBy}**`
            : "") +
          (req.note ? `\n${req.note}` : ""),
        2048
      )
    )
    .setTimestamp();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`stash:fulfill:${req.id}`)
      .setLabel(isRu ? "Сдал / Закрыть (+1)" : "Delivered (+1)")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(done)
  );

  return { embeds: [embed], components: [row] };
}

export function buildStreamAnnouncement(
  streamerName: string,
  platform: string,
  channelUrl: string,
  title: string | null,
  lang: SupportedLang,
  options?: { isOffline?: boolean }
) {
  const isRu = lang === "ru";
  const isOffline = Boolean(options?.isOffline);
  const safeUrl = /^https?:\/\//i.test(channelUrl) ? channelUrl : null;
  const safeTitle = title ? truncateText(title, 200) : null;

  const embed = new EmbedBuilder()
    .setColor(isOffline ? 0x475569 : 0xa855f7)
    .setTitle(
      truncateText(
        isOffline
          ? isRu
            ? `СТРИМ ЗАВЕРШЁН: ${streamerName}`
            : `STREAM ENDED: ${streamerName}`
          : isRu
          ? `СТРИМ КЛАНА В ЭФИРЕ: ${streamerName}`
          : `CLAN STREAM LIVE: ${streamerName}`,
        256
      )
    )
    .setDescription(
      truncateText(
        `${safeTitle ? `**${safeTitle}**\n` : ""}${isRu ? "Платформа" : "Platform"}: \`${platform.toUpperCase()}\`\n${safeUrl ?? channelUrl}`,
        2048
      )
    )
    .setFooter({
      text: isOffline
        ? isRu
          ? "Трансляция завершена."
          : "Broadcast ended."
        : isRu
        ? "Напоминание стримеру: включите Streamer Mode в игре!"
        : "Streamer reminder: enable in-game Streamer Mode!",
    })
    .setTimestamp();

  if (safeUrl) {
    embed.setURL(safeUrl);
  }

  return { embeds: [embed] };
}

export function buildShipmentTargetMessage(
  data: {
    nameRu: string;
    nameEn: string;
    unlockCostUsd: number;
    action: "added" | "removed" | "unlocked";
    actorName: string;
  },
  lang: SupportedLang,
  appUrl: string
) {
  const isRu = lang === "ru";
  const itemName = isRu ? data.nameRu : data.nameEn;
  const color =
    data.action === "unlocked" ? 0x22c55e : data.action === "added" ? 0xf59e0b : 0x64748b;
  const title =
    data.action === "unlocked"
      ? isRu
        ? `Цель поставок открыта: ${itemName}`
        : `Shipment Target Unlocked: ${itemName}`
      : data.action === "added"
      ? isRu
        ? `Новая цель поставок Ленни: ${itemName}`
        : `New Lenny's Shipment Target: ${itemName}`
      : isRu
      ? `Цель поставок снята: ${itemName}`
      : `Shipment Target Removed: ${itemName}`;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(truncateText(title, 256))
    .setURL(`${appUrl}/shipments`)
    .setDescription(
      truncateText(
        `${isRu ? "Стоимость открытия" : "Unlock cost"}: **$${data.unlockCostUsd.toLocaleString("en-US")}**\n` +
          `${isRu ? "Инициатор" : "Updated by"}: **${data.actorName}**`,
        2048
      )
    )
    .setTimestamp();

  return { embeds: [embed] };
}

export interface ApplicationEmbedData {
  id: number;
  applicantDiscordId: string;
  applicantUsername: string;
  applicantDisplayName: string;
  inGameNick: string;
  hoursAndVeteran: string;
  playstyleAndPrime: string;
  referralNote?: string | null;
  status: string;
  assignedRank?: string | null;
  rejectionReason?: string | null;
  reviewedByDiscordId?: string | null;
  createdAt: Date;
  reviewedAt?: Date | null;
  kickHistory?: {
    kickCount: number;
    lastKickReason: string | null;
    lastKickedByName: string | null;
    lastKickAt: string | null;
    isBanned: boolean;
  };
}

function getDiscordAccountCreatedTimestampSec(discordId: string): number | null {
  try {
    const ms = Number((BigInt(discordId) >> 22n) + 1420070400000n);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  } catch {
    return null;
  }
}

export function buildRecruitmentPanelMessage(clanName: string, lang: SupportedLang) {
  const isRu = lang === "ru";
  const embed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(
      isRu
        ? `Набор в клан ${clanName}`
        : `${clanName} — Clan Recruitment`
    )
    .setDescription(
      isRu
        ? "Хочешь вступить в закрытый штаб клана?\n\n" +
          "Нажми кнопку **«Подать заявку в клан»** ниже (или используй `/apply`) и заполни короткую анкету:\n" +
          "• Игровой ник / Steam\n" +
          "• Часы в ROB RUN и допуск на Veteran-серверы\n" +
          "• Стиль игры (PvP/бизвары/фарм) и прайм-тайм\n" +
          "• Кто порекомендовал или откуда узнал о клане\n\n" +
          "После одобрения офицерами ты получишь роль в Discord и доступ к веб-штабу."
        : "Want to join our closed Clan HQ?\n\n" +
          "Click **Apply to Join Clan** below (or run `/apply`) and fill out the short form:\n" +
          "• In-game nickname / Steam\n" +
          "• Hours in ROB RUN & Veteran server eligibility\n" +
          "• Playstyle (PvP/Bizwars/Farming) & prime time\n" +
          "• Referral / how you found the clan\n\n" +
          "Once officers approve your application, you will automatically receive your Discord role and Web HQ access."
    )
    .setFooter({
      text: isRu
        ? "Обычные сообщения в этом канале отключены. Используйте кнопку или /apply."
        : "Regular messages are disabled here. Use the button below or /apply.",
    });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("apply:open")
      .setLabel(isRu ? "Подать заявку в клан" : "Apply to Join Clan")
      .setStyle(ButtonStyle.Success)
  );

  return { embeds: [embed], components: [row] };
}

export function buildApplicationReviewMessage(
  app: ApplicationEmbedData,
  lang: SupportedLang,
  appUrl: string
) {
  const isRu = lang === "ru";
  const color =
    app.status === "approved" ? 0x22c55e : app.status === "rejected" ? 0xef4444 : 0xf59e0b;

  const statusText =
    app.status === "approved"
      ? isRu
        ? `ОДОБРЕНА (${app.assignedRank ?? "recruit"})`
        : `APPROVED (${app.assignedRank ?? "recruit"})`
      : app.status === "rejected"
      ? isRu
        ? "ОТКЛОНЕНА"
        : "REJECTED"
      : isRu
      ? "НА РАССМОТРЕНИИ"
      : "PENDING";

  const createdSec = getDiscordAccountCreatedTimestampSec(app.applicantDiscordId);
  const accountAgeText = createdSec
    ? `<t:${createdSec}:D> (<t:${createdSec}:R>)`
    : "—";

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(
      isRu
        ? `Заявка #${app.id}: ${app.applicantDisplayName}`
        : `Application #${app.id}: ${app.applicantDisplayName}`
    )
    .setURL(`${appUrl}/roster`)
    .addFields(
      {
        name: isRu ? "Кандидат Discord" : "Discord Applicant",
        value: `<@${app.applicantDiscordId}> (\`@${app.applicantUsername}\`)`,
        inline: true,
      },
      {
        name: isRu ? "Возраст аккаунта" : "Account Age",
        value: accountAgeText,
        inline: true,
      },
      {
        name: isRu ? "Статус" : "Status",
        value: `\`${statusText}\``,
        inline: true,
      },
      {
        name: isRu ? "Игровой ник / Steam" : "In-Game Nick / Steam",
        value: app.inGameNick,
        inline: true,
      },
      {
        name: isRu ? "Часы и Veteran-допуск" : "Hours & Veteran",
        value: app.hoursAndVeteran,
        inline: true,
      },
      {
        name: isRu ? "Стиль игры и прайм-тайм" : "Playstyle & Prime Time",
        value: app.playstyleAndPrime,
      }
    )
    .setTimestamp(app.createdAt);

  if (app.referralNote) {
    embed.addFields({
      name: isRu ? "Рекомендация" : "Referral",
      value: truncateText(app.referralNote, 1024),
    });
  }

  if (app.kickHistory && app.kickHistory.kickCount > 0) {
    embed.addFields({
      name: isRu ? "⚠️ История исключений" : "⚠️ Prior Kick History",
      value: truncateText(
        (isRu
          ? `Ранее исключался: **${app.kickHistory.kickCount}** раз(а)`
          : `Previously kicked: **${app.kickHistory.kickCount}** time(s)`) +
          (app.kickHistory.lastKickReason
            ? `\n${isRu ? "Причина" : "Reason"}: ${app.kickHistory.lastKickReason}`
            : "") +
          (app.kickHistory.lastKickedByName ? ` (${app.kickHistory.lastKickedByName})` : ""),
        1024
      ),
    });
  }

  if (app.status !== "pending") {
    const reviewerText = app.reviewedByDiscordId ? `<@${app.reviewedByDiscordId}>` : "Web HQ";
    const details =
      app.status === "rejected" && app.rejectionReason
        ? `${reviewerText} · ${isRu ? "Причина" : "Reason"}: ${app.rejectionReason}`
        : reviewerText;
    embed.addFields({
      name: isRu ? "Решение" : "Decision",
      value: truncateText(details, 1024),
    });
  }

  const disabled = app.status !== "pending";
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`app:approve_recruit:${app.id}`)
      .setLabel(isRu ? "Принять как Recruit" : "Approve as Recruit")
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`app:approve_fighter:${app.id}`)
      .setLabel(isRu ? "Принять как Fighter" : "Approve as Fighter")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`app:reject:${app.id}`)
      .setLabel(isRu ? "Отклонить" : "Reject")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`app:reject_ban:${app.id}`)
      .setLabel(isRu ? "Отклонить + Пермбан" : "Reject & Permaban")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled)
  );

  return { embeds: [embed], components: [row] };
}
