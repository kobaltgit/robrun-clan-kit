export interface CargoEvaluationInput {
  directSaleUsd: number;
  salesCenterPlotBonusPct: number;
  workbenchAvgYieldUsd: number;
  workbenchCostUsd: number;
  convoyRiskPct: number;
}

export interface CargoEvaluationResult {
  directSaleWithBonusUsd: number;
  riskAdjustedSalesCenterUsd: number;
  netWorkbenchExpectedUsd: number;
  recommendation: "sell_sales_center" | "open_workbench";
  deltaUsd: number;
}

/**
 * Compares selling heavy cargo/cases at the Sales Center (with risk & plot bonus) vs opening on a home Workbench.
 */
export function evaluateHeavyCargo(input: CargoEvaluationInput): CargoEvaluationResult {
  const bonusMult = 1 + Math.max(0, input.salesCenterPlotBonusPct) / 100;
  const directSaleWithBonusUsd = Math.round(Math.max(0, input.directSaleUsd) * bonusMult);
  const survivalRatio = 1 - Math.min(100, Math.max(0, input.convoyRiskPct)) / 100;
  const riskAdjustedSalesCenterUsd = Math.round(directSaleWithBonusUsd * survivalRatio);

  const netWorkbenchExpectedUsd = Math.round(
    Math.max(0, input.workbenchAvgYieldUsd) - Math.max(0, input.workbenchCostUsd)
  );

  const recommendation =
    netWorkbenchExpectedUsd > riskAdjustedSalesCenterUsd
      ? "open_workbench"
      : "sell_sales_center";

  return {
    directSaleWithBonusUsd,
    riskAdjustedSalesCenterUsd,
    netWorkbenchExpectedUsd,
    recommendation,
    deltaUsd: Math.abs(netWorkbenchExpectedUsd - riskAdjustedSalesCenterUsd),
  };
}
