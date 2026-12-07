export type LaunderingPreset = "own_plot" | "tenant_5pct" | "custom";

export interface LaunderingEstimateInput {
  dirtyCashUsd: number;
  preset: LaunderingPreset;
  customFeePct?: number;
  banknoteCounterTier?: 0 | 1 | 2 | 3;
  districtControlBoost?: boolean;
  cableDamaged?: boolean;
}

export interface LaunderingEstimateResult {
  feePct: number;
  feeLostUsd: number;
  cleanOutputUsd: number;
  hourlyThroughputUsd: number;
  estimatedHours: number;
}

const COUNTER_SPEED_USD_PER_HOUR: Record<0 | 1 | 2 | 3, number> = {
  0: 25_000,
  1: 50_000,
  2: 95_000,
  3: 160_000,
};

/**
 * Estimates clean treasury output and processing time on a Base Laundering Desk.
 * Never hardcodes unverified legacy 50% penalties — fee is always preset/user-configurable.
 */
export function calculateLaundering(input: LaunderingEstimateInput): LaunderingEstimateResult {
  const dirty = Math.max(0, input.dirtyCashUsd);
  let feePct = 0;
  if (input.preset === "tenant_5pct") feePct = 5;
  if (input.preset === "custom") feePct = Math.min(100, Math.max(0, input.customFeePct ?? 0));

  const feeLostUsd = Math.round((dirty * feePct) / 100);
  const cleanOutputUsd = Math.max(0, dirty - feeLostUsd);

  const tier = input.banknoteCounterTier ?? 0;
  let speed = COUNTER_SPEED_USD_PER_HOUR[tier];
  if (input.districtControlBoost) speed = Math.round(speed * 1.25);
  if (input.cableDamaged) speed = Math.round(speed * 0.5);

  const estimatedHours = speed > 0 ? Number((dirty / speed).toFixed(2)) : 0;

  return {
    feePct,
    feeLostUsd,
    cleanOutputUsd,
    hourlyThroughputUsd: speed,
    estimatedHours,
  };
}
