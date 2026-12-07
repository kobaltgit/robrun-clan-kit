export interface BaseIncomeInput {
  chemLabHourlyUsd: number;
  growRoomHourlyUsd: number;
  controlledBusinessesHourlyUsd: number;
  settlementTaxHourlyUsd: number;
  upkeepHourlyUsd: number;
  upgradeCostUsd?: number;
}

export interface BaseIncomeResult {
  grossHourlyUsd: number;
  netHourlyUsd: number;
  daily24hNetUsd: number;
  weekly7dNetUsd: number;
  paybackHours: number | null;
}

export function calculateBaseIncome(input: BaseIncomeInput): BaseIncomeResult {
  const grossHourlyUsd =
    Math.max(0, input.chemLabHourlyUsd) +
    Math.max(0, input.growRoomHourlyUsd) +
    Math.max(0, input.controlledBusinessesHourlyUsd) +
    Math.max(0, input.settlementTaxHourlyUsd);
  const netHourlyUsd = grossHourlyUsd - Math.max(0, input.upkeepHourlyUsd);
  const upgrade = Math.max(0, input.upgradeCostUsd ?? 0);
  const paybackHours =
    upgrade > 0 && netHourlyUsd > 0 ? Number((upgrade / netHourlyUsd).toFixed(1)) : null;

  return {
    grossHourlyUsd,
    netHourlyUsd,
    daily24hNetUsd: netHourlyUsd * 24,
    weekly7dNetUsd: netHourlyUsd * 24 * 7,
    paybackHours,
  };
}
