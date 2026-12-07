import { describe, expect, it } from "vitest";
import {
  calculateShipmentChainCost,
  formatShipmentStat,
  getShipmentBranch,
  getShipmentChainIds,
  SHIPMENT_BRANCHES,
  ShipmentActionSchema,
  type ShipmentGraphNode,
} from "../src/index.js";

const SAMPLE_NODES: ShipmentGraphNode[] = [
  { id: "root_a", category: "custom_node_cars", unlock_cost_usd: 50_000, years_required: 0, prerequisites: [] },
  { id: "root_b", category: "custom_node_cars", unlock_cost_usd: 20_000, years_required: 10, prerequisites: [] },
  { id: "mid_1", category: "custom_node_cars", unlock_cost_usd: 100_000, years_required: 25, prerequisites: ["root_a"] },
  { id: "mid_2", category: "custom_node_cars", unlock_cost_usd: 80_000, years_required: 0, prerequisites: ["root_b"] },
  {
    id: "leaf_diamond",
    category: "custom_node_cars",
    unlock_cost_usd: 220_000,
    years_required: 75,
    prerequisites: ["mid_1", "mid_2", "root_a"],
  },
];

describe("shipments domain logic", () => {
  it("contains all 8 shipment branches with metadata", () => {
    expect(SHIPMENT_BRANCHES).toHaveLength(8);
    expect(getShipmentBranch("custom_node_gadjets")?.name_ru).toBe("Гаджеты");
    expect(getShipmentBranch("unknown")).toBeUndefined();
  });

  it("builds topological prerequisite chains with branching and deduplication", () => {
    expect(getShipmentChainIds(SAMPLE_NODES, "leaf_diamond")).toEqual([
      "root_a",
      "mid_1",
      "root_b",
      "mid_2",
      "leaf_diamond",
    ]);
    expect(getShipmentChainIds(SAMPLE_NODES, "missing_node")).toEqual([]);
  });

  it("guards against cycles in prerequisites", () => {
    const cyclic: ShipmentGraphNode[] = [
      { id: "a", unlock_cost_usd: 10_000, prerequisites: ["b"] },
      { id: "b", unlock_cost_usd: 20_000, prerequisites: ["a"] },
      { id: "c", unlock_cost_usd: 30_000, prerequisites: ["b"] },
    ];
    const chain = getShipmentChainIds(cyclic, "c");
    expect(chain).toEqual(["a", "b", "c"]);
  });

  it("calculates full and remaining chain cost accurately", () => {
    const summary = calculateShipmentChainCost(SAMPLE_NODES, "leaf_diamond", ["root_a", "mid_1"]);
    expect(summary.totalCostUsd).toBe(470_000);
    expect(summary.remainingCostUsd).toBe(320_000);
    expect(summary.missingIds).toEqual(["root_b", "mid_2", "leaf_diamond"]);
    expect(summary.maxYearsRequired).toBe(75);
  });

  it("validates ShipmentActionSchema payloads", () => {
    expect(
      ShipmentActionSchema.safeParse({
        action: "unlock_chain",
        shipmentId: "car_steering_rack_2",
      }).success
    ).toBe(true);

    expect(
      ShipmentActionSchema.safeParse({
        action: "toggle_target",
        shipmentId: "lockpick_1",
        priority: 3,
      }).success
    ).toBe(true);

    expect(
      ShipmentActionSchema.safeParse({
        action: "invalid_action",
        shipmentId: "lockpick_1",
      }).success
    ).toBe(false);

    expect(
      ShipmentActionSchema.safeParse({
        action: "toggle_user",
        shipmentId: "",
      }).success
    ).toBe(false);
  });

  it("formats shipment item stats into natural Russian and English", () => {
    expect(formatShipmentStat("Rate of fire", "333 rounds/min", "ru")).toEqual({
      label: "Скорострельность",
      value: "333 выстр/мин",
    });
    expect(formatShipmentStat("Dirty cash limit", "50,000,000", "ru")).toEqual({
      label: "Лимит грязных денег",
      value: "$50,000,000",
    });
    expect(formatShipmentStat("Hacking without a key", "Yes", "ru")).toEqual({
      label: "Взлом без ключа",
      value: "Да",
    });
    expect(formatShipmentStat("Decoders to cancel it", "4 Legendary · 7 Epic · 20 Uncommon", "ru")).toEqual({
      label: "Декодеры для отмены",
      value: "4 Легенд. · 7 Эпич. · 20 Необыч.",
    });
    expect(formatShipmentStat("Full damage range", "35", "en")).toEqual({
      label: "Full damage range",
      value: "35 m",
    });
  });
});
