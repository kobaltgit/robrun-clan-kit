import { z } from "zod";

export const MAX_PG_INT4 = 2_000_000_000;

export const SupportedLangSchema = z.enum(["ru", "en"]);
export type SupportedLang = z.infer<typeof SupportedLangSchema>;

export const GameItemSchema = z.object({
  id: z.string(),
  name_ru: z.string(),
  name_en: z.string(),
  category_ru: z.string(),
  category_en: z.string().optional(),
  rarity: z.string(),
  fence_price_min_usd: z.number().nonnegative(),
  fence_price_max_usd: z.number().nonnegative(),
  url: z.string().optional(),
  icon: z.string().optional(),
  source: z.string(),
});
export type GameItem = z.infer<typeof GameItemSchema>;

export const GameWeaponSchema = z.object({
  id: z.string(),
  name_ru: z.string(),
  name_en: z.string(),
  damage: z.number().nonnegative(),
  headshot_damage: z.number().nonnegative(),
  rounds_per_minute: z.number().positive(),
  magazine: z.number().int().positive(),
  full_damage_range_m: z.number().nonnegative(),
  damage_per_second: z.number().nonnegative(),
  url: z.string().optional(),
  icon: z.string().optional(),
  source: z.string(),
});
export type GameWeapon = z.infer<typeof GameWeaponSchema>;

export const BarterRecipeSchema = z.object({
  id: z.string(),
  output_item_id: z.string(),
  output_name_ru: z.string(),
  output_name_en: z.string(),
  vendor_ru: z.string(),
  vendor_en: z.string(),
  cash_usd: z.number().nonnegative().default(0),
  ingredients: z.array(
    z.object({
      item_id: z.string(),
      name_ru: z.string(),
      name_en: z.string(),
      qty: z.number().int().positive(),
    })
  ),
  source: z.string(),
});
export type BarterRecipe = z.infer<typeof BarterRecipeSchema>;

export const HeistTargetSchema = z.object({
  id: z.string(),
  name_ru: z.string(),
  name_en: z.string(),
  district_ru: z.string(),
  district_en: z.string(),
  difficulty: z.enum(["low", "medium", "high", "extreme"]),
  recommended_players: z.number().int().positive(),
  estimated_payout_min: z.number().nonnegative(),
  estimated_payout_max: z.number().nonnegative(),
  required_tools: z.array(
    z.object({
      item_id: z.string(),
      name_ru: z.string(),
      name_en: z.string(),
      qty: z.number().int().positive(),
      optional: z.boolean().optional(),
      purpose_ru: z.string().optional(),
      purpose_en: z.string().optional(),
      icon: z.string().optional(),
    })
  ),
  x: z.number().optional(),
  y: z.number().optional(),
  source: z.string(),
});
export type HeistTarget = z.infer<typeof HeistTargetSchema>;

export const BizwarBusinessSchema = z.object({
  id: z.string(),
  name_ru: z.string(),
  name_en: z.string(),
  format: z.enum(["3v3", "6v6", "12v12"]),
  min_bet_usd: z.number().nonnegative(),
  reward_usd: z.number().nonnegative(),
  hourly_income_usd: z.number().nonnegative().default(0),
  district_id: z.string(),
  x: z.number().optional(),
  y: z.number().optional(),
  source: z.string(),
});
export type BizwarBusiness = z.infer<typeof BizwarBusinessSchema>;

export const ShipmentNodeSchema = z.object({
  id: z.string(),
  tier: z.number().int().min(1),
  name_ru: z.string(),
  name_en: z.string(),
  category: z.string(),
  unlock_cost_usd: z.number().nonnegative(),
  prerequisites: z.array(z.string()).default([]),
  required_items: z
    .array(
      z.object({
        item_id: z.string(),
        name_ru: z.string(),
        name_en: z.string(),
        qty: z.number().int().positive(),
      })
    )
    .default([]),
  source: z.string(),
});
export type ShipmentNode = z.infer<typeof ShipmentNodeSchema>;

export const MapIdSchema = z.enum([
  "looty_bay",
  "settlements",
  "sales_center",
  "lennys_motel",
  "prison",
]);
export type MapId = z.infer<typeof MapIdSchema>;

export const MapPointSchema = z.object({
  id: z.string(),
  map_id: MapIdSchema,
  type: z.string(),
  name_ru: z.string(),
  name_en: z.string(),
  district_ru: z.string().optional(),
  building_ru: z.string().optional(),
  loot_entries: z.number().int().nonnegative().default(1),
  x: z.number(),
  y: z.number(),
  source: z.string(),
});
export type MapPoint = z.infer<typeof MapPointSchema>;

export const SettlementHexSchema = z.object({
  id: z.string(),
  district_id: z.string(),
  district_name_ru: z.string(),
  district_name_en: z.string(),
  tier: z.number().int().min(1).max(3).default(1),
  bonus_type: z.string().optional(),
  bonus_ru: z.string().optional(),
  bonus_en: z.string().optional(),
  plot_price_usd: z.number().nonnegative().default(100_000),
  x: z.number(),
  y: z.number(),
  source: z.string(),
});
export type SettlementHex = z.infer<typeof SettlementHexSchema>;

