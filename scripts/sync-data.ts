import fs from "node:fs/promises";
import path from "node:path";
import { syncAllGameIcons } from "./sync-icons";

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, "raw");
const DATA_DIR = path.join(ROOT, "data");
const MAPS_DATA_DIR = path.join(DATA_DIR, "maps");

function parseCsv(text: string): Array<Record<string, string>> {
  const cleanText = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i]!;
    const next = cleanText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  const headers = (rows[0] ?? []).map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]!] = cols[j] ?? "";
    }
    return obj;
  });
}

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "RobRun-Clan-Kit-DataSync/0.1" },
    });
    if (!res.ok) {
      console.warn(`[sync-data] WARN ${url} -> HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    console.warn(`[sync-data] WARN ${url} -> ${(err as Error).message}`);
    return null;
  }
}

async function fetchTextSafe(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "RobRun-Clan-Kit-DataSync/0.1" },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function parseBarterCards(html: string | null) {
  if (!html) return [];
  const matches = [...html.matchAll(/<article[^>]*>([\s\S]*?)<\/article>/gi)];
  return matches.map((m, idx) => {
    const body = stripTags(m[1] ?? "");
    return {
      index: idx + 1,
      text: body,
    };
  });
}

interface MetaForgeItemsResp {
  categories?: Record<string, string>;
  items?: Array<{
    slug: string;
    name: string;
    category: string;
    type?: string;
    tier?: number;
    rarity?: number;
    icon?: string;
    size?: string;
    sell?: number;
    buy?: number;
    stats?: Array<[string, string]>;
  }>;
}

interface MetaForgeHeistsResp {
  heists?: Array<{
    id: string;
    slug: string;
    name: string;
    type: string;
    description?: string;
    lat?: number;
    lng?: number;
    gear?: Array<{ id?: string; slug?: string; name: string; role?: string; qty?: number }>;
    loot?: Array<{ id?: string; name: string; amount?: string | number }>;
  }>;
}

interface MetaForgeShipmentsResp {
  categories?: Array<{ id: string; name?: string }>;
  nodes?: Array<{
    id: string;
    item?: string;
    name: string;
    rarity?: number;
    category: string;
    requires?: string[];
    unlocks?: string[];
    cost?: number;
    years?: number;
    tier?: number;
    buy?: number;
    x?: number;
    y?: number;
  }>;
}

interface WikiCityData {
  objects?: Array<{
    id: string;
    class: string;
    label?: string;
    color?: string;
    px: number;
    py: number;
    name?: string;
    building?: string;
    region?: string;
    loot?: Array<{ id: string; name: string }>;
  }>;
  pois?: Array<{
    id: string;
    kind: string;
    group: string;
    district?: string;
    px: number;
    py: number;
    profit?: number | null;
    name?: { ru?: string; en?: string };
    description?: { ru?: string; en?: string };
  }>;
  districts?: Array<{ id?: string; name?: string }>;
}

interface WikiSubmapJson {
  width?: number;
  height?: number;
  default_bounds?: { x: number; y: number; width: number; height: number };
  districts?: Array<{ title?: string; x?: number; y?: number }>;
  places?: Array<{
    id: string;
    title: string;
    description?: string;
    size?: string;
    type?: string;
    badge?: string;
    marker?: string | null;
    plot_number?: number;
    x: number;
    y: number;
  }>;
  hexes?: Array<{
    id: string;
    district_id: string;
    title?: string;
    type?: string;
    label?: string;
    icon?: string;
    x: number;
    y: number;
  }>;
}

interface WikiWorldGeometry {
  width: number;
  height: number;
  regions: Array<{ id: string; title: string; path: string; outline?: string }>;
  hexes: Array<{
    id: string;
    district_id: string;
    path: string;
    x: number;
    y: number;
    label?: string;
    type: string;
    icon?: string;
  }>;
}

// Calibrated affine transforms onto canonical 4096x4096 Looty Bay (`looty-bay-game.svg` & `looty-bay-satellite`)
function wikiToLootyPixel(px: number, py: number) {
  const x = Math.max(24, Math.min(4072, Math.round((0.95518 * px + 143.37) * 10) / 10));
  const y = Math.max(24, Math.min(4072, Math.round((0.95796 * py + 507.82) * 10) / 10));
  return { x, y };
}

function mfToLootyPixel(lng: number, lat: number) {
  return {
    x: Math.round((2.924902 * lng + 2180.172) * 10) / 10,
    y: Math.round((-2.933027 * lat + 2718.899) * 10) / 10,
  };
}

const HEIST_RU_NAMES: Record<string, string> = {
  "looty-bay-bank": "Банк Лути-Бей",
  "police-station": "Полицейский участок",
  "grand-hotel": "Гранд-отель",
  "strip-club": "Стриптиз-клуб",
  "cottage-no-3": "Коттедж №3",
  "gas-station": "Заправка",
  "jewelry-store-east": "Ювелирный магазин: восток",
  "jewelry-store-west": "Ювелирный магазин: запад",
  "art-gallery": "Художественная галерея",
  "reef-hotel": "Отель Reef",
  "seasons-hotel": "Отель Seasons",
  "ocean-breeze-cafe": "Кафе Ocean Breeze",
  "equipment-store-east": "Магазин снаряжения: восток",
  "equipment-store-west": "Магазин снаряжения: запад",
  "rusty-burgers-cafe": "Кафе Rusty Burgers",
  "electronics-store-downtown": "Магазин электроники: центр",
  "electronics-store-sunny-beach": "Магазин электроники: Санни-Бич",
  "convenience-store-sunny-beach": "Магазин у дома: Санни-Бич",
  "convenience-store-downtown-center": "Магазин у дома: центр",
  "pharmacy-sunny-beach": "Аптека: Санни-Бич",
  "convenience-store-downtown-north": "Магазин у дома: север",
  "gun-shop-east": "Оружейный магазин: восток",
  "gun-shop-west": "Оружейный магазин: запад",
  "pharmacy-downtown": "Аптека: Даунтаун",
  "cottage-no-5": "Коттедж №5",
  "nobles-mansion": "Особняк аристократа",
  "elite-cottage": "Элитный коттедж",
  "cottage-no-4": "Коттедж №4",
};

const BIZWAR_CONQUEST_CATALOG = [
  { id: "ocean_breeze_cafe", heistId: "ocean-breeze-cafe", name_ru: "Кафе Ocean Breeze", name_en: "Ocean Breeze Café", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "sunny-beach" },
  { id: "rusty_burgers_cafe", heistId: "rusty-burgers-cafe", name_ru: "Кафе Rusty Burgers", name_en: "Rusty Burgers Café", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "downtown" },
  { id: "pharmacy_sunny", heistId: "pharmacy-sunny-beach", name_ru: "Аптека (Санни-Бич)", name_en: "Pharmacy (Sunny Beach)", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "sunny-beach" },
  { id: "pharmacy_palmside", heistId: "pharmacy-downtown", name_ru: "Аптека (Даунтаун)", name_en: "Pharmacy (Downtown)", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "downtown" },
  { id: "convenience_sunny", heistId: "convenience-store-sunny-beach", name_ru: "Магазин у дома (Санни-Бич)", name_en: "Convenience Store (Sunny Beach)", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "sunny-beach" },
  { id: "convenience_downtown", heistId: "convenience-store-downtown-center", name_ru: "Магазин у дома (Даунтаун центр)", name_en: "Convenience Store (Downtown Center)", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "downtown" },
  { id: "convenience_downtown_north", heistId: "convenience-store-downtown-north", name_ru: "Магазин у дома (Даунтаун север)", name_en: "Convenience Store (Downtown North)", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "downtown" },
  { id: "gun_shop_west", heistId: "gun-shop-west", name_ru: "Оружейный магазин: запад", name_en: "Gun Shop: West", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "sunny-beach" },
  { id: "gun_shop_east", heistId: "gun-shop-east", name_ru: "Оружейный магазин: восток", name_en: "Gun Shop: East", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "downtown" },
  { id: "equipment_west", heistId: "equipment-store-west", name_ru: "Магазин снаряжения: запад", name_en: "Equipment Store: West", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "sunny-beach" },
  { id: "equipment_east", heistId: "equipment-store-east", name_ru: "Магазин снаряжения: восток", name_en: "Equipment Store: East", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "palmside" },
  { id: "electronics_west", heistId: "electronics-store-sunny-beach", name_ru: "Магазин электроники: Санни-Бич", name_en: "Electronics Store (Sunny Beach)", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "sunny-beach" },
  { id: "electronics_east", heistId: "electronics-store-downtown", name_ru: "Магазин электроники: Даунтаун", name_en: "Electronics Store (Downtown)", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "downtown" },
  { id: "seasons_hotel", heistId: "seasons-hotel", name_ru: "Отель Seasons", name_en: "Seasons Hotel", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "palmside" },
  { id: "reef_hotel", heistId: "reef-hotel", name_ru: "Отель Reef", name_en: "Reef Hotel", format: "3v3", min_bet_usd: 50_000, reward_usd: 250_000, district_id: "sunny-beach" },
  { id: "gas_station", heistId: "gas-station", name_ru: "Заправка", name_en: "Gas Station", format: "6v6", min_bet_usd: 100_000, reward_usd: 500_000, district_id: "palmside" },
  { id: "strip_club", heistId: "strip-club", name_ru: "Стриптиз-клуб", name_en: "Strip Club", format: "6v6", min_bet_usd: 100_000, reward_usd: 500_000, district_id: "downtown" },
  { id: "jewelry_west", heistId: "jewelry-store-west", name_ru: "Ювелирный магазин: запад", name_en: "Jewelry Store: West", format: "6v6", min_bet_usd: 100_000, reward_usd: 500_000, district_id: "sunny-beach" },
  { id: "jewelry_east", heistId: "jewelry-store-east", name_ru: "Ювелирный магазин: восток", name_en: "Jewelry Store: East", format: "6v6", min_bet_usd: 100_000, reward_usd: 500_000, district_id: "downtown" },
  { id: "looty_bay_bank", heistId: "looty-bay-bank", name_ru: "Банк Лути-Бей", name_en: "Looty Bay Bank", format: "12v12", min_bet_usd: 200_000, reward_usd: 900_000, district_id: "downtown" },
  { id: "art_gallery", heistId: "art-gallery", name_ru: "Арт-галерея", name_en: "Art Gallery", format: "12v12", min_bet_usd: 200_000, reward_usd: 900_000, district_id: "palmside" },
  { id: "grand_hotel", heistId: "grand-hotel", name_ru: "Гранд-отель", name_en: "Grand Hotel", format: "12v12", min_bet_usd: 200_000, reward_usd: 900_000, district_id: "sunny-beach" },
] as const;

async function main() {
  await fs.mkdir(MAPS_DATA_DIR, { recursive: true });

  console.log("[sync-data] Reading local raw CSVs...");
  const itemsCsv = parseCsv(await fs.readFile(path.join(RAW_DIR, "items.csv"), "utf8"));
  const weaponsCsv = parseCsv(await fs.readFile(path.join(RAW_DIR, "weapons.csv"), "utf8"));
  const mapPointsCsv = parseCsv(await fs.readFile(path.join(RAW_DIR, "map-points.csv"), "utf8"));

  console.log("[sync-data] Fetching MetaForge & ROB RUN Wiki datasets...");
  const [
    mfItems,
    mfHeists,
    mfShipments,
    wikiCity,
    wikiWorld,
    wikiWorldRu,
    wikiWorldEn,
    wikiSectorRu,
    wikiSectorEn,
    wikiLairRu,
    wikiLairEn,
    wikiPrisonRu,
    wikiPrisonEn,
    wikiSettle1Ru,
    wikiSettle1En,
    wikiSettle2Ru,
    wikiSettle2En,
    bartersRuHtml,
    bartersEnHtml,
  ] = await Promise.all([
    fetchJsonSafe<MetaForgeItemsResp>("https://metaforge.app/api/rob-run/items"),
    fetchJsonSafe<MetaForgeHeistsResp>("https://metaforge.app/api/rob-run/heists"),
    fetchJsonSafe<MetaForgeShipmentsResp>("https://metaforge.app/api/rob-run/shipments"),
    fetchJsonSafe<WikiCityData>("https://robrunwiki.com/map/city-data.json"),
    fetchJsonSafe<WikiWorldGeometry>("https://robrunwiki.com/map/game/data/world-geometry.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/world.ru.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/world.en.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/sectorcenter.ru.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/sectorcenter.en.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/lair.ru.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/lair.en.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/prison.ru.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/prison.en.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/settlement.ru.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/settlement.en.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/settlement2.ru.json"),
    fetchJsonSafe<WikiSubmapJson>("https://robrunwiki.com/map/game/data/settlement2.en.json"),
    fetchTextSafe("https://robrunwiki.com/barters/"),
    fetchTextSafe("https://robrunwiki.com/en/barters/"),
  ]);

  // 1. Items
  const mfByIcon = new Map<string, NonNullable<MetaForgeItemsResp["items"]>[number]>();
  const mfBySlug = new Map<string, NonNullable<MetaForgeItemsResp["items"]>[number]>();
  for (const item of mfItems?.items ?? []) {
    if (item.icon) mfByIcon.set(item.icon, item);
    mfBySlug.set(item.slug, item);
  }

  const itemById = new Map<string, { name_ru: string; name_en: string; fence_min: number; fence_max: number }>();
  const normalizedItems = itemsCsv.map((row) => {
    const id = row.id ?? "";
    const mf = mfByIcon.get(id) ?? mfBySlug.get(id);
    const fenceMin = Number(row.fence_price_min_usd || 0);
    const fenceMax = Number(row.fence_price_max_usd || 0);
    itemById.set(id, {
      name_ru: row.name_ru ?? id,
      name_en: row.name_en ?? mf?.name ?? id,
      fence_min: fenceMin,
      fence_max: fenceMax,
    });
    return {
      id,
      name_ru: row.name_ru ?? id,
      name_en: row.name_en ?? mf?.name ?? id,
      category_ru: row.category_ru ?? "Прочее",
      category_en: mf?.category ? mfItems?.categories?.[mf.category] ?? mf.category : undefined,
      rarity: row.rarity ?? "Обычный",
      fence_price_min_usd: fenceMin,
      fence_price_max_usd: fenceMax,
      buy_usd: mf?.buy ?? null,
      sell_usd: mf?.sell ?? null,
      size: mf?.size ?? null,
      url: row.url || undefined,
      source: "ROB RUN Wiki & MetaForge",
    };
  });
  await fs.writeFile(path.join(DATA_DIR, "items.json"), JSON.stringify(normalizedItems, null, 2));

  // 2. Weapons
  const normalizedWeapons = weaponsCsv.map((row) => {
    const id = row.id ?? "";
    const mf = mfByIcon.get(id);
    return {
      id,
      name_ru: row.name_ru ?? id,
      name_en: row.name_en ?? id,
      damage: Number(row.damage || 0),
      headshot_damage: Number(row.headshot_damage || 0),
      rounds_per_minute: Number(row.rounds_per_minute || 1),
      magazine: Number(row.magazine || 1),
      full_damage_range_m: Number(row.full_damage_range_m || 0),
      damage_per_second: Number(row.damage_per_second || 0),
      buy_usd: mf?.buy ?? null,
      url: row.url || undefined,
      source: "ROB RUN Wiki & MetaForge",
    };
  });
  await fs.writeFile(path.join(DATA_DIR, "weapons.json"), JSON.stringify(normalizedWeapons, null, 2));

  // 3. Shipments (~172 nodes) + item stats
  const weaponById = new Map(normalizedWeapons.map((w) => [w.id, w]));
  const shipmentNodes = mfShipments?.nodes ?? [];
  if (shipmentNodes.length > 0) {
    const normalizedShipments = shipmentNodes.map((n) => {
      const key = n.item ?? n.id;
      const dict = itemById.get(key);
      const mf = mfByIcon.get(key) ?? mfBySlug.get(key);
      const weapon = weaponById.get(key);

      const rawStats: Array<[string, string]> = Array.isArray(mf?.stats)
        ? mf.stats.map(([k, v]) => [String(k), String(v)])
        : [];
      if (weapon && weapon.damage_per_second > 0 && !rawStats.some(([k]) => k === "DPS")) {
        rawStats.push(["DPS", String(weapon.damage_per_second)]);
      }

      return {
        id: n.id,
        tier: n.tier ?? 1,
        rarity: n.rarity,
        name_ru: dict?.name_ru ?? n.name,
        name_en: dict?.name_en ?? n.name,
        category: n.category,
        unlock_cost_usd: n.cost ?? 0,
        buy_usd: n.buy ?? 0,
        years_required: n.years ?? 0,
        prerequisites: n.requires ?? [],
        unlocks: n.unlocks ?? [],
        x: n.x ?? 0,
        y: n.y ?? 0,
        ...(mf?.size ? { size: mf.size } : {}),
        ...(dict && dict.fence_max > 0
          ? {
              fence_price_min_usd: dict.fence_min,
              fence_price_max_usd: dict.fence_max,
            }
          : {}),
        ...(rawStats.length > 0 ? { stats: rawStats } : {}),
        source: "MetaForge & ROB RUN Wiki",
      };
    });
    await fs.writeFile(path.join(DATA_DIR, "shipments.json"), JSON.stringify(normalizedShipments, null, 2));
  } else {
    console.warn("[sync-data] WARN skipping shipments.json overwrite because remote shipments list is empty");
  }

  // 4. Heists (28 targets mapped accurately into canonical 4096x4096 Looty Bay)
  // Verified against ROB RUN client localization + scene dump (MetaForge's gear contains hallucinated drill_1 & missing keys)
  type VerifiedToolSpec = {
    item_id: string;
    name_ru: string;
    name_en: string;
    role: "key" | "tool";
    qty: number;
    optional?: boolean;
    purpose_ru?: string;
    purpose_en?: string;
  };

  const makeKey = (
    item_id: string,
    purpose_ru?: string,
    purpose_en?: string,
    optional = false
  ): VerifiedToolSpec => {
    const isCard = item_id === "vip_key_1";
    const isIdCard = item_id.startsWith("vip_key_") && !isCard;
    const isSafeKey = item_id.startsWith("safe_key_");
    return {
      item_id,
      name_ru: isCard ? "Ключ-карта" : isIdCard ? "ID-карта" : isSafeKey ? "Ключ от сейфа" : "Ключ от комнаты",
      name_en: isCard ? "Keycard" : isIdCard ? "ID Card" : isSafeKey ? "Safe Key" : "Room Key",
      role: "key",
      qty: 1,
      ...(optional ? { optional: true } : {}),
      ...(purpose_ru ? { purpose_ru } : {}),
      ...(purpose_en ? { purpose_en } : {}),
    };
  };

  const MINI_DRILL_SAFE = (purpose_ru = "сейфы без ключа", purpose_en = "safes w/o key"): VerifiedToolSpec => ({
    item_id: "mini_drill_1",
    name_ru: "Мини-бур",
    name_en: "Mini Drill",
    role: "tool",
    qty: 1,
    optional: true,
    purpose_ru,
    purpose_en,
  });

  const BIG_DRILL_VAULT: VerifiedToolSpec = {
    item_id: "drill_1",
    name_ru: "Бур",
    name_en: "Drill",
    role: "tool",
    qty: 1,
    optional: false,
    purpose_ru: "банковское хранилище",
    purpose_en: "bank vault",
  };

  const JAMMER_LAMBO: VerifiedToolSpec = {
    item_id: "auto_flipper_1",
    name_ru: "Джеммер",
    name_en: "Jammer",
    role: "tool",
    qty: 1,
    optional: true,
    purpose_ru: "только угон Ламбы",
    purpose_en: "Lambo exhibit only",
  };

  const GLASS_CUTTER_GALLERY: VerifiedToolSpec = {
    item_id: "glass_cutter_1",
    name_ru: "Стеклорез",
    name_en: "Glass Cutter",
    role: "tool",
    qty: 1,
    optional: true,
    purpose_ru: "экспонаты за стеклом",
    purpose_en: "glass exhibits",
  };

  const VERIFIED_HEIST_GEAR: Record<string, VerifiedToolSpec[]> = {
    "looty-bay-bank": [
      BIG_DRILL_VAULT,
      makeKey("vip_key_5", "золотохранилище", "gold vault"),
      MINI_DRILL_SAFE("банковские сейфы", "bank safes"),
    ],
    "police-station": [
      makeKey("vip_key_4", "арсенал", "armory"),
      makeKey("vip_key_2", "запертая комната", "locked room"),
      MINI_DRILL_SAFE(),
    ],
    "grand-hotel": [
      makeKey("vip_key_1", "тайный склад", "secret warehouse"),
      JAMMER_LAMBO,
      MINI_DRILL_SAFE(),
    ],
    "art-gallery": [
      makeKey("vip_key_6", "хранилище галереи", "gallery vault"),
      GLASS_CUTTER_GALLERY,
      MINI_DRILL_SAFE(),
    ],
    "strip-club": [
      makeKey("room_key_13", "VIP-комната", "VIP room"),
      makeKey("safe_key_3", "сейф", "safe", true),
      MINI_DRILL_SAFE(),
    ],
    "gas-station": [
      makeKey("room_key_5", "левая комната", "left hidden room"),
      makeKey("room_key_6", "правая комната", "right hidden room"),
      makeKey("safe_key_12", "сейф", "safe", true),
      MINI_DRILL_SAFE(),
    ],
    "reef-hotel": [
      makeKey("room_key_12", "запертая комната", "locked room"),
      makeKey("safe_key_2", "сейф", "safe", true),
      MINI_DRILL_SAFE(),
    ],
    "seasons-hotel": [makeKey("safe_key_1", "сейф", "safe", true), MINI_DRILL_SAFE()],
    "ocean-breeze-cafe": [makeKey("safe_key_6", "сейф", "safe", true), MINI_DRILL_SAFE()],
    "rusty-burgers-cafe": [makeKey("safe_key_11", "сейф", "safe", true), MINI_DRILL_SAFE()],
    "equipment-store-east": [makeKey("room_key_4", "запертая комната", "locked room"), MINI_DRILL_SAFE()],
    "equipment-store-west": [makeKey("room_key_2", "запертая комната", "locked room"), MINI_DRILL_SAFE()],
    "gun-shop-east": [makeKey("room_key_3", "запертая комната", "locked room"), MINI_DRILL_SAFE()],
    "gun-shop-west": [makeKey("room_key_1", "запертая комната", "locked room"), MINI_DRILL_SAFE()],
    "electronics-store-downtown": [],
    "electronics-store-sunny-beach": [makeKey("safe_key_13", "сейф", "safe", true), MINI_DRILL_SAFE()],
    "convenience-store-sunny-beach": [
      makeKey("room_key_11", "запертая комната", "locked room"),
      makeKey("safe_key_9", "сейф", "safe", true),
      MINI_DRILL_SAFE(),
    ],
    "convenience-store-downtown-north": [
      makeKey("room_key_10", "запертая комната", "locked room"),
      makeKey("safe_key_4", "сейф", "safe", true),
      MINI_DRILL_SAFE(),
    ],
    "convenience-store-downtown-center": [makeKey("safe_key_8", "сейф", "safe", true), MINI_DRILL_SAFE()],
    "pharmacy-sunny-beach": [
      makeKey("room_key_9", "запертая комната", "locked room"),
      makeKey("safe_key_5", "сейф", "safe", true),
      MINI_DRILL_SAFE(),
    ],
    "pharmacy-downtown": [
      makeKey("room_key_8", "запертая комната", "locked room"),
      makeKey("safe_key_10", "сейф", "safe", true),
      MINI_DRILL_SAFE(),
    ],
    "jewelry-store-east": [],
    "jewelry-store-west": [],
    "nobles-mansion": [makeKey("safe_key_7", "сейф в особняке", "mansion safe", true), MINI_DRILL_SAFE()],
    "cottage-no-3": [
      makeKey("room_key_7", "комната (один из коттеджей)", "room (Loraine Hills cottage)", true),
      makeKey("vip_key_3", "комната (один из коттеджей)", "room (Loraine Hills cottage)", true),
      makeKey("safe_key_14", "сейф (один из коттеджей)", "safe (Loraine Hills cottage)", true),
      MINI_DRILL_SAFE(),
    ],
    "cottage-no-5": [
      makeKey("room_key_7", "комната (один из коттеджей)", "room (Loraine Hills cottage)", true),
      makeKey("vip_key_3", "комната (один из коттеджей)", "room (Loraine Hills cottage)", true),
      makeKey("safe_key_14", "сейф (один из коттеджей)", "safe (Loraine Hills cottage)", true),
      MINI_DRILL_SAFE(),
    ],
    "cottage-no-4": [
      makeKey("safe_key_14", "сейф (один из коттеджей)", "safe (Loraine Hills cottage)", true),
      MINI_DRILL_SAFE(),
    ],
    "elite-cottage": [
      makeKey("safe_key_14", "сейф (один из коттеджей)", "safe (Loraine Hills cottage)", true),
      MINI_DRILL_SAFE(),
    ],
  };

  const normalizedHeists = (mfHeists?.heists ?? []).map((h) => {
    const slug = h.slug || h.id;
    const pos = typeof h.lng === "number" && typeof h.lat === "number"
      ? mfToLootyPixel(h.lng, h.lat)
      : { x: 0, y: 0 };
    const verifiedTools = VERIFIED_HEIST_GEAR[slug];
    return {
      id: slug,
      name_ru: HEIST_RU_NAMES[slug] ?? h.name,
      name_en: h.name,
      type: h.type,
      description: h.description ?? "",
      x: pos.x,
      y: pos.y,
      required_tools: verifiedTools
        ? verifiedTools
        : (h.gear ?? []).map((g) => ({
            item_id: g.id ?? g.slug ?? g.name.toLowerCase().replace(/\s+/g, "_"),
            name_ru: itemById.get(g.id ?? "")?.name_ru ?? g.name,
            name_en: g.name,
            role: g.role ?? "required",
            qty: g.qty ?? 1,
          })),
      loot: h.loot ?? [],
      source: "ROB RUN Game & MetaForge",
    };
  });
  if (normalizedHeists.length > 0) {
    await fs.writeFile(path.join(DATA_DIR, "heists.json"), JSON.stringify(normalizedHeists, null, 2));
  } else {
    console.warn("[sync-data] WARN skipping heists.json overwrite because remote heists list is empty");
  }

  // 5. Barters (Suspicious Door & Lenny)
  const ruCards = parseBarterCards(bartersRuHtml);
  const enCards = parseBarterCards(bartersEnHtml);
  const normalizedBarters = [
    {
      id: "barter_drill",
      output_item_id: "drill_1",
      output_name_ru: "Бур",
      output_name_en: "Drill",
      vendor_ru: "Подозрительная дверь (Мотель Ленни)",
      vendor_en: "Suspicious Door (Lenny's Motel)",
      cash_usd: 50_000,
      ingredients: [
        { item_id: "action_camera_1_cumulative", name_ru: "Экшн-камера", name_en: "Action Camera", qty: 2 },
        { item_id: "usb_cracker_1", name_ru: "USB-взломщик", name_en: "USB Cracker", qty: 1 },
      ],
      raw_summary_ru: ruCards[0]?.text,
      raw_summary_en: enCards[0]?.text,
      source: "ROB RUN Wiki",
    },
    {
      id: "barter_glass_cutter",
      output_item_id: "glass_cutter_1",
      output_name_ru: "Стеклорез",
      output_name_en: "Glass Cutter",
      vendor_ru: "Подозрительная дверь (Мотель Ленни)",
      vendor_en: "Suspicious Door (Lenny's Motel)",
      cash_usd: 0,
      ingredients: [
        { item_id: "code_tablet_1", name_ru: "Кодовый планшет", name_en: "Code Tablet", qty: 3 },
      ],
      raw_summary_ru: ruCards[1]?.text,
      raw_summary_en: enCards[1]?.text,
      source: "ROB RUN Wiki",
    },
    {
      id: "barter_id_card_evidence",
      output_item_id: "idcard_key_1",
      output_name_ru: "ID-карта",
      output_name_en: "ID Card",
      vendor_ru: "Подозрительная дверь (Мотель Ленни)",
      vendor_en: "Suspicious Door (Lenny's Motel)",
      cash_usd: 0,
      ingredients: [{ item_id: "evidence_1", name_ru: "Улики", name_en: "Evidence", qty: 20 }],
      raw_summary_ru: ruCards[2]?.text,
      raw_summary_en: enCards[2]?.text,
      source: "ROB RUN Wiki",
    },
    {
      id: "barter_decoder_upgrade",
      output_item_id: "decoder_purple",
      output_name_ru: "Фиолетовый декодер",
      output_name_en: "Purple Decoder",
      vendor_ru: "Подозрительная дверь (Мотель Ленни)",
      vendor_en: "Suspicious Door (Lenny's Motel)",
      cash_usd: 10_000,
      ingredients: [
        { item_id: "decoder_green", name_ru: "Зелёный декодер", name_en: "Green Decoder", qty: 3 },
      ],
      raw_summary_ru: ruCards[4]?.text,
      raw_summary_en: enCards[4]?.text,
      source: "ROB RUN Wiki",
    },
    {
      id: "barter_decoder_camera",
      output_item_id: "decoder_green",
      output_name_ru: "Декодер",
      output_name_en: "Decoder",
      vendor_ru: "Подозрительная дверь (Мотель Ленни)",
      vendor_en: "Suspicious Door (Lenny's Motel)",
      cash_usd: 0,
      ingredients: [
        { item_id: "action_camera_1_cumulative", name_ru: "Экшн-камера", name_en: "Action Camera", qty: 1 },
      ],
      raw_summary_ru: ruCards[5]?.text,
      raw_summary_en: enCards[5]?.text,
      source: "ROB RUN Wiki",
    },
  ];
  await fs.writeFile(path.join(DATA_DIR, "barters.json"), JSON.stringify(normalizedBarters, null, 2));

  // Sync all local WebP icons (shipments, weapons, items, buildings, ui) and attach icon fields
  await syncAllGameIcons({
    shipmentTargets: shipmentNodes.map((n) => ({ id: n.id, item: n.item })),
    updateJsonFiles: true,
  });

  // 6. Businesses (22 Bizwar Conquest Points) with exact 4096x4096 coordinates
  const poiByEn = new Map<string, NonNullable<WikiCityData["pois"]>[number]>();
  for (const p of wikiCity?.pois ?? []) {
    if (p.name?.en) poiByEn.set(p.name.en.toLowerCase(), p);
  }
  const heistById = new Map(normalizedHeists.map((h) => [h.id, h]));
  const normalizedBusinesses = BIZWAR_CONQUEST_CATALOG.map((b) => {
    const matchedPoi = poiByEn.get(b.name_en.toLowerCase());
    const matchedHeist = heistById.get(b.heistId);
    const wikiPos = matchedPoi ? wikiToLootyPixel(matchedPoi.px, matchedPoi.py) : null;
    const x = wikiPos?.x ?? matchedHeist?.x ?? null;
    const y = wikiPos?.y ?? matchedHeist?.y ?? null;
    return {
      id: b.id,
      name_ru: b.name_ru,
      name_en: b.name_en,
      format: b.format,
      min_bet_usd: b.min_bet_usd,
      reward_usd: b.reward_usd,
      district_id: b.district_id,
      hourly_income_usd: matchedPoi?.profit ?? Math.round(b.reward_usd / 12),
      x,
      y,
      source: "MetaForge & ROB RUN Wiki",
    };
  });
  await fs.writeFile(
    path.join(DATA_DIR, "businesses.json"),
    JSON.stringify(normalizedBusinesses, null, 2)
  );

  // 7. Maps: Looty Bay (77 POIs + 927 objects mapped into canonical 4096x4096)
  const csvMapById = new Map(mapPointsCsv.map((r) => [r.id, r]));
  const DISTRICT_EN_NAMES: Record<string, string> = {
    "Лорен-Хиллз": "Loraine Hills",
    "Санни-Бич": "Sunny Beach",
    "Палмсайд": "Palmside",
    "Даунтаун": "Downtown",
  };
  const lootyDistricts = (wikiCity?.districts ?? []).map((d) => {
    const raw = d as { id?: string; name?: string; px?: number; py?: number };
    const pos = typeof raw.px === "number" && typeof raw.py === "number" ? wikiToLootyPixel(raw.px, raw.py) : null;
    return {
      id: raw.id,
      name: raw.name,
      name_ru: raw.name ?? raw.id ?? "",
      name_en: (raw.name ? DISTRICT_EN_NAMES[raw.name] : undefined) ?? raw.name ?? raw.id ?? "",
      px: pos?.x,
      py: pos?.y,
    };
  });

  const lootyBayPoints = [
    ...(wikiCity?.pois ?? []).map((p) => {
      const pos = wikiToLootyPixel(p.px, p.py);
      return {
        id: `poi_${p.id}`,
        map_id: "looty_bay" as const,
        group: p.group || "services",
        type: p.group || p.kind,
        kind: p.kind,
        name_ru: p.name?.ru ?? p.id,
        name_en: p.name?.en ?? p.id,
        description_ru: p.description?.ru ?? "",
        description_en: p.description?.en ?? "",
        district_ru: p.district ?? "",
        x: pos.x,
        y: pos.y,
        loot_entries: 1,
        source: "ROB RUN Wiki",
      };
    }),
    ...(wikiCity?.objects ?? []).map((o) => {
      const csvRow = csvMapById.get(o.id);
      const pos = wikiToLootyPixel(o.px, o.py);
      return {
        id: o.id,
        map_id: "looty_bay" as const,
        group: "loot",
        type: o.class,
        kind: o.class,
        name_ru: csvRow?.name_ru ?? o.name ?? o.label ?? o.id,
        name_en: csvRow?.name_en ?? o.name ?? o.id,
        district_ru: csvRow?.district_ru ?? o.region ?? "",
        building_ru: csvRow?.building_ru ?? o.building ?? "",
        x: pos.x,
        y: pos.y,
        loot_entries: Number(csvRow?.loot_entries || o.loot?.length || 1),
        source: "ROB RUN Wiki",
      };
    }),
    {
      id: "poi_heli_1",
      map_id: "looty_bay" as const,
      group: "services",
      type: "services",
      kind: "helicopter_terminal",
      name_ru: "Вертолётная площадка (Палмсайд)",
      name_en: "Helicopter Spawn (Palmside)",
      description_ru: "Точка спавна вертолёта (из сцены игры).",
      description_en: "Helicopter spawn point (verified from game scene).",
      district_ru: "Палмсайд",
      x: 1833.7,
      y: 2644.7,
      loot_entries: 1,
      source: "ROB RUN Game Scene",
    },
    {
      id: "poi_heli_2",
      map_id: "looty_bay" as const,
      group: "services",
      type: "services",
      kind: "helicopter_terminal",
      name_ru: "Вертолётная площадка (Даунтаун)",
      name_en: "Helicopter Spawn (Downtown)",
      description_ru: "Точка спавна вертолёта (из сцены игры).",
      description_en: "Helicopter spawn point (verified from game scene).",
      district_ru: "Даунтаун",
      x: 1862.4,
      y: 2193.0,
      loot_entries: 1,
      source: "ROB RUN Game Scene",
    },
  ];
  if (lootyBayPoints.length > 10) {
    await fs.writeFile(
      path.join(MAPS_DATA_DIR, "looty-bay.json"),
      JSON.stringify(
        {
          width: 4096,
          height: 4096,
          districts: lootyDistricts,
          points: lootyBayPoints,
        },
        null,
        2
      )
    );
  } else {
    console.warn("[sync-data] WARN skipping maps/looty-bay.json overwrite because remote city data is empty");
  }

  // 8. Maps: Settlements (10 districts, 547 hexes, world directions + 31-plot settlement layouts)
  const worldHexRuMap = new Map((wikiWorldRu?.hexes ?? []).map((h) => [h.id, h]));
  const worldHexEnMap = new Map((wikiWorldEn?.hexes ?? []).map((h) => [h.id, h]));
  const mergedHexes = (wikiWorld?.hexes ?? []).map((hx) => {
    const ru = worldHexRuMap.get(hx.id);
    const en = worldHexEnMap.get(hx.id);
    return {
      ...hx,
      title_ru: ru?.title ?? (hx.label ? `Поселение #${hx.label}` : hx.type),
      title_en: en?.title ?? (hx.label ? `Settlement #${hx.label}` : hx.type),
      type_en: en?.type ?? hx.type,
    };
  });

  const worldPlacesEnMap = new Map((wikiWorldEn?.places ?? []).map((p) => [p.id, p]));
  const mergedWorldPlaces = (wikiWorldRu?.places ?? []).map((p) => {
    const en = worldPlacesEnMap.get(p.id);
    return {
      id: p.id,
      title_ru: p.title,
      title_en: en?.title ?? p.title,
      type_ru: p.type ?? "Районы",
      type_en: en?.type ?? p.type ?? "Districts",
      x: p.x,
      y: p.y,
    };
  });

  function mergeLayoutPlaces(
    ru: WikiSubmapJson | null,
    en: WikiSubmapJson | null,
    mapId: string
  ) {
    const enMap = new Map((en?.places ?? []).map((p) => [p.id, p]));
    return (ru?.places ?? []).map((p) => {
      const ep = enMap.get(p.id);
      return {
        id: p.id,
        map_id: mapId,
        type: ep?.type ?? p.type ?? "other",
        type_ru: p.type ?? "Другое",
        type_en: ep?.type ?? p.type ?? "Other",
        kind: ep?.type ?? p.type ?? "other",
        name_ru: p.title,
        name_en: ep?.title ?? p.title,
        description_ru: p.description ?? "",
        description_en: ep?.description ?? "",
        badge_ru: p.badge,
        badge_en: ep?.badge,
        plot_number: p.plot_number,
        x: p.x,
        y: p.y,
        loot_entries: 1,
        source: "ROB RUN Wiki",
      };
    });
  }

  function mergeDistrictLabels(ru: WikiSubmapJson | null, en: WikiSubmapJson | null) {
    const enList = en?.districts ?? [];
    return (ru?.districts ?? []).map((d, i) => ({
      title_ru: d.title ?? "",
      title_en: enList[i]?.title ?? d.title ?? "",
      x: d.x ?? 0,
      y: d.y ?? 0,
    }));
  }

  const settlementsData = {
    sourceWidth: wikiWorld?.width ?? 2048,
    sourceHeight: wikiWorld?.height ?? 2048,
    displaySize: 4096,
    defaultBounds: wikiWorldRu?.default_bounds ?? { x: 471.466, y: 660.711, width: 1058.643, height: 782.949 },
    regions: wikiWorld?.regions ?? [],
    hexes: mergedHexes,
    places: mergedWorldPlaces,
    settlementLayouts: [
      {
        id: "standard",
        name_ru: "Участки игроков (стандартная)",
        name_en: "Player Plots (Standard)",
        image: "/maps/settlement-layout-1.svg",
        width: wikiSettle1Ru?.width ?? 1174,
        height: wikiSettle1Ru?.height ?? 1174,
        districts: mergeDistrictLabels(wikiSettle1Ru, wikiSettle1En),
        points: mergeLayoutPlaces(wikiSettle1Ru, wikiSettle1En, "settlements"),
      },
      {
        id: "alt_roads",
        name_ru: "Поселение: другие дороги",
        name_en: "Settlement: Alternate Roads",
        image: "/maps/settlement-layout-2.svg",
        width: wikiSettle2Ru?.width ?? 1174,
        height: wikiSettle2Ru?.height ?? 1174,
        districts: mergeDistrictLabels(wikiSettle2Ru, wikiSettle2En),
        points: mergeLayoutPlaces(wikiSettle2Ru, wikiSettle2En, "settlements"),
      },
    ],
    source: "ROB RUN Wiki & MetaForge",
  };
  if (settlementsData.hexes.length > 0) {
    await fs.writeFile(
      path.join(MAPS_DATA_DIR, "settlements.json"),
      JSON.stringify(settlementsData, null, 2)
    );
  } else {
    console.warn("[sync-data] WARN skipping maps/settlements.json overwrite because remote world data is empty");
  }

  // 9. Maps: Sales Center, Lenny's Motel & Prison (verified against ROB RUN Unity game scenes & MetaForge)
  type SubmapPointSpec = {
    id: string;
    type: string;
    type_ru: string;
    type_en: string;
    name_ru: string;
    name_en: string;
    description_ru: string;
    description_en: string;
    badge_ru: string;
    badge_en: string;
    x: number;
    y: number;
  };

  function buildSubmapPoints(mapId: string, specs: SubmapPointSpec[], source: string) {
    return specs.map((s) => ({
      id: s.id,
      map_id: mapId,
      type: s.type,
      type_ru: s.type_ru,
      type_en: s.type_en,
      kind: s.type,
      name_ru: s.name_ru,
      name_en: s.name_en,
      description_ru: s.description_ru,
      description_en: s.description_en,
      badge_ru: s.badge_ru,
      badge_en: s.badge_en,
      x: s.x,
      y: s.y,
      loot_entries: 1,
      source,
    }));
  }

  const VERIFIED_SALES_CENTER_POINTS: SubmapPointSpec[] = [
    {
      id: "sectorcenter-settlementhangar",
      type: "Hangars",
      type_ru: "Ангары",
      type_en: "Hangars",
      name_ru: "Большой ангар (Штаб)",
      name_en: "Main Hangar (HQ)",
      description_ru: "Главный ангар Центра сбыта: внутри находятся Скупщик, Продавец груза и клановое знамя.",
      description_en: "Main Sales Center hangar housing the Buyer, Cargo Exchange, and clan banner.",
      badge_ru: "HQ",
      badge_en: "HQ",
      x: 668.0,
      y: 591.0,
    },
    {
      id: "sc-buyer",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Скупщик (в большом ангаре)",
      name_en: "Buyer (Inside Main Hangar)",
      description_ru: "Скупщик добычи (Editor_TraderTruck) сидит внутри большого ангара (Hangar_01).",
      description_en: "Loot Buyer (Editor_TraderTruck) located inside the big hangar (Hangar_01).",
      badge_ru: "Скупщик",
      badge_en: "Buyer",
      x: 644.0,
      y: 603.4,
    },
    {
      id: "sc-cargo-seller",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Продавец груза",
      name_en: "Cargo Exchange",
      description_ru: "Приём и продажа грузов внутри большого ангара Центра сбыта.",
      description_en: "Cargo exchange seller inside the main Sales Center hangar.",
      badge_ru: "Груз",
      badge_en: "Cargo",
      x: 656.1,
      y: 596.8,
    },
    {
      id: "sc-cash-loot",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Пачки денег и зона наличных",
      name_en: "Money Packs & Cash Zone",
      description_ru: "Точка наличных (TraderMoneyPacks / CashZone) рядом со скупщиком внутри большого ангара.",
      description_en: "Cash loot & drop zone right next to the Buyer inside the main hangar.",
      badge_ru: "$",
      badge_en: "$",
      x: 648.5,
      y: 607.5,
    },
    {
      id: "sc-parking-hangar-car",
      type: "Transport",
      type_ru: "Транспорт",
      type_en: "Transport",
      name_ru: "Парковка авто (у ангара)",
      name_en: "Car Parking (Hangar)",
      description_ru: "Ближайший паркомат для вызова автомобиля прямо у входа в большой ангар.",
      description_en: "Vehicle spawn terminal right next to the main hangar.",
      badge_ru: "P",
      badge_en: "P",
      x: 628.1,
      y: 597.9,
    },
    {
      id: "sc-parking-heli",
      type: "Helicopter",
      type_ru: "Вертолёт",
      type_en: "Helicopter",
      name_ru: "Вертолётная площадка",
      name_en: "Helicopter Spawn",
      description_ru: "Терминал вызова вертолёта (parking_meter_01_helicopter) чуть северо-восточнее ангара.",
      description_en: "Helicopter spawn terminal northeast of the main hangar.",
      badge_ru: "Верт",
      badge_en: "Heli",
      x: 685.1,
      y: 570.0,
    },
    {
      id: "sc-parking-1",
      type: "Transport",
      type_ru: "Транспорт",
      type_en: "Transport",
      name_ru: "Парковка авто (восток)",
      name_en: "Car Parking (East)",
      description_ru: "Парковочный терминал на восточной дороге.",
      description_en: "Vehicle spawn parking terminal on the eastern road.",
      badge_ru: "P",
      badge_en: "P",
      x: 1074.5,
      y: 545.1,
    },
    {
      id: "sc-parking-2",
      type: "Transport",
      type_ru: "Транспорт",
      type_en: "Transport",
      name_ru: "Парковка авто (север)",
      name_en: "Car Parking (North)",
      description_ru: "Парковочный терминал на северной дороге.",
      description_en: "Vehicle spawn parking terminal on the northern road.",
      badge_ru: "P",
      badge_en: "P",
      x: 419.4,
      y: 129.1,
    },
    {
      id: "sc-parking-4",
      type: "Transport",
      type_ru: "Транспорт",
      type_en: "Transport",
      name_ru: "Парковка авто (юго-запад)",
      name_en: "Car Parking (South-West)",
      description_ru: "Парковочный терминал на юго-западной дороге.",
      description_en: "Vehicle spawn parking terminal on the south-west road.",
      badge_ru: "P",
      badge_en: "P",
      x: 229.2,
      y: 1084.3,
    },
    {
      id: "sc-trash-1",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Мусорный бак (западный ангар)",
      name_en: "Trash Can (West Repair Hangar)",
      description_ru: "Большой мусорный бак (LocationLootNode 1) у западного ремонтного ангара.",
      description_en: "Large lootable trash can by the western repair hangar.",
      badge_ru: "Лут",
      badge_en: "Loot",
      x: 578.8,
      y: 586.5,
    },
    {
      id: "sc-trash-2",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Мусорный бак (восточный гараж)",
      name_en: "Trash Can (East Garage)",
      description_ru: "Большой мусорный бак (LocationLootNode 2) с восточной стороны у гаража-тайника.",
      description_en: "Large lootable trash can on the eastern side near Garage Stash.",
      badge_ru: "Лут",
      badge_en: "Loot",
      x: 694.7,
      y: 602.0,
    },
    {
      id: "sc-informant",
      type: "NPC",
      type_ru: "NPC",
      type_en: "NPC",
      name_ru: "Информатор",
      name_en: "Informant",
      description_ru: "NPC Информатор у северных зданий взлётной полосы.",
      description_en: "Informant NPC by the north-west buildings along the runway.",
      badge_ru: "Инф",
      badge_en: "Info",
      x: 613.3,
      y: 562.0,
    },
    {
      id: "sc-middleman",
      type: "NPC",
      type_ru: "NPC",
      type_en: "NPC",
      name_ru: "Посредник",
      name_en: "Middle Man",
      description_ru: "NPC Посредник у южной стены большого ангара.",
      description_en: "Middle Man NPC at the south edge of the main hangar.",
      badge_ru: "Поср",
      badge_en: "Mid",
      x: 651.2,
      y: 627.1,
    },
    {
      id: "sc-utility-room",
      type: "POI",
      type_ru: "Объекты",
      type_en: "Points of Interest",
      name_ru: "Подсобное помещение",
      name_en: "Utility Room",
      description_ru: "Подсобка у северо-восточного угла большого ангара.",
      description_en: "Utility room at the north-east corner of the main hangar.",
      badge_ru: "Склад",
      badge_en: "Util",
      x: 676.8,
      y: 581.5,
    },
    {
      id: "sc-garage-stash",
      type: "POI",
      type_ru: "Объекты",
      type_en: "Points of Interest",
      name_ru: "Гараж-тайник",
      name_en: "Garage Stash",
      description_ru: "Гараж с кодовой панелью (GarageStash_01) восточнее главного ангара.",
      description_en: "Garage Stash with keypad east of the main hangar.",
      badge_ru: "Тайник",
      badge_en: "Stash",
      x: 690.1,
      y: 608.7,
    },
    {
      id: "sc-radio",
      type: "POI",
      type_ru: "Объекты",
      type_en: "Points of Interest",
      name_ru: "Радио",
      name_en: "Radio",
      description_ru: "Точка радио (CellTower / Radio) к югу от взлётной полосы.",
      description_en: "Radio station south of the runway.",
      badge_ru: "Радио",
      badge_en: "Radio",
      x: 606.6,
      y: 648.0,
    },
    {
      id: "sc-treasure-1",
      type: "Treasure",
      type_ru: "Клад",
      type_en: "Treasure",
      name_ru: "Клад (север)",
      name_en: "Treasure (North)",
      description_ru: "Место клада в пустыне к северо-западу от ангаров.",
      description_en: "Desert treasure spot north-west of the hangars.",
      badge_ru: "Клад",
      badge_en: "Tres",
      x: 557.0,
      y: 389.5,
    },
    {
      id: "sc-treasure-2",
      type: "Treasure",
      type_ru: "Клад",
      type_en: "Treasure",
      name_ru: "Клад (юг)",
      name_en: "Treasure (South)",
      description_ru: "Место клада на южном нагорье.",
      description_en: "Desert treasure spot in the Southern Uplands.",
      badge_ru: "Клад",
      badge_en: "Tres",
      x: 923.2,
      y: 895.9,
    },
  ];

  const scWikiExits = mergeLayoutPlaces(wikiSectorRu, wikiSectorEn, "sales_center").filter((p) =>
    p.id.startsWith("sc-exit-")
  );
  const scFallbackExits = buildSubmapPoints(
    "sales_center",
    [
      { id: "sc-exit-1", type: "Exits", type_ru: "Выезды", type_en: "Exits", name_ru: "Выезд (север-запад)", name_en: "Settlement Exit (NW)", description_ru: "Выезд на глобальную карту.", description_en: "Exit to the world map.", badge_ru: "Выезд", badge_en: "Exit", x: 458.3, y: 16 },
      { id: "sc-exit-2", type: "Exits", type_ru: "Выезды", type_en: "Exits", name_ru: "Выезд (запад)", name_en: "Settlement Exit (W)", description_ru: "Выезд на глобальную карту.", description_en: "Exit to the world map.", badge_ru: "Выезд", badge_en: "Exit", x: 16, y: 569 },
      { id: "sc-exit-3", type: "Exits", type_ru: "Выезды", type_en: "Exits", name_ru: "Выезд (северо-запад угол)", name_en: "Settlement Exit (NW Corner)", description_ru: "Выезд на глобальную карту.", description_en: "Exit to the world map.", badge_ru: "Выезд", badge_en: "Exit", x: 16, y: 69 },
      { id: "sc-exit-4", type: "Exits", type_ru: "Выезды", type_en: "Exits", name_ru: "Выезд (восток)", name_en: "Settlement Exit (E)", description_ru: "Выезд на глобальную карту.", description_en: "Exit to the world map.", badge_ru: "Выезд", badge_en: "Exit", x: 1158, y: 555.2 },
      { id: "sc-exit-5", type: "Exits", type_ru: "Выезды", type_en: "Exits", name_ru: "Выезд (юго-запад)", name_en: "Settlement Exit (SW)", description_ru: "Выезд на глобальную карту.", description_en: "Exit to the world map.", badge_ru: "Выезд", badge_en: "Exit", x: 226.4, y: 1158 },
      { id: "sc-exit-6", type: "Exits", type_ru: "Выезды", type_en: "Exits", name_ru: "Выезд (юг)", name_en: "Settlement Exit (S)", description_ru: "Выезд на глобальную карту.", description_en: "Exit to the world map.", badge_ru: "Выезд", badge_en: "Exit", x: 712.4, y: 1158 },
      { id: "sc-exit-7", type: "Exits", type_ru: "Выезды", type_en: "Exits", name_ru: "Выезд (северо-восток)", name_en: "Settlement Exit (NE)", description_ru: "Выезд на глобальную карту.", description_en: "Exit to the world map.", badge_ru: "Выезд", badge_en: "Exit", x: 884, y: 16 },
      { id: "sc-exit-8", type: "Exits", type_ru: "Выезды", type_en: "Exits", name_ru: "Выезд (юго-восток)", name_en: "Settlement Exit (SE)", description_ru: "Выезд на глобальную карту.", description_en: "Exit to the world map.", badge_ru: "Выезд", badge_en: "Exit", x: 1158, y: 952.4 },
    ],
    "ROB RUN Game Scene"
  );
  const salesPoints = [
    ...buildSubmapPoints("sales_center", VERIFIED_SALES_CENTER_POINTS, "ROB RUN Game Scene & MetaForge"),
    ...(scWikiExits.length > 0 ? scWikiExits : scFallbackExits),
  ];

  await fs.writeFile(
    path.join(MAPS_DATA_DIR, "sales-center.json"),
    JSON.stringify(
      {
        width: wikiSectorRu?.width ?? 1174,
        height: wikiSectorRu?.height ?? 1174,
        defaultBounds: { x: 430, y: 460, width: 390, height: 290 },
        districts: mergeDistrictLabels(wikiSectorRu, wikiSectorEn),
        points: salesPoints,
      },
      null,
      2
    )
  );

  const VERIFIED_LENNYS_MOTEL_POINTS: SubmapPointSpec[] = [
    {
      id: "hub-hubbar",
      type: "Hangars",
      type_ru: "Мотель",
      type_en: "Motel",
      name_ru: "Мотель Ленни (Главное здание)",
      name_en: "Lenny's Motel (Main Building)",
      description_ru: "Центральный бар и мотель: стойка, рулетка, банкомат, сейф и Подозрительная дверь.",
      description_en: "Central bar & motel with Lenny's counter, roulette, ATM, safe, and Suspicious Door.",
      badge_ru: "HQ",
      badge_en: "HQ",
      x: 198.2,
      y: 168.0,
    },
    {
      id: "hub-services",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Стойка Ленни (Отмыв и торговля)",
      name_en: "Lenny's Counter (Launder & Trade)",
      description_ru: "Стойка Ленни внутри мотеля (LocationHubTrader).",
      description_en: "Lenny's main counter inside the motel (LocationHubTrader).",
      badge_ru: "Ленни",
      badge_en: "Lenny",
      x: 199.2,
      y: 160.0,
    },
    {
      id: "hub-atm",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Банкомат",
      name_en: "ATM",
      description_ru: "Терминал выдачи наличных (CashWithdrawal_ATM) у северной стены бара.",
      description_en: "Cash withdrawal ATM along the north wall.",
      badge_ru: "ATM",
      badge_en: "ATM",
      x: 195.4,
      y: 154.2,
    },
    {
      id: "hub-atm-safe",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Счётчик денег и сейф",
      name_en: "Money Counter & Safe",
      description_ru: "Счётчик наличных и малый сейф игрока в правой части бара.",
      description_en: "Money counter and player small safe in the east wing.",
      badge_ru: "Сейф",
      badge_en: "Safe",
      x: 203.0,
      y: 158.3,
    },
    {
      id: "hub-cash-register",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Касса бара",
      name_en: "Bar Cash Register",
      description_ru: "Кассовый аппарат на барной стойке (LootNode_CashRegister_01).",
      description_en: "Lootable cash register at the bar counter.",
      badge_ru: "$",
      badge_en: "$",
      x: 200.0,
      y: 162.8,
    },
    {
      id: "hub-roulette",
      type: "POI",
      type_ru: "Объекты",
      type_en: "Points of Interest",
      name_ru: "Рулетка",
      name_en: "Roulette Table",
      description_ru: "Игровой стол рулетки внутри бара Ленни.",
      description_en: "Roulette table inside Lenny's bar.",
      badge_ru: "Рулетка",
      badge_en: "Roul",
      x: 190.8,
      y: 165.0,
    },
    {
      id: "hub-strip",
      type: "POI",
      type_ru: "Объекты",
      type_en: "Points of Interest",
      name_ru: "Стрип-сцена",
      name_en: "Strip Stage",
      description_ru: "Сцена в западном зале мотеля.",
      description_en: "Stage in the west room of the motel.",
      badge_ru: "Сцена",
      badge_en: "Stage",
      x: 189.9,
      y: 157.9,
    },
    {
      id: "hub-cargo-seller",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Продавец контрабанды",
      name_en: "Smuggling Cargo Seller",
      description_ru: "Продавец грузов контрабанды у западного крыла мотеля (CargoSeller_smuggling).",
      description_en: "Smuggling cargo seller at the west wing of the motel.",
      badge_ru: "Груз",
      badge_en: "Cargo",
      x: 179.5,
      y: 160.6,
    },
    {
      id: "hub-barter-door",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Подозрительная дверь (Бартер)",
      name_en: "Suspicious Door (Barter)",
      description_ru: "Обмен предметов (бур, стеклорез, ID-карта, декодеры) — дверь на восточной стороне бара.",
      description_en: "Barter door for Drill, Glass Cutter, ID Card, and Decoders on the east side.",
      badge_ru: "Бартер",
      badge_en: "Barter",
      x: 209.5,
      y: 165.7,
    },
    {
      id: "hub-mailbox",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Почтовый ящик",
      name_en: "Mailbox",
      description_ru: "Почтовый ящик у дороги юго-восточнее мотеля.",
      description_en: "Mailbox along the road south-east of the motel.",
      badge_ru: "Почта",
      badge_en: "Mail",
      x: 230.6,
      y: 194.1,
    },
    {
      id: "hub-parking-1",
      type: "Transport",
      type_ru: "Транспорт",
      type_en: "Transport",
      name_ru: "Парковка авто (у мотеля)",
      name_en: "Car Parking (Motel)",
      description_ru: "Паркомат для автомобиля прямо перед западным входом мотеля.",
      description_en: "Vehicle spawn terminal directly in front of the motel.",
      badge_ru: "P",
      badge_en: "P",
      x: 182.5,
      y: 169.3,
    },
    {
      id: "hub-parking-2",
      type: "Transport",
      type_ru: "Транспорт",
      type_en: "Transport",
      name_ru: "Парковка авто (у пристройки)",
      name_en: "Car Parking (South Building)",
      description_ru: "Паркомат для автомобиля у южного здания.",
      description_en: "Vehicle spawn terminal beside the south-west building.",
      badge_ru: "P",
      badge_en: "P",
      x: 184.0,
      y: 203.0,
    },
    {
      id: "hub-parking-heli",
      type: "Helicopter",
      type_ru: "Вертолёт",
      type_en: "Helicopter",
      name_ru: "Вертолётная площадка",
      name_en: "Helicopter Spawn",
      description_ru: "Терминал вызова вертолёта (parking_meter_01_helicopter) на южной площадке.",
      description_en: "Helicopter spawn terminal on the southern pad.",
      badge_ru: "Верт",
      badge_en: "Heli",
      x: 197.5,
      y: 237.4,
    },
    {
      id: "hub-trash-1",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Мусорный бак (север)",
      name_en: "Trash Can (North)",
      description_ru: "Большой мусорный бак с северной стороны мотеля.",
      description_en: "Large trash can behind the north-west corner of the motel.",
      badge_ru: "Лут",
      badge_en: "Loot",
      x: 185.7,
      y: 152.0,
    },
    {
      id: "hub-trash-2",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Мусорный бак (восток)",
      name_en: "Trash Can (East)",
      description_ru: "Большой мусорный бак восточнее главного здания.",
      description_en: "Large trash can east of the motel.",
      badge_ru: "Лут",
      badge_en: "Loot",
      x: 222.7,
      y: 170.1,
    },
    {
      id: "hub-trash-3",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Мусорный бак (юг)",
      name_en: "Trash Can (South)",
      description_ru: "Большой мусорный бак у южной парковки.",
      description_en: "Large trash can near the southern parking area.",
      badge_ru: "Лут",
      badge_en: "Loot",
      x: 184.6,
      y: 209.9,
    },
    {
      id: "hub-exit-1",
      type: "Exits",
      type_ru: "Выезды",
      type_en: "Exits",
      name_ru: "Выезд с территории (юго-восток)",
      name_en: "Exit to World Map (SE)",
      description_ru: "Дорожный выезд на глобальную карту (LocationLeavePoint).",
      description_en: "Road exit onto the world map.",
      badge_ru: "Выезд",
      badge_en: "Exit",
      x: 388.0,
      y: 327.4,
    },
    {
      id: "hub-exit-2",
      type: "Exits",
      type_ru: "Выезды",
      type_en: "Exits",
      name_ru: "Выезд с территории (юго-запад)",
      name_en: "Exit to World Map (SW)",
      description_ru: "Дорожный выезд на глобальную карту (LocationLeavePoint 1).",
      description_en: "Road exit onto the world map.",
      badge_ru: "Выезд",
      badge_en: "Exit",
      x: 16.0,
      y: 353.2,
    },
  ];
  const motelPoints = buildSubmapPoints("lennys_motel", VERIFIED_LENNYS_MOTEL_POINTS, "ROB RUN Game Scene");
  await fs.writeFile(
    path.join(MAPS_DATA_DIR, "lennys-motel.json"),
    JSON.stringify(
      {
        width: wikiLairRu?.width ?? 404,
        height: wikiLairRu?.height ?? 404,
        defaultBounds: { x: 135, y: 120, width: 135, height: 145 },
        districts: mergeDistrictLabels(wikiLairRu, wikiLairEn),
        points: motelPoints,
      },
      null,
      2
    )
  );

  const VERIFIED_PRISON_POINTS: SubmapPointSpec[] = [
    {
      id: "prison-tattoo",
      type: "NPC",
      type_ru: "NPC",
      type_en: "NPC",
      name_ru: "Кольщик (Тату-мастер)",
      name_en: "Tattoo Master (Kolschik)",
      description_ru: "NPC мастер татуировок в тюремном блоке.",
      description_en: "Prison Tattoo Master NPC.",
      badge_ru: "Тату",
      badge_en: "Tattoo",
      x: 424.0,
      y: 246.3,
    },
    {
      id: "prison-taskboard",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Доска заданий",
      name_en: "Taskboard",
      description_ru: "Доска тюремных заданий для сокращения срока.",
      description_en: "Prison taskboard for reducing sentence time.",
      badge_ru: "Задания",
      badge_en: "Tasks",
      x: 424.6,
      y: 229.6,
    },
    {
      id: "prison-escape-1",
      type: "Exits",
      type_ru: "Выезды",
      type_en: "Exits",
      name_ru: "Точка побега (восток)",
      name_en: "Prison Escape (East)",
      description_ru: "Точка побега из тюрьмы (PrisonEscapeView).",
      description_en: "Prison escape point (PrisonEscapeView).",
      badge_ru: "Побег",
      badge_en: "Escape",
      x: 427.2,
      y: 232.1,
    },
    {
      id: "prison-escape-toilet",
      type: "Exits",
      type_ru: "Выезды",
      type_en: "Exits",
      name_ru: "Побег через туалет (запад)",
      name_en: "Toilet Escape (West)",
      description_ru: "Скрытый маршрут побега через камеру/туалет.",
      description_en: "Hidden escape route via toilet.",
      badge_ru: "Побег",
      badge_en: "Escape",
      x: 403.7,
      y: 244.6,
    },
    {
      id: "prison-yard",
      type: "POI",
      type_ru: "Объекты",
      type_en: "Points of Interest",
      name_ru: "Тюремный двор",
      name_en: "Prison Yard",
      description_ru: "Северный двор тюрьмы.",
      description_en: "Northern prison yard.",
      badge_ru: "Двор",
      badge_en: "Yard",
      x: 414.5,
      y: 227.1,
    },
    {
      id: "prison-gym",
      type: "POI",
      type_ru: "Объекты",
      type_en: "Points of Interest",
      name_ru: "Спортзал",
      name_en: "Gym",
      description_ru: "Тюремный спортзал в южной части двора.",
      description_en: "Prison gym in the south section.",
      badge_ru: "Зал",
      badge_en: "Gym",
      x: 414.5,
      y: 269.0,
    },
    {
      id: "prison-execution",
      type: "POI",
      type_ru: "Объекты",
      type_en: "Points of Interest",
      name_ru: "Камера казни",
      name_en: "Execution Chamber",
      description_ru: "Юго-западная секция с электрическим стулом.",
      description_en: "South-west execution chamber.",
      badge_ru: "Казнь",
      badge_en: "Exec",
      x: 404.5,
      y: 263.0,
    },
    {
      id: "prison-mailbox",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Почтовый ящик",
      name_en: "Mailbox",
      description_ru: "Тюремная почта (Mailbox).",
      description_en: "Prison mailbox.",
      badge_ru: "Почта",
      badge_en: "Mail",
      x: 421.0,
      y: 227.8,
    },
    {
      id: "prison-call",
      type: "Services",
      type_ru: "Сервисы",
      type_en: "Services",
      name_ru: "Телефон (Звонок)",
      name_en: "Prison Phone (Call)",
      description_ru: "Точка звонка в северном коридоре.",
      description_en: "Phone call point in the north wing.",
      badge_ru: "Звонок",
      badge_en: "Call",
      x: 408.5,
      y: 227.4,
    },
    {
      id: "prison-trash-north",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Мусорные баки (север)",
      name_en: "Trash Bins (North)",
      description_ru: "Баки для поиска предметов в северной зоне.",
      description_en: "Searchable trash bins in the north section.",
      badge_ru: "Лут",
      badge_en: "Loot",
      x: 424.6,
      y: 228.0,
    },
    {
      id: "prison-trash-south",
      type: "Loot",
      type_ru: "Лут",
      type_en: "Loot",
      name_ru: "Мусорные баки (юг)",
      name_en: "Trash Bins (South)",
      description_ru: "Баки для поиска предметов в южной зоне.",
      description_en: "Searchable trash bins in the south section.",
      badge_ru: "Лут",
      badge_en: "Loot",
      x: 426.8,
      y: 262.8,
    },
  ];
  const prisonPoints = buildSubmapPoints("prison", VERIFIED_PRISON_POINTS, "ROB RUN Game Scene");
  await fs.writeFile(
    path.join(MAPS_DATA_DIR, "prison.json"),
    JSON.stringify(
      {
        width: wikiPrisonRu?.width ?? 964.9702,
        height: wikiPrisonRu?.height ?? 593.6642,
        defaultBounds: wikiPrisonRu?.default_bounds ?? { x: 288.3763, y: 189.0896, width: 193.4001, height: 188.0999 },
        districts: mergeDistrictLabels(wikiPrisonRu, wikiPrisonEn),
        points: prisonPoints,
      },
      null,
      2
    )
  );

  console.log(
    `[sync-data] Done! items=${normalizedItems.length}, weapons=${normalizedWeapons.length}, shipments=${shipmentNodes.length}, heists=${normalizedHeists.length}, businesses=${normalizedBusinesses.length}, lootyBayPoints=${lootyBayPoints.length}, hexes=${settlementsData.hexes.length}, salesCenter=${salesPoints.length}, lennysMotel=${motelPoints.length}, prison=${prisonPoints.length}`
  );
}

main().catch((err) => {
  console.error("[sync-data] Fatal:", err);
  process.exit(1);
});
