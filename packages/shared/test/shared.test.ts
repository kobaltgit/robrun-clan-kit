import { describe, expect, it } from "vitest";
import {
  calculateBaseIncome,
  calculateLaundering,
  calculateLootSplit,
  calculatePreWipeJailYears,
  calculateSquadLoadout,
  calculateWeaponTtk,
  canAssignRank,
  canManageMemberTarget,
  canManagePermabans,
  computeTreasuryContributionRep,
  estimateRaidDecoders,
  evaluateHeavyCargo,
  getAssignableRanks,
  getDict,
  getTrustTier,
  isEligibleForBizwarInGame,
  isEligibleForFighterPromotion,
  resolveRankFromDiscordRoles,
  SettlementUpdateSchema,
  StreamSaveSchema,
} from "../src/index.js";

describe("ranks & RBAC", () => {
  it("resolves highest mapped Discord role or guild owner", () => {
    const mapping = {
      leaderRoleId: "r-lead",
      officerRoleId: "r-off",
      fighterRoleId: "r-fight",
      recruitRoleId: "r-rec",
    };
    expect(resolveRankFromDiscordRoles([], mapping, true)).toBe("leader");
    expect(resolveRankFromDiscordRoles(["r-rec", "r-off"], mapping)).toBe("officer");
    expect(resolveRankFromDiscordRoles(["r-rec"], mapping)).toBe("recruit");
    expect(resolveRankFromDiscordRoles(["unknown"], mapping)).toBeNull();
  });

  it("blocks recruit from bizwar in-game eligibility", () => {
    expect(isEligibleForBizwarInGame("recruit")).toBe(false);
    expect(isEligibleForBizwarInGame("fighter")).toBe(true);
    expect(isEligibleForBizwarInGame("officer")).toBe(true);
    expect(isEligibleForBizwarInGame("leader")).toBe(true);
  });

  it("enforces member target hierarchy, assignable ranks, and permaban permissions", () => {
    expect(canManageMemberTarget("leader", "leader", true)).toBe(false);
    expect(canManageMemberTarget("leader", "leader", false)).toBe(true);
    expect(canManageMemberTarget("leader", "officer", false)).toBe(true);
    expect(canManageMemberTarget("officer", "leader", false)).toBe(false);
    expect(canManageMemberTarget("officer", "officer", false)).toBe(false);
    expect(canManageMemberTarget("officer", "fighter", false)).toBe(true);
    expect(canManageMemberTarget("officer", "recruit", false)).toBe(true);
    expect(canManageMemberTarget("fighter", "recruit", false)).toBe(false);

    expect(getAssignableRanks("leader")).toEqual(["leader", "officer", "fighter", "recruit"]);
    expect(getAssignableRanks("officer")).toEqual(["fighter", "recruit"]);
    expect(getAssignableRanks("fighter")).toEqual([]);
    expect(canAssignRank("officer", "leader")).toBe(false);
    expect(canAssignRank("officer", "fighter")).toBe(true);

    expect(canManagePermabans("leader")).toBe(true);
    expect(canManagePermabans("officer")).toBe(false);
    expect(canManagePermabans("fighter")).toBe(false);
    expect(canManagePermabans("recruit")).toBe(false);
  });
});

describe("reputation & promotion", () => {
  it("computes scaled treasury contribution reputation", () => {
    expect(computeTreasuryContributionRep(0)).toBe(0);
    expect(computeTreasuryContributionRep(1_000)).toBe(0);
    expect(computeTreasuryContributionRep(4_999)).toBe(0);
    expect(computeTreasuryContributionRep(5_000)).toBe(2);
    expect(computeTreasuryContributionRep(10_000)).toBe(2);
    expect(computeTreasuryContributionRep(50_000)).toBe(10);
    expect(computeTreasuryContributionRep(500_000)).toBe(40);
  });

  it("evaluates trust tiers and recruit promotion hint", () => {
    expect(getTrustTier(10)).toBe("new");
    expect(getTrustTier(45)).toBe("verified");
    expect(getTrustTier(150)).toBe("reliable");
    expect(getTrustTier(320)).toBe("veteran");

    expect(
      isEligibleForFighterPromotion({
        rank: "recruit",
        seasonRep: 55,
        opsAttended: 3,
        opsMissed: 0,
        treasuryContributed: 30_000,
      })
    ).toBe(true);

    expect(
      isEligibleForFighterPromotion({
        rank: "recruit",
        seasonRep: 80,
        opsAttended: 4,
        opsMissed: 1,
        treasuryContributed: 50_000,
      })
    ).toBe(false);
  });
});

