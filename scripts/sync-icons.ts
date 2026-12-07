import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "data");
const ICONS_ROOT_DIR = path.join(ROOT, "apps", "web", "public", "icons");
const DEFAULT_STEAM_DIR = "D:\\SteamLibrary\\steamapps\\common\\Rob Run";
const CONCURRENCY = 8;

export type IconGroup = "shipments" | "weapons" | "items" | "buildings" | "ui";

export interface ShipmentIconTarget {
  id: string;
  item?: string;
}

export interface IconExtractTarget {
  group: IconGroup;
  id: string;
  keys: string[];
  maxSide: number;
  lossless: boolean;
  quality?: number;
  allowWikiFallback?: boolean;
}

const BUILDING_SPRITE_NAMES = [
  "Bunker_IconRealm",
  "ArmsFactory_IconRealm",
  "DrugFarm_IconRealm",
  "Laboratory_IconRealm",
  "BlackMarket_IconRealm",
  "EquipmentFactory_1_IconRealm",
  "EquipmentFactory_2_IconRealm",
  "WaterTower_IconRealm",
  "MilitaryBase_IconRealm",
  "WashingUp_IconRealm",
  "Distributor_1_IconRealm",
  "Distributor_2_IconRealm",
  "CargoDiscount_IconRealm",
  "WeaponDiscount_IconRealm",
  "MedicineDiscount_IconRealm",
  "BulletproofVestDiscount_IconRealm",
  "Grenade_Add_IconRealm",
] as const;

const UI_SMALL_SPRITE_NAMES = [
  "MoneyCard",
  "Fence",
  "Cargo_CashBag_01",
  "Cargo_Safe_01",
  "Cargo_ContrabandBox_01",
  "Cargo_Jewelry",
  "Cargo_DrugBag_01",
  "Cargo_Statue_01",
] as const;

const UI_ILLUSTRATION_SPRITE_NAMES = [
  "Bank",
  "Hotel",
  "Museum",
  "HallFame",
  "Robbery",
  "Robbery_Chase",
  "CarTheft",
  "MakingDrugs",
  "BgScreenVendor",
  "Bg_Screen_Common",
] as const;

const STASH_ITEM_ALIASES: Record<string, string[]> = {
  decoder_green: ["decoder_1", "decoder_green"],
  decoder_purple: ["decoder_2", "decoder_purple"],
  decoder_gold: ["decoder_3", "decoder_gold"],
  fuse_regular: ["defense_module_1", "Fuse"],
  fuse_gold: ["defense_module_2", "Fuse"],
  fuse_red: ["defense_module_3", "Fuse"],
  drill: ["drill_1", "Drill"],
  id_card: ["idcard_key_1", "vip_key_2", "id_card"],
  idcard_key_1: ["idcard_key_1", "vip_key_2", "id_card"],
  war_kit: ["Equipment_Vest_4", "vest4_m1", "Equip_TacticalVest"],
  usb_cracker_1: ["usb_1_cumulative", "usb_1_full", "usb_cracker_1"],
  code_tablet_1: ["tablet_1_cumulative", "tablet_1_full", "Tablet_For_Hacking", "code_tablet_1"],
  evidence_1: ["police_evidence_1", "evidence_1"],
};

export function buildWeaponCandidateKeys(weaponId: string): string[] {
  const keys = new Set<string>([weaponId]);

  if (weaponId === "m249_m2") {
    keys.add("lmg_m2");
  }

  const mkMatch = /^weapon_([a-z0-9]+)_mk(\d+)$/i.exec(weaponId);
  if (mkMatch) {
    const [, base, tier] = mkMatch;
    keys.add(`${base}_m${tier}`);
    keys.add(`${base}k_m${tier}`);
    keys.add(`${base}50_m${tier}`);
  }

  const tagMatch = /^tag12_m(\d+)$/i.exec(weaponId);
  if (tagMatch) {
    keys.add(`tag12k_m${tagMatch[1]}`);
  }

  const vultureMatch = /^vulture_m(\d+)$/i.exec(weaponId);
  if (vultureMatch) {
    const tier = vultureMatch[1];
    keys.add(`vulture50_m${tier}`);
    keys.add(`valture50_m${tier}`);
  }

  return [...keys];
}

