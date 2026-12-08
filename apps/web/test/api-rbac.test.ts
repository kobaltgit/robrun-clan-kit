import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireApiUser = vi.fn();
const mockGetDb = vi.fn();
const mockCallBotBridge = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireApiUser: (...args: unknown[]) => mockRequireApiUser(...args),
}));

vi.mock("@/lib/bridge", () => ({
  callBotBridge: (...args: unknown[]) => mockCallBotBridge(...args),
}));

vi.mock("@robrun/db", () => ({
  getDb: () => mockGetDb(),
  sql: (strings: TemplateStringsArray) => strings.join(""),
  and: vi.fn(),
  applyReputationDelta: vi.fn(),
  asc: vi.fn(),
  auditLogs: {},
  clanApplications: {},
  clanSettings: {},
  desc: vi.fn(),
  emitRealtimeEvent: vi.fn(),
  eq: vi.fn(),
  gte: vi.fn(),
  inArray: vi.fn(),
  isNotNull: vi.fn(),
  isNull: vi.fn(),
  ledgerEntries: {},
  ne: vi.fn(),
  operations: {},
  operationSignups: {},
  or: vi.fn(),
  reputationLogs: {},
  seasons: {},
  settlementOwnership: {},
  stashItems: {},
  stashRequests: {},
  streamChannels: {},
  userSeasonStats: {},
  users: {},
}));

import { GET as getHealth } from "../src/app/api/health/route";
import { GET as getApplications } from "../src/app/api/applications/route";
import { GET as getSetup, POST as postSetup } from "../src/app/api/setup/route";
import { GET as getRoster } from "../src/app/api/roster/route";
import { GET as getOperations } from "../src/app/api/operations/route";
import { GET as getTreasury } from "../src/app/api/treasury/route";

function makeAuthCtx(rank: "leader" | "officer" | "fighter" | "recruit") {
  return {
    user: { id: 1, rank, displayName: "Tester", discordId: "123", lang: "ru" },
    settings: { guildId: "guild-1", clanName: "RobRun" },
    activeSeason: { id: 1, seasonNumber: 1, status: "active" },
  };
}

describe("web API auth & RBAC guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/health returns 200 when DB responds and 500 on failure", async () => {
    mockGetDb.mockReturnValue({ execute: vi.fn().mockResolvedValue([{ "?column?": 1 }]) });
    const okRes = await getHealth();
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true, db: "connected" });

    mockGetDb.mockReturnValue({ execute: vi.fn().mockRejectedValue(new Error("db down")) });
    const errRes = await getHealth();
    expect(errRes.status).toBe(500);
    expect(await errRes.json()).toEqual({ ok: false, error: "db down" });
  });

  it("returns 401 Unauthorized for unauthenticated requests on protected routes", async () => {
    mockRequireApiUser.mockResolvedValue(null);

    expect((await getApplications()).status).toBe(401);
    expect((await getSetup()).status).toBe(401);
    expect(
      (
        await postSetup(
          new NextRequest("http://localhost:3000/api/setup", {
            method: "POST",
            body: JSON.stringify({ clanName: "Test" }),
          })
        )
      ).status
    ).toBe(401);
    expect((await getRoster()).status).toBe(401);
    expect((await getOperations()).status).toBe(401);
    expect((await getTreasury()).status).toBe(401);
  });

  it("enforces RBAC 403 Forbidden on /api/applications and /api/setup", async () => {
    mockRequireApiUser.mockResolvedValue(makeAuthCtx("fighter"));
    expect((await getApplications()).status).toBe(403);

    mockRequireApiUser.mockResolvedValue(makeAuthCtx("officer"));
    expect((await getSetup()).status).toBe(403);
    const postOfficer = await postSetup(
      new NextRequest("http://localhost:3000/api/setup", {
        method: "POST",
        body: JSON.stringify({ clanName: "Test" }),
      })
    );
    expect(postOfficer.status).toBe(403);
  });

  it("validates payload on POST /api/setup for leader", async () => {
    mockRequireApiUser.mockResolvedValue(makeAuthCtx("leader"));
    const res = await postSetup(
      new NextRequest("http://localhost:3000/api/setup", {
        method: "POST",
        body: JSON.stringify({ clanName: "x".repeat(81) }),
      })
    );
    expect(res.status).toBe(400);
  });
});
