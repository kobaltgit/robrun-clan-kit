import { describe, expect, it } from "vitest";
import {
  APPLICATION_STATUSES,
  createApplicationSchema,
  getAllMappedRoleIds,
  getDict,
  getRoleIdForRank,
  resolveChannelRoleAccess,
  reviewApplicationSchema,
} from "../src/index.js";

describe("recruitment channel access matrix & role helpers", () => {
  const mapping = {
    leaderRoleId: "r-lead",
    officerRoleId: "r-off",
    fighterRoleId: "r-fight",
    recruitRoleId: "r-rec",
  };

  it("maps each clan rank to its configured role ID", () => {
    expect(getRoleIdForRank("leader", mapping)).toBe("r-lead");
    expect(getRoleIdForRank("officer", mapping)).toBe("r-off");
    expect(getRoleIdForRank("fighter", mapping)).toBe("r-fight");
    expect(getRoleIdForRank("recruit", mapping)).toBe("r-rec");
    expect(getRoleIdForRank("recruit", {})).toBeNull();
  });

  it("builds correct staff, clan, and public_apply role access lists", () => {
    expect(resolveChannelRoleAccess("staff", mapping)).toEqual([
      { roleId: "r-lead", mode: "allow" },
      { roleId: "r-off", mode: "allow" },
      { roleId: "r-fight", mode: "deny" },
      { roleId: "r-rec", mode: "deny" },
    ]);

    expect(resolveChannelRoleAccess("clan", mapping)).toEqual([
      { roleId: "r-lead", mode: "allow" },
      { roleId: "r-off", mode: "allow" },
      { roleId: "r-fight", mode: "allow" },
      { roleId: "r-rec", mode: "allow" },
    ]);

    expect(resolveChannelRoleAccess("public_apply", mapping)).toEqual([
      { roleId: "r-lead", mode: "deny" },
      { roleId: "r-off", mode: "deny" },
      { roleId: "r-fight", mode: "deny" },
      { roleId: "r-rec", mode: "deny" },
    ]);

    expect(resolveChannelRoleAccess("voice", mapping)).toEqual([
      { roleId: "r-lead", mode: "allow" },
      { roleId: "r-off", mode: "allow" },
      { roleId: "r-fight", mode: "allow" },
      { roleId: "r-rec", mode: "allow" },
    ]);
  });

  it("deduplicates duplicate role IDs with priority leader > officer > fighter > recruit", () => {
    const sharedMapping = {
      leaderRoleId: "r-admin",
      officerRoleId: "r-staff",
      fighterRoleId: "r-staff",
      recruitRoleId: "r-rec",
    };

    expect(getAllMappedRoleIds(sharedMapping)).toEqual(["r-admin", "r-staff", "r-rec"]);
    expect(resolveChannelRoleAccess("staff", sharedMapping)).toEqual([
      { roleId: "r-admin", mode: "allow" },
      { roleId: "r-staff", mode: "allow" },
      { roleId: "r-rec", mode: "deny" },
    ]);
  });
});

describe("recruitment schemas & i18n", () => {
  it("validates createApplicationSchema and reviewApplicationSchema", () => {
    expect(APPLICATION_STATUSES).toEqual(["pending", "approved", "rejected"]);

    expect(
      createApplicationSchema.safeParse({
        inGameNick: "Ghost_Runner",
        hoursAndVeteran: "450h, Veteran OK",
        playstyleAndPrime: "PvP/Bizwars 19:00-23:00 MSK",
        referralNote: "Invited by Officer",
      }).success
    ).toBe(true);

    expect(
      createApplicationSchema.safeParse({
        inGameNick: "A",
        hoursAndVeteran: "",
        playstyleAndPrime: "x",
      }).success
    ).toBe(false);

    expect(
      reviewApplicationSchema.safeParse({
        decision: "approve",
        assignedRank: "recruit",
      }).success
    ).toBe(true);

    expect(
      reviewApplicationSchema.safeParse({
        decision: "approve",
      }).success
    ).toBe(false);

    expect(
      reviewApplicationSchema.safeParse({
        decision: "reject",
        reason: "Insufficient hours",
      }).success
    ).toBe(true);

    expect(
      reviewApplicationSchema.safeParse({
        decision: "reject_ban",
      }).success
    ).toBe(false);

    expect(
      reviewApplicationSchema.safeParse({
        decision: "reject_ban",
        reason: "Toxic / spy",
      }).success
    ).toBe(true);
  });

  it("includes RU and EN applications translations", () => {
    expect(getDict("ru").applications.approveRecruit).toBe("Принять как Новобранца");
    expect(getDict("en").applications.approveRecruit).toBe("Approve as Recruit");
  });
});