function buildItemCandidateKeys(itemId: string): string[] {
  const keys = new Set<string>(STASH_ITEM_ALIASES[itemId] ?? []);
  keys.add(itemId);
  if (itemId === "drill") keys.add("drill_1");
  return [...keys];
}

async function fileExistsNonEmpty(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

async function fetchWikiIconBuffer(keys: string[]): Promise<Buffer | null> {
  for (const key of keys) {
    if (!key) continue;
    const url = `https://robrunwiki.com/icons/${encodeURIComponent(key)}.png`;
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "RobRun-Clan-Kit-DataSync/0.1" },
      });
      if (!res.ok) continue;
      const arr = await res.arrayBuffer();
      if (arr.byteLength > 0) {
        return Buffer.from(arr);
      }
    } catch {
      // Network or transient error; continue to fallback candidates
    }
  }
  return null;
}

async function saveOptimizedWebp(
  inputBuffer: Buffer,
  destPath: string,
  options: { maxSide: number; lossless: boolean; quality?: number }
): Promise<boolean> {
  try {
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    const pipeline = sharp(inputBuffer).resize(options.maxSide, options.maxSide, {
      fit: "inside",
      withoutEnlargement: true,
    });
    if (options.lossless) {
      await pipeline.webp({ lossless: true }).toFile(destPath);
    } else {
      await pipeline.webp({ quality: options.quality ?? 88 }).toFile(destPath);
    }
    return true;
  } catch {
    return false;
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      if (current !== undefined) {
        await worker(current);
      }
    }
  });
  await Promise.all(runners);
}

async function findPythonWithUnityPy(): Promise<string | null> {
  const candidates = [
    process.env.PYTHON_BIN,
    "python",
    "python3",
    path.join(
      process.env.LOCALAPPDATA ?? "",
      "Programs",
      "Python",
      "Python311",
      "python.exe"
    ),
  ].filter((v): v is string => Boolean(v));

  for (const bin of candidates) {
    try {
      await execFileAsync(bin, ["-c", "import UnityPy"], { timeout: 5000 });
      return bin;
    } catch {
      continue;
    }
  }
  return null;
}

async function resolveGameDataDir(): Promise<string | null> {
  const baseDir = process.env.ROBRUN_GAME_DIR || DEFAULT_STEAM_DIR;
  const candidates = [
    path.join(baseDir, "ROB RUN_Data"),
    path.join(baseDir, "Rob Run_Data"),
    path.join(baseDir, "RobRun_Data"),
    baseDir,
  ];
  for (const dir of candidates) {
    try {
      const stat = await fs.stat(dir);
      if (stat.isDirectory()) return dir;
    } catch {
      continue;
    }
  }
  return null;
}

