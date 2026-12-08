import type { AddressInfo } from "node:net";
import { Collection } from "discord.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@robrun/db", () => ({
  ensureActiveSeasonAndSettings: vi.fn().mockResolvedValue({
    settings: { defaultLang: "ru" },
    activeSeason: { id: 1 },
  }),
  eq: vi.fn(),
  getDb: vi.fn(() => ({})),
  raidAlerts: {},
  stashRequests: {},
  streamChannels: {},
  users: {},
}));

import { startInternalBridgeServer } from "../src/bridge.js";

describe("internal bridge server auth & health", () => {
  const secret = "test_bridge_secret_32_chars_long";
  let server: ReturnType<typeof startInternalBridgeServer>;
  let baseUrl = "";

  beforeAll(async () => {
    const mockGuild = {
      id: "guild-1",
      name: "RobRun Test Guild",
      roles: {
        everyone: { id: "r2" },
        fetch: vi.fn().mockResolvedValue(undefined),
        cache: new Collection([
          ["r1", { id: "r1", name: "Leader", managed: false }],
          ["r2", { id: "r2", name: "@everyone", managed: false }],
        ]),
      },
      channels: {
        fetch: vi.fn().mockResolvedValue(undefined),
        cache: new Collection([
          ["c1", { id: "c1", name: "general", type: 0 }],
        ]),
      },
    };

    const mockClient = {
      isReady: () => true,
      guilds: {
        fetch: vi.fn().mockResolvedValue(mockGuild),
      },
    } as never;

    server = startInternalBridgeServer(
      mockClient,
      "guild-1",
      secret,
      0,
      "http://localhost:3000"
    );

    await new Promise<void>((resolve) => {
      if (server.listening) return resolve();
      server.once("listening", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("allows /health without bridge secret", async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, botReady: true });
  });

  it("rejects /internal/* requests without valid x-bridge-secret", async () => {
    const noSecret = await fetch(`${baseUrl}/internal/guild-metadata`);
    expect(noSecret.status).toBe(401);

    const badSecret = await fetch(`${baseUrl}/internal/guild-metadata`, {
      headers: { "x-bridge-secret": "wrong" },
    });
    expect(badSecret.status).toBe(401);
  });

  it("returns guild metadata when valid x-bridge-secret is provided", async () => {
    const res = await fetch(`${baseUrl}/internal/guild-metadata`, {
      headers: { "x-bridge-secret": secret },
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      guildId: string;
      roles: Array<{ id: string; name: string }>;
      channels: Array<{ id: string; name: string }>;
    };
    expect(json.guildId).toBe("guild-1");
    expect(json.roles).toEqual([{ id: "r1", name: "Leader" }]);
    expect(json.channels).toEqual([{ id: "c1", name: "general" }]);
  });
});
