import type { Client, TextChannel } from "discord.js";
import {
  and,
  emitRealtimeEvent,
  ensureActiveSeasonAndSettings,
  eq,
  getDb,
  gt,
  isNull,
  lt,
  operations,
  streamChannels,
  users,
} from "@robrun/db";
import type { SupportedLang } from "@robrun/shared";
import { buildStreamAnnouncement } from "./embeds.js";

export interface BotTimerOptions {
  twitchClientId?: string;
  twitchClientSecret?: string;
  youtubeApiKey?: string;
}

const STREAM_COOLDOWN_MS = 15 * 60 * 1000;
const YOUTUBE_POLL_MIN_MS = 5 * 60 * 1000;

function extractTwitchLogin(channelUrl: string, fallbackHandle: string): string | null {
  try {
    const u = new URL(channelUrl);
    const seg = u.pathname.split("/").filter(Boolean)[0];
    if (seg) return seg.toLowerCase();
  } catch {
    // fall back to handle
  }
  const clean = fallbackHandle.replace(/^@/, "").trim().toLowerCase();
  return clean || null;
}

function extractYouTubeTarget(
  channelUrl: string,
  fallbackHandle: string
): { channelId?: string; forHandle?: string } | null {
  try {
    const u = new URL(channelUrl);
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] === "channel" && parts[1]?.startsWith("UC")) {
      return { channelId: parts[1] };
    }
    const handlePart = parts.find((p) => p.startsWith("@"));
    if (handlePart) {
      return { forHandle: handlePart };
    }
  } catch {
    // fall back to handle
  }
  const trimmed = fallbackHandle.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("UC") && trimmed.length >= 20) return { channelId: trimmed };
  return { forHandle: trimmed.startsWith("@") ? trimmed : `@${trimmed}` };
}

/**
 * Starts periodic timers:
 * 1) 15–30 min Bizwar reminder in #bizwars
 * 2) Twitch Helix & YouTube Data API v3 live stream poller for #streams
 */