async function extractFromUnity(
  targets: IconExtractTarget[]
): Promise<Map<string, Buffer>> {
  const extracted = new Map<string, Buffer>();
  if (targets.length === 0) return extracted;

  const gameDir = await resolveGameDataDir();
  if (!gameDir) return extracted;

  const pythonBin = await findPythonWithUnityPy();
  if (!pythonBin) return extracted;

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "robrun-icons-"));
  const specPath = path.join(tmpDir, "targets.json");
  const outDir = path.join(tmpDir, "png");
  await fs.mkdir(outDir, { recursive: true });

  const targetPayload = targets.map((t) => ({
    key: `${t.group}/${t.id}`,
    group: t.group,
    id: t.id,
    keys: t.keys,
  }));
  await fs.writeFile(specPath, JSON.stringify(targetPayload));

  const pyScript = `
import json, os, re, sys, UnityPy

game_dir, spec_path, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]
targets = json.load(open(spec_path, encoding="utf-8"))

def to_snake(s):
    s = re.sub(r"([a-z0-9])([A-Z])", r"\\1_\\2", s)
    s = re.sub(r"([A-Za-z])([0-9])", r"\\1_\\2", s)
    return s.lower()

root_files = [
    os.path.join(game_dir, fn)
    for fn in os.listdir(game_dir)
    if os.path.isfile(os.path.join(game_dir, fn))
]

aa_dir = os.path.join(game_dir, "StreamingAssets", "aa", "StandaloneWindows64")
bundles = []
if os.path.isdir(aa_dir):
    for b in os.listdir(aa_dir):
        if (
            b.startswith("ui-spriteatlas")
            or b.startswith("ui-skincenter")
            or b in (
                "scriptableobjects_assets_all.bundle",
                "shared-global_assets_all.bundle",
                "space-global_assets_all.bundle",
                "space-battle_assets_all.bundle",
                "space-realm_assets_all.bundle",
                "space-mainmenu_assets_all.bundle",
                "inbuild_assets_all.bundle",
                "979ebaa5a17ed2834a47fa1373510580_unitybuiltinassets.bundle",
            )
        ):
            bundles.append(os.path.join(aa_dir, b))

env = UnityPy.load(*(root_files + bundles))

sprites_by_pid = {}
sprites_by_name = {}
for obj in env.objects:
    if obj.type.name == "Sprite":
        try:
            d = obj.read()
            name = getattr(d, "m_Name", "") or ""
            r = getattr(d, "m_Rect", None)
            w = int(r.width) if r else 0
            h = int(r.height) if r else 0
            sprites_by_pid[obj.path_id] = (name, w, h, obj)
            if name:
                key = name.lower()
                prev = sprites_by_name.get(key)
                if not prev or (w * h > prev[1] * prev[2]):
                    sprites_by_name[key] = (name, w, h, obj)
        except Exception:
            continue

item_to_sprite = {}
for obj in env.objects:
    if obj.type.name == "MonoBehaviour":
        try:
            t = obj.read_typetree()
            if t.get("m_Name") == "InventoryItemViewDescriptions":
                for e in t.get("<List>k__BackingField", []):
                    eid = e.get("<Identified>k__BackingField", {}).get("_id")
                    sp_ref = e.get("_sprite")
                    pid = sp_ref.get("m_PathID") if isinstance(sp_ref, dict) else 0
                    if eid and pid and pid in sprites_by_pid:
                        sp = sprites_by_pid[pid]
                        larger = sprites_by_name.get(sp[0].lower())
                        if larger and larger[1] * larger[2] > sp[1] * sp[2]:
                            sp = larger
                        item_to_sprite[eid.lower()] = sp
        except Exception:
            continue

for t in targets:
    group_dir = os.path.join(out_dir, t["group"])
    os.makedirs(group_dir, exist_ok=True)
    candidates = []
    for k in t["keys"]:
        candidates.append(k.lower())
        candidates.append(to_snake(k))
    sp = None
    for c in candidates:
        sp = item_to_sprite.get(c) or sprites_by_name.get(c)
        if sp:
            break
    if not sp:
        continue
    try:
        img = sp[3].read().image
        if img is not None:
            img.save(os.path.join(group_dir, f"{t['id']}.png"))
    except Exception:
        continue
`;

  try {
    await execFileAsync(pythonBin, ["-c", pyScript, gameDir, specPath, outDir], {
      timeout: 180_000,
    });
    for (const t of targets) {
      const pngPath = path.join(outDir, t.group, `${t.id}.png`);
      if (await fileExistsNonEmpty(pngPath)) {
        extracted.set(`${t.group}/${t.id}`, await fs.readFile(pngPath));
      }
    }
  } catch (err) {
    console.warn(`[sync-icons] UnityPy extraction warning: ${(err as Error).message}`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }

  return extracted;
}