export const MapMarkerCreateSchema = z.object({
  mapId: MapIdSchema,
  x: z.number().min(0).max(4096),
  y: z.number().min(0).max(4096),
  category: z.enum(["enemy_base", "clan_base", "ambush", "sniper", "loot", "convoy", "note"]),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(600).optional(),
  persistence: z.enum(["seasonal", "permanent"]).default("seasonal"),
});

export const OperationCreateSchema = z.object({
  type: z.enum(["heist", "bizwar", "convoy"]),
  title: z.string().trim().min(2).max(140),
  targetId: z.string().max(120).optional(),
  format: z.enum(["3v3", "6v6", "12v12", "custom"]).default("custom"),
  scheduledAt: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid scheduledAt timestamp"),
  betAmount: z.number().int().nonnegative().max(MAX_PG_INT4).default(0),
  createVoiceChannel: z.boolean().default(true),
  notes: z.string().max(1000).optional(),
});

export const OperationCompleteSchema = z.object({
  operationId: z.number().int().positive().max(MAX_PG_INT4),
  action: z.literal("complete"),
  attendance: z.record(z.string(), z.enum(["attended", "noshow", "skip"])).optional(),
  outcome: z.enum(["success", "failed"]).default("success"),
  betOutcome: z.enum(["won", "refunded", "burned"]).optional(),
  rewardAmount: z.number().int().nonnegative().max(MAX_PG_INT4).optional(),
  totalLootUsd: z.number().int().nonnegative().max(MAX_PG_INT4).default(0),
  clanSharePct: z.number().int().min(0).max(100).default(20),
  clanDepositDirtyUsd: z.number().int().nonnegative().max(MAX_PG_INT4).optional(),
  payoutWallet: z.enum(["dirty", "clean"]).default("dirty"),
  summaryNotes: z.string().trim().max(500).optional(),
});
export type OperationCompleteInput = z.infer<typeof OperationCompleteSchema>;

export const USER_LEDGER_CATEGORIES = [
  "loot_split",
  "tax",
  "business_income",
  "base_upkeep",
  "gear",
  "other",
] as const;

export const LedgerCreateSchema = z.object({
  wallet: z.enum(["clean", "dirty"]),
  direction: z.enum(["in", "out"]),
  category: z.enum([
    "loot_split",
    "tax",
    "business_income",
    "launder_in",
    "launder_out",
    "bizwar_bet",
    "bizwar_win",
    "base_upkeep",
    "gear",
    "member_payout",
    "other",
  ]),
  amount: z.number().int().positive().max(MAX_PG_INT4),
  launderFeePct: z.number().int().min(0).max(100).optional(),
  note: z.string().trim().max(300).optional(),
  operationId: z.number().int().positive().max(MAX_PG_INT4).optional(),
  targetUserId: z.number().int().positive().max(MAX_PG_INT4).optional(),
});

export const APPLICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const createApplicationSchema = z.object({
  inGameNick: z.string().trim().min(2).max(64),
  hoursAndVeteran: z.string().trim().min(1).max(120),
  playstyleAndPrime: z.string().trim().min(2).max(300),
  referralNote: z.string().trim().max(200).optional(),
});
export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;

export const KickReasonSchema = z.string().trim().min(2).max(300);

export const reviewApplicationSchema = z
  .object({
    decision: z.enum(["approve", "reject", "reject_ban"]),
    assignedRank: z.enum(["recruit", "fighter"]).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((val) => val.decision !== "approve" || val.assignedRank !== undefined, {
    message: "assignedRank is required when decision is approve",
    path: ["assignedRank"],
  })
  .refine(
    (val) =>
      val.decision !== "reject_ban" || (val.reason !== undefined && val.reason.length >= 2),
    {
      message: "reason (2..300 chars) is required when decision is reject_ban",
      path: ["reason"],
    }
  );
export type ReviewApplicationInput = z.infer<typeof reviewApplicationSchema>;

export const StreamSaveSchema = z.object({
  platform: z.enum(["twitch", "youtube", "kick"]),
  handle: z.string().trim().min(1).max(80).optional(),
  channelUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => {
      try {
        const u = new URL(v);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    }, "Invalid HTTP(S) URL"),
});

export const SettlementUpdateSchema = z.object({
  hexId: z.string().trim().min(1).max(80),
  districtId: z.string().trim().min(1).max(80),
  ownerType: z.enum(["clan", "enemy", "ally", "target", "neutral"]).optional(),
  taxRatePct: z.number().int().min(0).max(100).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const ShipmentActionSchema = z.object({
  action: z.enum(["toggle_user", "toggle_target", "unlock_chain"]),
  shipmentId: z.string().min(1).max(120),
  priority: z.number().int().min(1).max(10).optional(),
});
export type ShipmentActionInput = z.infer<typeof ShipmentActionSchema>;
