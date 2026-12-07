export const JAIL_USD_PER_YEAR = 500_000;
export const JAIL_MAX_YEARS_PER_WIPE = 40;

export interface WipeJailInput {
  confiscatedAssetsAndCashUsd: number;
  existingTotalYears?: number;
}

export interface WipeJailResult {
  earnedYearsThisWipe: number;
  cappedAtCycleMax: boolean;
  missingUsdForMax40Years: number;
  projectedTotalYears: number;
}

/**
 * Estimates jail years awarded at the 7-day Federal Raid (~1 year per $500k, capped at 40y per cycle).
 */
export function calculatePreWipeJailYears(input: WipeJailInput): WipeJailResult {
  const assets = Math.max(0, input.confiscatedAssetsAndCashUsd);
  const rawYears = Math.floor(assets / JAIL_USD_PER_YEAR);
  const earnedYearsThisWipe = Math.min(JAIL_MAX_YEARS_PER_WIPE, rawYears);
  const maxUsdNeeded = JAIL_MAX_YEARS_PER_WIPE * JAIL_USD_PER_YEAR;
  const missingUsdForMax40Years = Math.max(0, maxUsdNeeded - assets);

  return {
    earnedYearsThisWipe,
    cappedAtCycleMax: rawYears >= JAIL_MAX_YEARS_PER_WIPE,
    missingUsdForMax40Years,
    projectedTotalYears: Math.max(0, input.existingTotalYears ?? 0) + earnedYearsThisWipe,
  };
}