export async function syncIconsBatch(
  targets: IconExtractTarget[],
  options: { force?: boolean } = {}
): Promise<Map<string, string>> {
  const force =
    options.force ??
    (process.env.FORCE_ICONS === "1" || process.argv.includes("--force"));

  const available = new Map<string, string>();
  const needed: IconExtractTarget[] = [];

  for (const target of targets) {
    const mapKey = `${target.group}/${target.id}`;
    const publicPath = `/icons/${target.group}/${target.id}.webp`;
    const destPath = path.join(ICONS_ROOT_DIR, target.group, `${target.id}.webp`);
    if (!force && (await fileExistsNonEmpty(destPath))) {
      available.set(mapKey, publicPath);
    } else {
      needed.push(target);
    }
  }

  const groupStats = new Map<
    IconGroup,
    { total: number; cached: number; unity: number; wiki: number }
  >();
  const ensureStat = (group: IconGroup) => {
    let s = groupStats.get(group);
    if (!s) {
      s = { total: 0, cached: 0, unity: 0, wiki: 0 };
      groupStats.set(group, s);
    }
    return s;
  };
  for (const t of targets) {
    const s = ensureStat(t.group);
    s.total += 1;
    if (available.has(`${t.group}/${t.id}`)) {
      s.cached += 1;
    }
  }

  const stillMissing: IconExtractTarget[] = [];
  if (needed.length > 0) {
    const unityBuffers = await extractFromUnity(needed);
    for (const target of needed) {
      const mapKey = `${target.group}/${target.id}`;
      const buf = unityBuffers.get(mapKey);
      if (!buf) {
        stillMissing.push(target);
        continue;
      }
      const destPath = path.join(ICONS_ROOT_DIR, target.group, `${target.id}.webp`);
      if (
        await saveOptimizedWebp(buf, destPath, {
          maxSide: target.maxSide,
          lossless: target.lossless,
          quality: target.quality,
        })
      ) {
        available.set(mapKey, `/icons/${target.group}/${target.id}.webp`);
        ensureStat(target.group).unity += 1;
      } else {
        stillMissing.push(target);
      }
    }
  }

  const wikiTargets = stillMissing.filter((t) => t.allowWikiFallback !== false);
  await runWithConcurrency(wikiTargets, CONCURRENCY, async (target) => {
    const pngBuffer = await fetchWikiIconBuffer(target.keys);
    if (!pngBuffer) return;
    const destPath = path.join(ICONS_ROOT_DIR, target.group, `${target.id}.webp`);
    if (
      await saveOptimizedWebp(pngBuffer, destPath, {
        maxSide: target.maxSide,
        lossless: target.lossless,
        quality: target.quality,
      })
    ) {
      available.set(`${target.group}/${target.id}`, `/icons/${target.group}/${target.id}.webp`);
      ensureStat(target.group).wiki += 1;
    }
  });

  for (const [group, st] of groupStats.entries()) {
    const ready = st.cached + st.unity + st.wiki;
    console.log(
      `[sync-icons:${group}] Ready ${ready}/${st.total} (cached=${st.cached}, unity=${st.unity}, wiki=${st.wiki}, missing=${st.total - ready})`
    );
  }

  return available;
}

/**
 * Downloads/extracts and optimizes shipment node icons into `apps/web/public/icons/shipments/<id>.webp`.
 * Returns a map of `shipmentId -> "/icons/shipments/<id>.webp"` for all icons present on disk.
 */
export async function syncShipmentIcons(
  targets: ShipmentIconTarget[],
  options: { force?: boolean } = {}
): Promise<Map<string, string>> {
  const batchTargets: IconExtractTarget[] = targets.map((t) => ({
    group: "shipments",
    id: t.id,
    keys: [...new Set([t.item, t.id].filter((k): k is string => Boolean(k)))],
    maxSide: 256,
    lossless: true,
    allowWikiFallback: true,
  }));

  const map = await syncIconsBatch(batchTargets, options);
  const result = new Map<string, string>();
  for (const t of targets) {
    const url = map.get(`shipments/${t.id}`);
    if (url) result.set(t.id, url);
  }
  return result;
}