describe("8 ROB RUN calculators", () => {
  it("estimates base raid decoders", () => {
    const res = estimateRaidDecoders({
      regularDoors: 2,
      reinforcedDoors: 2,
      safes: 1,
      securityPanels: 1,
    });
    expect(res.greenDecoders).toBe(3);
    expect(res.purpleDecoders).toBe(5);
    expect(res.goldDecoders).toBe(2);
    expect(res.estimatedCashUsd).toBeGreaterThan(0);
  });

  it("splits heist loot with notoriety bonus & clan tax", () => {
    const res = calculateLootSplit({
      items: [{ name: "Antique", baseFenceMinUsd: 10_000, baseFenceMaxUsd: 15_000, qty: 2 }],
      rawDirtyCashUsd: 20_000,
      notorietyBonusPct: 10,
      clanTaxPct: 20,
      participantCount: 4,
    });
    expect(res.itemsMinUsd).toBe(22_000);
    expect(res.grossDirtyMinUsd).toBe(42_000);
    expect(res.clanTaxMinUsd).toBe(8_400);
    expect(res.perMemberMinUsd).toBe(8_400);
  });

  it("calculates configurable laundering presets without hardcoded 50%", () => {
    const own = calculateLaundering({
      dirtyCashUsd: 100_000,
      preset: "own_plot",
      banknoteCounterTier: 2,
      districtControlBoost: true,
    });
    expect(own.feePct).toBe(0);
    expect(own.cleanOutputUsd).toBe(100_000);

    const tenant = calculateLaundering({
      dirtyCashUsd: 100_000,
      preset: "tenant_5pct",
    });
    expect(tenant.feeLostUsd).toBe(5_000);
    expect(tenant.cleanOutputUsd).toBe(95_000);
  });

  it("calculates squad loadout budget and missing stash delta", () => {
    const res = calculateSquadLoadout({
      format: "6v6",
      reserveCount: 2,
      kitLines: [
        { itemId: "armor", name: "Armor", unitCostUsd: 15_000, qtyPerFighter: 1, stashAvailableQty: 5 },
      ],
    });
    expect(res.totalFighters).toBe(8);
    expect(res.totalBudgetUsd).toBe(120_000);
    expect(res.netPurchaseUsd).toBe(45_000);
  });

  it("calculates base & business net income", () => {
    const res = calculateBaseIncome({
      chemLabHourlyUsd: 15_000,
      growRoomHourlyUsd: 10_000,
      controlledBusinessesHourlyUsd: 25_000,
      settlementTaxHourlyUsd: 5_000,
      upkeepHourlyUsd: 5_000,
      upgradeCostUsd: 100_000,
    });
    expect(res.netHourlyUsd).toBe(50_000);
    expect(res.paybackHours).toBe(2);
  });

  it("calculates weapon TTK accurately", () => {
    const ttk = calculateWeaponTtk(
      {
        id: "apscalar_m1",
        name_ru: "AP Scalar Mk1",
        name_en: "AP Scalar Mk1",
        damage: 14,
        headshot_damage: 21,
        rounds_per_minute: 1000,
        magazine: 25,
        full_damage_range_m: 30,
        damage_per_second: 233,
        source: "ROB RUN Wiki",
      },
      100
    );
    expect(ttk.shotsToKillBody).toBe(8);
    expect(ttk.shotsToKillHead).toBe(5);
    expect(ttk.ttkBodyMs).toBe(420);
    expect(ttk.requiresReloadBody).toBe(false);
  });

  it("caps pre-wipe jail years at 40 per server cycle", () => {
    const partial = calculatePreWipeJailYears({
      confiscatedAssetsAndCashUsd: 5_500_000,
      existingTotalYears: 120,
    });
    expect(partial.earnedYearsThisWipe).toBe(11);
    expect(partial.cappedAtCycleMax).toBe(false);
    expect(partial.missingUsdForMax40Years).toBe(14_500_000);

    const maxed = calculatePreWipeJailYears({
      confiscatedAssetsAndCashUsd: 30_000_000,
      existingTotalYears: 120,
    });
    expect(maxed.earnedYearsThisWipe).toBe(40);
    expect(maxed.cappedAtCycleMax).toBe(true);
    expect(maxed.projectedTotalYears).toBe(160);
  });

  it("evaluates heavy cargo sales center vs workbench", () => {
    const res = evaluateHeavyCargo({
      directSaleUsd: 40_000,
      salesCenterPlotBonusPct: 15,
      workbenchAvgYieldUsd: 52_000,
      workbenchCostUsd: 2_000,
      convoyRiskPct: 20,
    });
    expect(res.directSaleWithBonusUsd).toBe(46_000);
    expect(res.riskAdjustedSalesCenterUsd).toBe(36_800);
    expect(res.netWorkbenchExpectedUsd).toBe(50_000);
    expect(res.recommendation).toBe("open_workbench");
  });

  it("returns RU and EN i18n dictionaries", async () => {
    expect(getDict("ru").ranks.leader).toBe("Лидер");
    expect(getDict("en").ranks.leader).toBe("Leader");
    expect(getDict("ru").maps.prison).toBe("Тюрьма");
    expect(getDict("en").maps.prison).toBe("Prison");
    const { MapMarkerCreateSchema } = await import("../src/index.js");
    expect(
      MapMarkerCreateSchema.safeParse({
        mapId: "prison",
        x: 350,
        y: 250,
        category: "note",
        title: "Yard spot",
      }).success
    ).toBe(true);

    expect(
      StreamSaveSchema.safeParse({
        platform: "twitch",
        handle: "Streamer",
        channelUrl: "https://twitch.tv/streamer",
      }).success
    ).toBe(true);
    expect(
      StreamSaveSchema.safeParse({
        platform: "twitch",
        channelUrl: "javascript:alert(1)",
      }).success
    ).toBe(false);

    expect(
      SettlementUpdateSchema.safeParse({
        hexId: "hex-1",
        districtId: "district-9",
        ownerType: "clan",
        taxRatePct: 5,
      }).success
    ).toBe(true);
    expect(
      SettlementUpdateSchema.safeParse({
        hexId: "hex-1",
        districtId: "district-9",
        taxRatePct: 120,
      }).success
    ).toBe(false);
  });
});
