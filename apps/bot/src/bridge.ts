import http from "node:http";
import { ChannelType, type Client, type TextChannel } from "discord.js";
import {
  ensureActiveSeasonAndSettings,
  eq,
  getDb,
  raidAlerts,
  stashRequests,
  streamChannels,
  users,
} from "@robrun/db";
import {
  CLAN_RANKS,
  reviewApplicationSchema,
  type ClanRank,
  type SupportedLang,
} from "@robrun/shared";
import {
  buildRaidAlertMessage,
  buildShipmentTargetMessage,
  buildStashRequestMessage,
  buildStreamAnnouncement,
} from "./embeds.js";
import {
  archiveSeasonOnWipe,
  autoProvisionGuildLayout,
  cleanupOperationVoiceChannel,
  kickMemberEverywhere,
  permabanMemberEverywhere,
  reviewClanApplication,
  syncMemberDiscordRole,
  syncOperationEmbed,
  unbanMemberEverywhere,
} from "./services/clanActions.js";

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export function startInternalBridgeServer(
  client: Client,
  guildId: string,
  secret: string,
  port: number,
  appUrl: string
) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://localhost:${port}`);
      if (url.pathname === "/health") {
        sendJson(res, 200, { ok: true, botReady: client.isReady() });
        return;
      }

      const provided = req.headers["x-bridge-secret"];
      if (provided !== secret) {
        sendJson(res, 401, { error: "Unauthorized" });
        return;
      }

      const guild = await client.guilds.fetch(guildId);
      const db = getDb();
      const { settings } = await ensureActiveSeasonAndSettings(guildId, db);
      const lang = (settings.defaultLang as SupportedLang) || "ru";

      if (req.method === "GET" && url.pathname === "/internal/guild-metadata") {
        await guild.roles.fetch();
        await guild.channels.fetch();
        sendJson(res, 200, {
          guildId: guild.id,
          guildName: guild.name,
          roles: guild.roles.cache
            .filter((r) => !r.managed && r.id !== guild.roles.everyone.id)
            .map((r) => ({ id: r.id, name: r.name })),
          channels: guild.channels.cache
            .filter((c) => c.type === ChannelType.GuildText)
            .map((c) => ({ id: c.id, name: c.name })),
        });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/setup/apply") {
        const body = await readJsonBody(req);
        const updated = await autoProvisionGuildLayout(guild, {
          clanName: typeof body.clanName === "string" ? body.clanName : undefined,
          defaultLang: body.defaultLang === "en" ? "en" : "ru",
          streamsEnabled: Boolean(body.streamsEnabled),
          kickMode: body.kickMode === "guild" ? "guild" : "roles",
          roleIds: (body.roleIds as Record<string, string>) || undefined,
          channelIds: (body.channelIds as Record<string, string>) || undefined,
          actorDiscordId: typeof body.actorDiscordId === "string" ? body.actorDiscordId : undefined,
        });
        sendJson(res, 200, { settings: updated });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/operations/cleanup-voice") {
        const body = await readJsonBody(req);
        const opId = Number(body.operationId);
        if (!Number.isInteger(opId) || opId <= 0) {
          sendJson(res, 400, { error: "Invalid operationId" });
          return;
        }
        const cleaned = await cleanupOperationVoiceChannel(guild, opId);
        sendJson(res, 200, { cleaned });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/operations/delete-message") {
        const body = await readJsonBody(req);
        const channelId = typeof body.channelId === "string" ? body.channelId : null;
        const messageId = typeof body.messageId === "string" ? body.messageId : null;
        if (!channelId || !messageId) {
          sendJson(res, 200, { deleted: false });
          return;
        }
        const ch = await guild.channels.fetch(channelId).catch(() => null);
        if (ch && ch.isTextBased()) {
          const msg = await (ch as TextChannel).messages.fetch(messageId).catch(() => null);
          if (msg) {
            await msg.delete().catch(() => null);
            sendJson(res, 200, { deleted: true });
            return;
          }
        }
        sendJson(res, 200, { deleted: false });
        return;
      }

      if (req.method === "POST" && url.pathname.startsWith("/internal/operations/")) {
        const parts = url.pathname.split("/");
        const opId = Number(parts[3]);
        const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
        const result = await syncOperationEmbed(guild, opId, appUrl, {
          createVoiceChannel: Boolean(body.createVoiceChannel),
        });
        sendJson(res, 200, { synced: Boolean(result), result });
        return;
      }

      if (req.method === "POST" && url.pathname.startsWith("/internal/raid/")) {
        const alertId = Number(url.pathname.split("/")[3]);
        const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
        const [alert] = await db
          .select()
          .from(raidAlerts)
          .where(eq(raidAlerts.id, alertId))
          .limit(1);
        if (!alert || !settings.raidAlertChannelId) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const ch = await guild.channels.fetch(settings.raidAlertChannelId).catch(() => null);
        if (!ch || !ch.isTextBased()) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const [actor] = alert.triggeredByUserId
          ? await db.select().from(users).where(eq(users.id, alert.triggeredByUserId)).limit(1)
          : [];
        const resolvedByUserId =
          typeof body.resolvedByUserId === "number" ? body.resolvedByUserId : null;
        const [resolver] =
          alert.status === "resolved" && resolvedByUserId
            ? await db.select().from(users).where(eq(users.id, resolvedByUserId)).limit(1)
            : [];
        const payload = buildRaidAlertMessage(
          alert.id,
          alert.location,
          actor?.displayName ?? "Clan HQ",
          alert.status as "active" | "resolved",
          lang,
          appUrl,
          resolver?.displayName ?? null
        );
        const tc = ch as TextChannel;
        if (alert.discordMessageId) {
          const msg = await tc.messages.fetch(alert.discordMessageId).catch(() => null);
          if (msg) {
            await msg.edit(payload);
            sendJson(res, 200, { synced: true, messageId: msg.id });
            return;
          }
        }
        const sent = await tc.send({ content: "@here", ...payload });
        await db
          .update(raidAlerts)
          .set({ discordChannelId: tc.id, discordMessageId: sent.id })
          .where(eq(raidAlerts.id, alert.id));
        sendJson(res, 200, { synced: true, messageId: sent.id });
        return;
      }

      if (req.method === "POST" && url.pathname.startsWith("/internal/stash-requests/")) {
        const reqId = Number(url.pathname.split("/")[3]);
        const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
        const [row] = await db
          .select()
          .from(stashRequests)
          .where(eq(stashRequests.id, reqId))
          .limit(1);
        if (!row || !settings.stashChannelId) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const ch = await guild.channels.fetch(settings.stashChannelId).catch(() => null);
        if (!ch || !ch.isTextBased()) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const [requester] = row.requesterUserId
          ? await db.select().from(users).where(eq(users.id, row.requesterUserId)).limit(1)
          : [];
        const fulfilledByUserId =
          typeof body.fulfilledByUserId === "number" ? body.fulfilledByUserId : null;
        const [contributor] = fulfilledByUserId
          ? await db.select().from(users).where(eq(users.id, fulfilledByUserId)).limit(1)
          : [];
        const payload = buildStashRequestMessage(
          {
            id: row.id,
            itemName: row.itemName,
            qtyNeeded: row.qtyNeeded,
            qtyFulfilled: row.qtyFulfilled,
            requester: requester?.displayName ?? "Clan",
            status: row.status,
            note: row.note,
            fulfilledBy: contributor?.displayName ?? null,
          },
          lang
        );
        const tc = ch as TextChannel;
        if (row.discordMessageId) {
          const msg = await tc.messages.fetch(row.discordMessageId).catch(() => null);
          if (msg) {
            await msg.edit(payload);
            sendJson(res, 200, { synced: true });
            return;
          }
        }
        const sent = await tc.send(payload);
        await db
          .update(stashRequests)
          .set({ discordChannelId: tc.id, discordMessageId: sent.id })
          .where(eq(stashRequests.id, row.id));
        sendJson(res, 200, { synced: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/kick") {
        const body = await readJsonBody(req);
        const discordId = String(body.discordId || "");
        const reason = String(body.reason || "Kicked from Clan HQ");
        const actorUserId = typeof body.actorUserId === "number" ? body.actorUserId : null;
        await kickMemberEverywhere(guild, discordId, reason, actorUserId, appUrl);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/permaban") {
        const body = await readJsonBody(req);
        const discordId = String(body.discordId || "");
        const reason = String(body.reason || "Permanently banned from Clan HQ");
        const actorUserId = typeof body.actorUserId === "number" ? body.actorUserId : null;
        await permabanMemberEverywhere(guild, discordId, reason, actorUserId, { appUrl });
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/unban") {
        const body = await readJsonBody(req);
        const discordId = String(body.discordId || "");
        const actorUserId = typeof body.actorUserId === "number" ? body.actorUserId : null;
        await unbanMemberEverywhere(guild, discordId, actorUserId);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/shipments/target") {
        const body = await readJsonBody(req);
        const chId = settings.announcementsChannelId || settings.stashChannelId;
        if (!chId) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const ch = await guild.channels.fetch(chId).catch(() => null);
        if (!ch || !ch.isTextBased()) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const payload = buildShipmentTargetMessage(
          {
            nameRu: String(body.nameRu || body.shipmentId || "Target"),
            nameEn: String(body.nameEn || body.shipmentId || "Target"),
            unlockCostUsd: Number(body.unlockCostUsd || 0),
            action:
              body.action === "removed" || body.action === "unlocked"
                ? body.action
                : "added",
            actorName: String(body.actorName || "Clan HQ"),
          },
          lang,
          appUrl
        );
        await (ch as TextChannel).send(payload);
        sendJson(res, 200, { synced: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/season/announce") {
        const body = await readJsonBody(req);
        if (!settings.announcementsChannelId) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const ch = await guild.channels.fetch(settings.announcementsChannelId).catch(() => null);
        if (!ch || !ch.isTextBased()) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const serverName = String(body.serverName || "");
        const actorName = String(body.actorName || "Clan HQ");
        const isRu = lang !== "en";
        await (ch as TextChannel).send({
          content: isRu
            ? `🌐 **Сервер клана обновлён:** \`${serverName}\` (обновил ${actorName})\n${appUrl}`
            : `🌐 **Clan Server Updated:** \`${serverName}\` (by ${actorName})\n${appUrl}`,
        });
        sendJson(res, 200, { synced: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/wipe") {
        const body = await readJsonBody(req);
        const serverName = String(body.serverName || "EU #1");
        const actorUserId = typeof body.actorUserId === "number" ? body.actorUserId : null;
        const nextSeason = await archiveSeasonOnWipe(guild, serverName, actorUserId);
        sendJson(res, 200, { ok: true, season: nextSeason });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/stream") {
        const body = await readJsonBody(req);
        const channelRowId = Number(body.streamChannelId);
        const [row] = await db
          .select()
          .from(streamChannels)
          .where(eq(streamChannels.id, channelRowId))
          .limit(1);
        if (!row || !settings.streamsEnabled || !settings.streamsChannelId) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const [streamer] = await db.select().from(users).where(eq(users.id, row.userId)).limit(1);
        const ch = await guild.channels.fetch(settings.streamsChannelId).catch(() => null);
        if (!ch || !ch.isTextBased()) {
          sendJson(res, 200, { synced: false });
          return;
        }
        const tc = ch as TextChannel;
        const displayName = streamer?.displayName ?? row.handle;

        if (!row.isLive) {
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
            .set({ discordMessageId: null })
            .where(eq(streamChannels.id, row.id));
          sendJson(res, 200, { synced: true, isLive: false });
          return;
        }

        const payload = buildStreamAnnouncement(
          displayName,
          row.platform,
          row.channelUrl,
          row.lastTitle,
          lang
        );
        if (row.discordMessageId) {
          const existingMsg = await tc.messages.fetch(row.discordMessageId).catch(() => null);
          if (existingMsg) {
            await existingMsg.edit(payload).catch(() => null);
            sendJson(res, 200, { synced: true, isLive: true });
            return;
          }
        }
        const sent = await tc.send(payload);
        await db
          .update(streamChannels)
          .set({ discordMessageId: sent.id, lastAnnouncedAt: new Date() })
          .where(eq(streamChannels.id, row.id));
        sendJson(res, 200, { synced: true, isLive: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/internal/members/sync-role") {
        const body = await readJsonBody(req);
        const discordId = typeof body.discordId === "string" ? body.discordId : "";
        const rank = body.rank as ClanRank;
        if (!discordId || !CLAN_RANKS.includes(rank)) {
          sendJson(res, 400, { error: "Invalid discordId or rank" });
          return;
        }
        const result = await syncMemberDiscordRole(guild, discordId, rank);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (
        req.method === "POST" &&
        url.pathname.startsWith("/internal/applications/") &&
        url.pathname.endsWith("/review")
      ) {
        const appId = Number(url.pathname.split("/")[3]);
        if (!Number.isInteger(appId) || appId <= 0) {
          sendJson(res, 400, { error: "Invalid application ID" });
          return;
        }
        const body = await readJsonBody(req);
        const parsed = reviewApplicationSchema.safeParse(body);
        if (!parsed.success) {
          sendJson(res, 400, { error: "Invalid review payload" });
          return;
        }

        const result = await reviewClanApplication(
          guild,
          {
            applicationId: appId,
            decision: parsed.data.decision,
            assignedRank: parsed.data.assignedRank,
            reason: parsed.data.reason,
            actorUserId: typeof body.actorUserId === "number" ? body.actorUserId : null,
            actorDiscordId: typeof body.actorDiscordId === "string" ? body.actorDiscordId : null,
          },
          appUrl
        );

        if (!result.ok) {
          const status =
            result.code === "FORBIDDEN"
              ? 403
              : result.code === "NOT_PENDING_OR_NOT_FOUND"
              ? 409
              : 422;
          sendJson(res, status, { error: result.error, code: result.code });
          return;
        }

        sendJson(res, 200, { ok: true, application: result.application });
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      const msg = (err as Error).message || "Internal bridge error";
      const code = (err as { code?: number }).code;
      const status =
        msg.startsWith("ALREADY_ARCHIVED")
          ? 409
          : msg.startsWith("FORBIDDEN") || msg.startsWith("OWNER_IMMUTABLE") || code === 50013
          ? 403
          : 500;
      console.error("[bridge] Error:", err);
      sendJson(res, status, { error: msg });
    }
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`[bot] Internal HTTP bridge listening on :${port}`);
  });
  return server;
}