async function readJsonSafe<T>(relPath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(path.join(DATA_DIR, relPath), "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function syncAllGameIcons(
  options: {
    force?: boolean;
    updateJsonFiles?: boolean;
    shipmentTargets?: ShipmentIconTarget[];
  } = {}
): Promise<Map<string, string>> {
  const shipments = await readJsonSafe<Array<ShipmentIconTarget & Record<string, unknown>>>(
    "shipments.json",
    []
  );
  const weapons = await readJsonSafe<Array<{ id: string } & Record<string, unknown>>>(
    "weapons.json",
    []
  );
  const heists = await readJsonSafe<
    Array<{
      id: string;
      required_tools?: Array<{ item_id: string } & Record<string, unknown>>;
    } & Record<string, unknown>>
  >("heists.json", []);
  const barters = await readJsonSafe<
    Array<{
      output_item_id: string;
      ingredients?: Array<{ item_id: string }>;
    }>
  >("barters.json", []);
  const items = await readJsonSafe<Array<{ id: string }>>("items.json", []);

  const targets: IconExtractTarget[] = [];

  // 1. Shipments (172 nodes)
  const shipmentItemById = new Map(
    (options.shipmentTargets ?? []).map((t) => [t.id, t.item])
  );
  for (const n of shipments) {
    const itemKey =
      shipmentItemById.get(n.id) ?? (typeof n.item === "string" ? n.item : undefined);
    targets.push({
      group: "shipments",
      id: n.id,
      keys: [...new Set([itemKey, n.id].filter((k): k is string => Boolean(k)))],
      maxSide: 256,
      lossless: true,
      allowWikiFallback: true,
    });
  }

  // 2. Weapons (46 silhouettes)
  for (const w of weapons) {
    targets.push({
      group: "weapons",
      id: w.id,
      keys: buildWeaponCandidateKeys(w.id),
      maxSide: 460,
      lossless: true,
      allowWikiFallback: true,
    });
  }

  // 3. Items (heist tools + barters + stash keys + data/items.json)
  const essentialItemIds = new Set<string>(Object.keys(STASH_ITEM_ALIASES));
  for (const h of heists) {
    for (const tool of h.required_tools ?? []) {
      if (tool.item_id) essentialItemIds.add(tool.item_id);
    }
  }
  for (const b of barters) {
    if (b.output_item_id) essentialItemIds.add(b.output_item_id);
    for (const ing of b.ingredients ?? []) {
      if (ing.item_id) essentialItemIds.add(ing.item_id);
    }
  }

  const seenItemIds = new Set<string>();
  for (const itemId of essentialItemIds) {
    seenItemIds.add(itemId);
    targets.push({
      group: "items",
      id: itemId,
      keys: buildItemCandidateKeys(itemId),
      maxSide: 256,
      lossless: true,
      allowWikiFallback: true,
    });
  }
  for (const item of items) {
    if (!item.id || seenItemIds.has(item.id)) continue;
    seenItemIds.add(item.id);
    targets.push({
      group: "items",
      id: item.id,
      keys: buildItemCandidateKeys(item.id),
      maxSide: 256,
      lossless: true,
      allowWikiFallback: false,
    });
  }

  // 4. Buildings (17 settlement/realm icons)
  for (const spriteName of BUILDING_SPRITE_NAMES) {
    targets.push({
      group: "buildings",
      id: spriteName,
      keys: [spriteName],
      maxSide: 256,
      lossless: true,
      allowWikiFallback: false,
    });
  }

  // 5. UI icons & large illustrations
  for (const spriteName of UI_SMALL_SPRITE_NAMES) {
    targets.push({
      group: "ui",
      id: spriteName,
      keys: [spriteName],
      maxSide: 256,
      lossless: true,
      allowWikiFallback: false,
    });
  }
  for (const spriteName of UI_ILLUSTRATION_SPRITE_NAMES) {
    targets.push({
      group: "ui",
      id: spriteName,
      keys: [spriteName],
      maxSide: 960,
      lossless: false,
      quality: 88,
      allowWikiFallback: false,
    });
  }

  const iconMap = await syncIconsBatch(targets, options);

  if (options.updateJsonFiles !== false) {
    if (shipments.length > 0) {
      const updatedShipments = shipments.map((node) => {
        const iconPath = iconMap.get(`shipments/${node.id}`);
        if (iconPath) return { ...node, icon: iconPath };
        const copy = { ...node };
        delete copy.icon;
        return copy;
      });
      await fs.writeFile(
        path.join(DATA_DIR, "shipments.json"),
        JSON.stringify(updatedShipments, null, 2)
      );
    }

    if (weapons.length > 0) {
      const updatedWeapons = weapons.map((weapon) => {
        const iconPath = iconMap.get(`weapons/${weapon.id}`);
        if (iconPath) return { ...weapon, icon: iconPath };
        const copy = { ...weapon };
        delete copy.icon;
        return copy;
      });
      await fs.writeFile(
        path.join(DATA_DIR, "weapons.json"),
        JSON.stringify(updatedWeapons, null, 2)
      );
    }

    if (heists.length > 0) {
      const updatedHeists = heists.map((heist) => ({
        ...heist,
        required_tools: (heist.required_tools ?? []).map((tool) => {
          const iconPath = iconMap.get(`items/${tool.item_id}`);
          if (iconPath) return { ...tool, icon: iconPath };
          const copy = { ...tool };
          delete copy.icon;
          return copy;
        }),
      }));
      await fs.writeFile(
        path.join(DATA_DIR, "heists.json"),
        JSON.stringify(updatedHeists, null, 2)
      );
    }
  }

  return iconMap;
}

async function runStandalone() {
  await syncAllGameIcons({ updateJsonFiles: true });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  runStandalone().catch((err) => {
    console.error("[sync-icons] Fatal:", err);
    process.exit(1);
  });
}
