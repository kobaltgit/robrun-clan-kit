export function getBotConfig() {
  const token = process.env.DISCORD_BOT_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  const guildId = process.env.DISCORD_GUILD_ID;
  const bridgeSecret = process.env.INTERNAL_BRIDGE_SECRET;

  if (!token || !clientId || !guildId || !bridgeSecret) {
    throw new Error(
      "Missing required bot env vars: DISCORD_BOT_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID, INTERNAL_BRIDGE_SECRET"
    );
  }

  return {
    token,
    clientId,
    guildId,
    bridgeSecret,
    bridgePort: Number(process.env.INTERNAL_BRIDGE_PORT || 3001),
    appUrl: process.env.APP_URL || "http://localhost:3000",
    twitchClientId: process.env.TWITCH_CLIENT_ID || "",
    twitchClientSecret: process.env.TWITCH_CLIENT_SECRET || "",
    youtubeApiKey: process.env.YOUTUBE_API_KEY || "",
  };
}
