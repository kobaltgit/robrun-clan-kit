export interface LoadoutItemLine {
  itemId: string;
  name: string;
  unitCostUsd: number;
  qtyPerFighter: number;
  stashAvailableQty: number;
}

export interface SquadLoadoutInput {
  format: "3v3" | "6v6" | "12v12" | "custom";
  fightersCount?: number;
  reserveCount?: number;
  kitLines: LoadoutItemLine[];
}

export interface SquadLoadoutResult {
  totalFighters: number;
  costPerFighterUsd: number;
  totalBudgetUsd: number;
  missingFromStash: Array<{
    itemId: string;
    name: string;
    neededTotal: number;
    stashAvailable: number;
    deficit: number;
    deficitCostUsd: number;
  }>;
  netPurchaseUsd: number;
}

const FORMAT_SIZE: Record<"3v3" | "6v6" | "12v12", number> = {
  "3v3": 3,
  "6v6": 6,
  "12v12": 12,
};

export function calculateSquadLoadout(input: SquadLoadoutInput): SquadLoadoutResult {
  const baseCount =
    input.format === "custom"
      ? Math.max(1, input.fightersCount ?? 1)
      : FORMAT_SIZE[input.format];
  const reserves = Math.max(0, input.reserveCount ?? 0);
  const totalFighters = baseCount + reserves;

  let costPerFighterUsd = 0;
  let netPurchaseUsd = 0;
  const missingFromStash: SquadLoadoutResult["missingFromStash"] = [];

  for (const line of input.kitLines) {
    const qtyPer = Math.max(0, line.qtyPerFighter);
    costPerFighterUsd += qtyPer * Math.max(0, line.unitCostUsd);
    const neededTotal = qtyPer * totalFighters;
    const avail = Math.max(0, line.stashAvailableQty);
    const deficit = Math.max(0, neededTotal - avail);
    const deficitCostUsd = deficit * Math.max(0, line.unitCostUsd);
    netPurchaseUsd += deficitCostUsd;
    if (deficit > 0) {
      missingFromStash.push({
        itemId: line.itemId,
        name: line.name,
        neededTotal,
        stashAvailable: avail,
        deficit,
        deficitCostUsd,
      });
    }
  }

  return {
    totalFighters,
    costPerFighterUsd,
    totalBudgetUsd: costPerFighterUsd * totalFighters,
    missingFromStash,
    netPurchaseUsd,
  };
}
