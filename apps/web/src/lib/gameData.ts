import fs from "node:fs/promises";
import path from "node:path";
import type { GameItem, GameWeapon } from "@robrun/shared";

function resolveDataDir() {
  if (process.env.GAME_DATA_DIR) return process.env.GAME_DATA_DIR;
  return path.resolve(process.cwd(), "../../data");
}

const cache = new Map<string, unknown>();

async function loadJson<T>(relPath: string): Promise<T> {
  if (cache.has(relPath)) return cache.get(relPath) as T;
  const candidates = [
    path.join(resolveDataDir(), relPath),
    path.join(process.cwd(), "data", relPath),
  ];
  for (const full of candidates) {
    try {
      const raw = await fs.readFile(full, "utf8");
      const parsed = JSON.parse(raw) as T;
      cache.set(relPath, parsed);
      return parsed;
    } catch {
      continue;
    }
  }
  throw new Error(`Game data file not found: ${relPath}`);
}

export interface RawShipmentNode {
  id: string;
  tier: number;
  rarity?: number;
  name_ru: string;
  name_en: string;
  category: string;
  unlock_cost_usd: number;
  buy_usd: number;
  years_required: number;
  prerequisites: string[];
  unlocks: string[];
  x: number;
  y: number;
  size?: string;
  fence_price_min_usd?: number;
  fence_price_max_usd?: number;
  stats?: Array<[string, string]>;
  icon?: string;
}

export interface RawHeistNode {
  id: string;
  name_ru: string;
  name_en: string;
  type: string;
  description: string;
  x: number;
  y: number;
  required_tools: Array<{
    item_id: string;
    name_ru: string;
    name_en: string;
    role: string;
    qty: number;
    optional?: boolean;
    purpose_ru?: string;
    purpose_en?: string;
    icon?: string;
  }>;
  loot: Array<{ id?: string; name: string; amount?: string | number }>;
}

export interface RawBusinessNode {
  id: string;
  name_ru: string;
  name_en: string;
  format: "3v3" | "6v6" | "12v12";
  min_bet_usd: number;
  reward_usd: number;
  hourly_income_usd: number;
  district_id: string;
  x: number | null;
  y: number | null;
}

export interface RawBarterNode {
  id: string;
  output_item_id: string;
  output_name_ru: string;
  output_name_en: string;
  vendor_ru: string;
  vendor_en: string;
  cash_usd: number;
  ingredients: Array<{ item_id: string; name_ru: string; name_en: string; qty: number }>;
}

export interface MapPointNode {
  id: string;
  map_id: string;
  group?: string;
  type: string;
  type_ru?: string;
  type_en?: string;
  kind: string;
  name_ru: string;
  name_en: string;
  description_ru?: string;
  description_en?: string;
  district_ru?: string;
  building_ru?: string;
  badge_ru?: string;
  badge_en?: string;
  plot_number?: number;
  x: number;
  y: number;
  loot_entries: number;
}

export interface LootyBayMapData {
  width: number;
  height: number;
  districts: Array<{ id?: string; name?: string; name_ru?: string; name_en?: string; px?: number; py?: number }>;
  points: MapPointNode[];
}

export interface SettlementLayoutSpec {
  id: string;
  name_ru: string;
  name_en: string;
  image: string;
  width: number;
  height: number;
  districts: Array<{ title_ru: string; title_en: string; x: number; y: number }>;
  points: MapPointNode[];
}

export interface SettlementsMapData {
  sourceWidth: number;
  sourceHeight: number;
  displaySize: number;
  defaultBounds?: { x: number; y: number; width: number; height: number };
  regions: Array<{ id: string; title: string; path: string; outline?: string }>;
  hexes: Array<{
    id: string;
    district_id: string;
    path: string;
    x: number;
    y: number;
    label?: string;
    type: string;
    type_en?: string;
    title_ru?: string;
    title_en?: string;
    icon?: string;
  }>;
  places?: Array<{
    id: string;
    title_ru: string;
    title_en: string;
    type_ru: string;
    type_en: string;
    x: number;
    y: number;
  }>;
  settlementLayouts?: SettlementLayoutSpec[];
}

export interface SchematicSubmapData {
  width: number;
  height: number;
  defaultBounds?: { x: number; y: number; width: number; height: number };
  districts?: Array<{ title_ru: string; title_en: string; x: number; y: number }>;
  points: MapPointNode[];
}

export const getItemsData = () => loadJson<GameItem[]>("items.json");
export const getWeaponsData = () => loadJson<GameWeapon[]>("weapons.json");
export const getShipmentsData = () => loadJson<RawShipmentNode[]>("shipments.json");
export const getHeistsData = () => loadJson<RawHeistNode[]>("heists.json");
export const getBusinessesData = () => loadJson<RawBusinessNode[]>("businesses.json");
export const getBartersData = () => loadJson<RawBarterNode[]>("barters.json");
export const getLootyBayMap = () => loadJson<LootyBayMapData>("maps/looty-bay.json");
export const getSettlementsMap = () => loadJson<SettlementsMapData>("maps/settlements.json");
export const getSalesCenterMap = () => loadJson<SchematicSubmapData>("maps/sales-center.json");
export const getLennysMotelMap = () => loadJson<SchematicSubmapData>("maps/lennys-motel.json");
export const getPrisonMap = () => loadJson<SchematicSubmapData>("maps/prison.json");