export function startBotTimers(
  client: Client,
  guildId: string,
  options?: BotTimerOptions
) {
  const remindedIds = new Set<number>();

  const bizwarTimer = setInterval(async () => {
    if (!client.isReady()) return;
    try {
      const db = getDb();
      const { settings, activeSeason } = await ensureActiveSeasonAndSettings(guildId, db);
      if (!settings.bizwarsChannelId) return;

      const now = new Date();
      const in30Min = new Date(now.getTime() + 30 * 60 * 1000);
      const upcoming = await db
        .select()
        .from(operations)
        .where(
          and(
            eq(operations.seasonId, activeSeason.id),
            eq(operations.type, "bizwar"),
            eq(operations.status, "open"),
            gt(operations.scheduledAt, now),
            lt(operations.scheduledAt, in30Min)
          )
        );

      if (upcoming.length === 0) return;
      const guild = await client.guilds.fetch(guildId);
      const ch = await guild.channels.fetch(settings.bizwarsChannelId).catch(() => null);
      if (!ch || !ch.isTextBased()) return;

      const isRu = settings.defaultLang !== "en";
      for (const op of upcoming) {
        if (remindedIds.has(op.id)) continue;
        remindedIds.add(op.id);
        await (ch as TextChannel).send({
          content: isRu
            ? `⏰ Скоро бизвар **${op.title}** (${op.format})! Проверьте, что у всех бойцов в игре ранг минимум **Боец (Fighter)** и распустите пати перед входом!`
            : `⏰ Upcoming Bizwar **${op.title}** (${op.format})! Verify every player has at least **Fighter** rank in-game and disband parties before entering!`,
        });
      }
    } catch (err) {
      console.warn("[bot-timer] Tick error:", (err as Error).message);
    }
  }, 60_000);

  let twitchToken: { token: string; expiresAt: number } | null = null;
  const ytChannelIdCache = new Map<string, string>();
  const ytLastPollAt = new Map<number, number>();
  let pollingStreams = false;

  async function getTwitchAppToken(): Promise<string | null> {
    if (!options?.twitchClientId || !options?.twitchClientSecret) return null;
    if (twitchToken && Date.now() < twitchToken.expiresAt - 60_000) {
      return twitchToken.token;
    }
    const body = new URLSearchParams({
      client_id: options.twitchClientId,
      client_secret: options.twitchClientSecret,
      grant_type: "client_credentials",
    });
    const res = await fetch("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      body,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    twitchToken = {
      token: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    };
    return twitchToken.token;
  }

  const streamTimer = setInterval(async () => {
    if (!client.isReady() || pollingStreams) return;
    if (!options?.twitchClientId && !options?.youtubeApiKey) return;

    pollingStreams = true;
    try {
      const db = getDb();
      const { settings } = await ensureActiveSeasonAndSettings(guildId, db);
      if (!settings.streamsEnabled || !settings.streamsChannelId) return;

      const rows = await db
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
          displayName: users.displayName,
        })
        .from(streamChannels)
        .innerJoin(users, eq(streamChannels.userId, users.id))
        .where(and(isNull(users.kickedAt), isNull(users.bannedAt)));

      if (rows.length === 0) return;

      const guild = await client.guilds.fetch(guildId);
      const ch = await guild.channels.fetch(settings.streamsChannelId).catch(() => null);
      if (!ch || !ch.isTextBased()) return;
      const tc = ch as TextChannel;
      const lang = (settings.defaultLang as SupportedLang) || "ru";
      let anyChanged = false;

      const applyStreamState = async (
        row: (typeof rows)[number],
        nowLive: boolean,
        liveTitle: string | null
      ) => {
        const displayName = row.displayName || row.handle;
        if (nowLive && !row.isLive) {
          const cooldownOk =
            !row.lastAnnouncedAt ||
            Date.now() - row.lastAnnouncedAt.getTime() >= STREAM_COOLDOWN_MS;
          let messageId = row.discordMessageId;
          let announcedAt = row.lastAnnouncedAt;
          if (cooldownOk) {
            const sent = await tc
              .send(
                buildStreamAnnouncement(
                  displayName,
                  row.platform,
                  row.channelUrl,
                  liveTitle,
                  lang
                )
              )
              .catch(() => null);
            if (sent) {
              messageId = sent.id;
              announcedAt = new Date();
            }
          }
          await db
            .update(streamChannels)
            .set({
              isLive: true,
              lastTitle: liveTitle,
              discordMessageId: messageId,
              lastAnnouncedAt: announcedAt,
            })
            .where(eq(streamChannels.id, row.id));
          anyChanged = true;
        } else if (!nowLive && row.isLive) {
          if (row.discordMessageId) {
            const msg = await tc.messages.fetch(row.discordMessageId).catch(() => null);
            if (msg) {
              await msg
                .edit(
                  buildStreamAnnouncement(
                    displayName,
                    row.platform,
                    row.channelUrl,
                    row.lastTitle,
                    lang,
                    { isOffline: true }
                  )
                )
                .catch(() => null);
            }
          }
          await db
            .update(streamChannels)
            .set({ isLive: false, discordMessageId: null })
            .where(eq(streamChannels.id, row.id));
          anyChanged = true;
        } else if (nowLive && row.isLive && liveTitle && liveTitle !== row.lastTitle) {
          await db
            .update(streamChannels)
            .set({ lastTitle: liveTitle })
            .where(eq(streamChannels.id, row.id));
          anyChanged = true;
        }
      };

      // 1. Twitch Helix polling
      const twitchRows = rows.filter((r) => r.platform === "twitch");
      if (twitchRows.length > 0 && options?.twitchClientId && options?.twitchClientSecret) {
        const token = await getTwitchAppToken().catch(() => null);
        if (token) {
          const byLogin = new Map<string, (typeof rows)[number]>();
          for (const r of twitchRows) {
            const login = extractTwitchLogin(r.channelUrl, r.handle);
            if (login) byLogin.set(login, r);
          }
          const logins = Array.from(byLogin.keys()).slice(0, 100);
          if (logins.length > 0) {
            const qs = logins.map((l) => `user_login=${encodeURIComponent(l)}`).join("&");
            const res = await fetch(`https://api.twitch.tv/helix/streams?${qs}`, {
              headers: {
                "Client-Id": options.twitchClientId,
                Authorization: `Bearer ${token}`,
              },
            }).catch(() => null);
            if (res && res.ok) {
              const data = (await res.json()) as {
                data?: Array<{ user_login: string; title: string; type: string }>;
              };
              const liveByLogin = new Map<string, string>();
              for (const st of data.data ?? []) {
                if (st.type === "live") {
                  liveByLogin.set(st.user_login.toLowerCase(), st.title);
                }
              }
              for (const [login, r] of byLogin.entries()) {
                const liveTitle = liveByLogin.get(login) ?? null;
                await applyStreamState(r, Boolean(liveTitle !== null), liveTitle);
              }
            }
          }
        }
      }

      // 2. YouTube Data API v3 polling (quota-safe 5m cooldown per channel)
      const ytRows = rows.filter((r) => r.platform === "youtube");
      if (ytRows.length > 0 && options?.youtubeApiKey) {
        for (const r of ytRows) {
          const prevPoll = ytLastPollAt.get(r.id) ?? 0;
          if (Date.now() - prevPoll < YOUTUBE_POLL_MIN_MS) continue;
          ytLastPollAt.set(r.id, Date.now());

          const target = extractYouTubeTarget(r.channelUrl, r.handle);
          if (!target) continue;
          let channelId = target.channelId;
          if (!channelId && target.forHandle) {
            channelId = ytChannelIdCache.get(target.forHandle);
            if (!channelId) {
              const chRes = await fetch(
                `https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent(target.forHandle)}&key=${encodeURIComponent(options.youtubeApiKey)}`
              ).catch(() => null);
              if (chRes && chRes.ok) {
                const chJson = (await chRes.json()) as { items?: Array<{ id: string }> };
                channelId = chJson.items?.[0]?.id;
                if (channelId) ytChannelIdCache.set(target.forHandle, channelId);
              }
            }
          }
          if (!channelId) continue;

          const searchRes = await fetch(
            `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${encodeURIComponent(channelId)}&eventType=live&type=video&maxResults=1&key=${encodeURIComponent(options.youtubeApiKey)}`
          ).catch(() => null);
          if (!searchRes || !searchRes.ok) continue;
          const searchJson = (await searchRes.json()) as {
            items?: Array<{ snippet?: { title?: string } }>;
          };
          const liveItem = searchJson.items?.[0];
          await applyStreamState(
            r,
            Boolean(liveItem),
            liveItem?.snippet?.title ?? null
          );
        }
      }

      if (anyChanged) {
        await emitRealtimeEvent({ topic: "roster" });
      }
    } catch (err) {
      console.warn("[stream-poller] Error:", (err as Error).message);
    } finally {
      pollingStreams = false;
    }
  }, 120_000);

  return { bizwarTimer, streamTimer };
}
