export interface LootSaleItemInput {
  name: string;
  baseFenceMinUsd: number;
  baseFenceMaxUsd: number;
  qty: number;
}

export interface LootSplitInput {
  items: LootSaleItemInput[];
  rawDirtyCashUsd?: number;
  notorietyBonusPct?: number;
  clanTaxPct: number;
  participantCount: number;
}

export interface LootSplitResult {
  itemsMinUsd: number;
  itemsMaxUsd: number;
  grossDirtyMinUsd: number;
  grossDirtyMaxUsd: number;
  clanTaxMinUsd: number;
  clanTaxMaxUsd: number;
  perMemberMinUsd: number;
  perMemberMaxUsd: number;
}

/**
 * Computes Fence sale value (with Notoriety bonus) and clan tax / squad share split.
 */
export function calculateLootSplit(input: LootSplitInput): LootSplitResult {
  const bonusMult = 1 + Math.max(0, input.notorietyBonusPct ?? 0) / 100;
  const taxRatio = Math.min(100, Math.max(0, input.clanTaxPct)) / 100;
  const members = Math.max(1, Math.floor(input.participantCount));
  const rawCash = Math.max(0, input.rawDirtyCashUsd ?? 0);

  let itemsMinUsd = 0;
  let itemsMaxUsd = 0;
  for (const item of input.items) {
    const qty = Math.max(0, item.qty);
    itemsMinUsd += Math.round(item.baseFenceMinUsd * bonusMult * qty);
    itemsMaxUsd += Math.round(item.baseFenceMaxUsd * bonusMult * qty);
  }

  const grossDirtyMinUsd = itemsMinUsd + rawCash;
  const grossDirtyMaxUsd = itemsMaxUsd + rawCash;

  const clanTaxMinUsd = Math.round(grossDirtyMinUsd * taxRatio);
  const clanTaxMaxUsd = Math.round(grossDirtyMaxUsd * taxRatio);

  const perMemberMinUsd = Math.floor((grossDirtyMinUsd - clanTaxMinUsd) / members);
  const perMemberMaxUsd = Math.floor((grossDirtyMaxUsd - clanTaxMaxUsd) / members);

  return {
    itemsMinUsd,
    itemsMaxUsd,
    grossDirtyMinUsd,
    grossDirtyMaxUsd,
    clanTaxMinUsd,
    clanTaxMaxUsd,
    perMemberMinUsd,
    perMemberMaxUsd,
  };
}

export interface OperationPayoutInput {
  totalLootUsd: number;
  clanSharePct: number;
  attendedCount: number;
  clanDepositOverrideUsd?: number;
}

export interface OperationPayoutResult {
  totalLootUsd: number;
  clanSharePct: number;
  clanShareUsd: number;
  perMemberShareUsd: number;
  attendedCount: number;
}

/**
 * Computes exact clan treasury share and per-attendee payout for completed operations.
 */
export function calculateOperationPayout(input: OperationPayoutInput): OperationPayoutResult {
  const totalLootUsd = Math.max(0, Math.round(input.totalLootUsd));
  const clanSharePct = Math.min(100, Math.max(0, Math.round(input.clanSharePct)));
  const attendedCount = Math.max(0, Math.floor(input.attendedCount));

  const computedClanShare = Math.round((totalLootUsd * clanSharePct) / 100);
  const clanShareUsd =
    input.clanDepositOverrideUsd !== undefined
      ? Math.max(0, Math.round(input.clanDepositOverrideUsd))
      : computedClanShare;

  const remainderUsd = Math.max(0, totalLootUsd - clanShareUsd);
  const perMemberShareUsd = attendedCount > 0 ? Math.floor(remainderUsd / attendedCount) : 0;

  return {
    totalLootUsd,
    clanSharePct,
    clanShareUsd,
    perMemberShareUsd,
    attendedCount,
  };
}
