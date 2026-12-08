import { afterEach, describe, expect, it } from "vitest";
import { getBotConfig } from "../src/config.js";

describe("getBotConfig", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("throws when required bot env vars are missing", () => {
    delete process.env.DISCORD_BOT_TOKEN;
    delete process.env.DISCORD_CLIENT_ID;
    delete process.env.DISCORD_GUILD_ID;
    delete process.env.INTERNAL_BRIDGE_SECRET;

    expect(() => getBotConfig()).toThrow(/Missing required bot env vars/);
  });

  it("returns config with defaults when required env vars are provided", () => {
    process.env.DISCORD_BOT_TOKEN = "bot-token";
    process.env.DISCORD_CLIENT_ID = "client-id";
    process.env.DISCORD_GUILD_ID = "guild-id";
    process.env.INTERNAL_BRIDGE_SECRET = "bridge-secret";
    delete process.env.INTERNAL_BRIDGE_PORT;
    delete process.env.APP_URL;

    const cfg = getBotConfig();
    expect(cfg).toMatchObject({
      token: "bot-token",
      clientId: "client-id",
      guildId: "guild-id",
      bridgeSecret: "bridge-secret",
      bridgePort: 3001,
      appUrl: "http://localhost:3000",
    });
  });
});
