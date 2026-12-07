import { Client, Events, GatewayIntentBits } from "discord.js";
import { ensureActiveSeasonAndSettings } from "@robrun/db";
import { getBotConfig } from "./config.js";
import { registerGuildCommands } from "./commands.js";
import { attachBotEvents } from "./events.js";
import { startInternalBridgeServer } from "./bridge.js";
import { startBotTimers } from "./jobs.js";

async function main() {
  const cfg = getBotConfig();

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildVoiceStates,
    ],
  });

  attachBotEvents(client, cfg.guildId, cfg.appUrl);

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`[bot] Logged in as ${readyClient.user.tag}`);
    await ensureActiveSeasonAndSettings(cfg.guildId);
    await registerGuildCommands(cfg.token, cfg.clientId, cfg.guildId);
    startInternalBridgeServer(
      client,
      cfg.guildId,
      cfg.bridgeSecret,
      cfg.bridgePort,
      cfg.appUrl
    );
    startBotTimers(client, cfg.guildId, {
      twitchClientId: cfg.twitchClientId,
      twitchClientSecret: cfg.twitchClientSecret,
      youtubeApiKey: cfg.youtubeApiKey,
    });
  });

  await client.login(cfg.token);
}

main().catch((err) => {
  console.error("[bot] Fatal startup error:", err);
  process.exit(1);
});
