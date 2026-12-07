import type { ClanRank } from "./ranks.js";

export type TrustTier = "new" | "verified" | "reliable" | "veteran";

export type ReputationReasonCode =
  | "op_attended_heist"
  | "op_attended_bizwar"
  | "op_attended_convoy"
  | "op_noshow_heist"
  | "op_noshow_bizwar"
  | "treasury_deposit"
  | "stash_fulfilled"
  | "marker_approved"
  | "shipment_assist";

export const REPUTATION_DELTAS = {
  op_attended_heist: 15,
  op_attended_bizwar: 25,
  op_attended_convoy: 15,
  op_noshow_heist: -15,
  op_noshow_bizwar: -30,
  stash_fulfilled: 10,
  marker_approved: 10,
  shipment_assist: 10,
} as const;

/**
 * Computes reputation points for a clean/dirty treasury contribution
 * (requires at least $5,000; ~$5,000 = +1 rep, min +2, max +40 per entry).
 */
export function computeTreasuryContributionRep(amountUsd: number): number {
  if (!Number.isFinite(amountUsd) || amountUsd < 5_000) return 0;
  const scaled = Math.floor(amountUsd / 5_000);
  return Math.max(2, Math.min(40, scaled));
}

export function getTrustTier(allTimeRep: number): TrustTier {
  if (allTimeRep >= 300) return "veteran";
  if (allTimeRep >= 120) return "reliable";
  if (allTimeRep >= 40) return "verified";
  return "new";
}

export interface PromotionCheckInput {
  rank: ClanRank;
  seasonRep: number;
  opsAttended: number;
  opsMissed: number;
  treasuryContributed: number;
}

export const FIGHTER_PROMOTION_THRESHOLD = {
  minSeasonRep: 50,
  minOpsAttended: 3,
  maxOpsMissed: 0,
  minTreasuryContributedUsd: 25_000,
} as const;

/**
 * Checks whether a Recruit has earned an automatic promotion hint to Fighter.
 */
export function isEligibleForFighterPromotion(input: PromotionCheckInput): boolean {
  if (input.rank !== "recruit") return false;
  return (
    input.seasonRep >= FIGHTER_PROMOTION_THRESHOLD.minSeasonRep &&
    input.opsAttended >= FIGHTER_PROMOTION_THRESHOLD.minOpsAttended &&
    input.opsMissed <= FIGHTER_PROMOTION_THRESHOLD.maxOpsMissed &&
    input.treasuryContributed >= FIGHTER_PROMOTION_THRESHOLD.minTreasuryContributedUsd
  );
}
