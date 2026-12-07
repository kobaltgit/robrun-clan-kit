export const STASH_ICON_KEYS = new Set([
  "decoder_green",
  "decoder_purple",
  "decoder_gold",
  "fuse_regular",
  "fuse_gold",
  "fuse_red",
  "drill",
  "drill_1",
  "id_card",
  "idcard_key_1",
  "war_kit",
  "glass_cutter_1",
  "mini_drill_1",
  "auto_flipper_1",
  "usb_cracker_1",
  "code_tablet_1",
  "evidence_1",
  "action_camera_1_cumulative",
]);

/**
 * Resolves a weapon ID (e.g. `m249_m2`, `weapon_drm14_mk2`) to its local WebP icon path.
 */
export function resolveWeaponIcon(weaponId: string): string {
  const clean = weaponId.trim();
  return `/icons/weapons/${encodeURIComponent(clean)}.webp`;
}

/**
 * Resolves a heist/barter tool ID (e.g. `drill_1`, `vip_key_1`) to its local WebP icon path.
 */
export function resolveToolIcon(itemId: string): string {
  const clean = itemId.trim();
  if (!clean) return "/icons/items/drill_1.webp";
  return `/icons/items/${encodeURIComponent(clean)}.webp`;
}

/**
 * Resolves either an exact stash `itemKey` (`decoder_green`, `fuse_red`, `war_kit`, ...)
 * or a free-text RU/EN stash request item name to `/icons/items/<key>.webp`, or `null` when unknown.
 */
export function resolveStashItemIcon(itemKeyOrName: string): string | null {
  const raw = itemKeyOrName.trim();
  if (!raw) return null;

  const normalizedKey = raw.toLowerCase();
  if (STASH_ICON_KEYS.has(normalizedKey)) {
    return `/icons/items/${normalizedKey}.webp`;
  }

  // Direct key patterns for heist tools (vip_key_*, room_key_*, safe_key_*, idcard_key_*)
  if (/^(vip_key|room_key|safe_key|idcard_key)_\d+$/i.test(normalizedKey)) {
    return `/icons/items/${normalizedKey}.webp`;
  }

  // Free-text matching for clan stash requests (RU / EN)
  if (normalizedKey.includes("фьюз") || normalizedKey.includes("fuse") || normalizedKey.includes("предохран")) {
    if (normalizedKey.includes("красн") || normalizedKey.includes("red") || normalizedKey.includes("+20")) {
      return "/icons/items/fuse_red.webp";
    }
    if (normalizedKey.includes("золот") || normalizedKey.includes("gold")) {
      return "/icons/items/fuse_gold.webp";
    }
    return "/icons/items/fuse_regular.webp";
  }

  if (normalizedKey.includes("декодер") || normalizedKey.includes("decoder")) {
    if (normalizedKey.includes("золот") || normalizedKey.includes("gold")) {
      return "/icons/items/decoder_gold.webp";
    }
    if (normalizedKey.includes("фиолет") || normalizedKey.includes("purple")) {
      return "/icons/items/decoder_purple.webp";
    }
    return "/icons/items/decoder_green.webp";
  }

  if (
    normalizedKey.includes("мини-бур") ||
    normalizedKey.includes("мини бур") ||
    normalizedKey.includes("mini drill") ||
    normalizedKey.includes("mini-drill")
  ) {
    return "/icons/items/mini_drill_1.webp";
  }
  if (normalizedKey.includes("бур") || normalizedKey.includes("drill")) {
    return "/icons/items/drill.webp";
  }
  if (
    normalizedKey.includes("стеклорез") ||
    normalizedKey.includes("glass cutter") ||
    normalizedKey.includes("glass-cutter")
  ) {
    return "/icons/items/glass_cutter_1.webp";
  }
  if (
    normalizedKey.includes("флиппер") ||
    normalizedKey.includes("flipper") ||
    normalizedKey.includes("джеммер") ||
    normalizedKey.includes("jammer")
  ) {
    return "/icons/items/auto_flipper_1.webp";
  }
  if (
    normalizedKey.includes("ключ-карт") ||
    normalizedKey.includes("ключ карт") ||
    normalizedKey.includes("keycard") ||
    normalizedKey.includes("key card")
  ) {
    return "/icons/items/vip_key_1.webp";
  }
  if (
    normalizedKey.includes("id-карт") ||
    normalizedKey.includes("id карт") ||
    normalizedKey.includes("id card")
  ) {
    return "/icons/items/id_card.webp";
  }
  if (normalizedKey.includes("ключ от комнат") || normalizedKey.includes("room key")) {
    return "/icons/items/room_key_1.webp";
  }
  if (normalizedKey.includes("ключ от сейф") || normalizedKey.includes("safe key")) {
    return "/icons/items/safe_key_1.webp";
  }
  if (
    normalizedKey.includes("боекомп") ||
    normalizedKey.includes("брон") ||
    normalizedKey.includes("war kit") ||
    normalizedKey.includes("combat kit")
  ) {
    return "/icons/items/war_kit.webp";
  }
  if (normalizedKey.includes("usb") || normalizedKey.includes("взломщик")) {
    return "/icons/items/usb_cracker_1.webp";
  }
  if (normalizedKey.includes("планшет") || normalizedKey.includes("tablet")) {
    return "/icons/items/code_tablet_1.webp";
  }
  if (normalizedKey.includes("камер") || normalizedKey.includes("camera")) {
    return "/icons/items/action_camera_1_cumulative.webp";
  }
  if (normalizedKey.includes("улик") || normalizedKey.includes("evidence")) {
    return "/icons/items/evidence_1.webp";
  }

  return null;
}

/**
 * Resolves a Settlement special hex title, type, or legacy icon filename to its 4K realm building icon.
 */
export function resolveSettlementBuildingIcon(titleOrIcon: string): string | null {
  const s = titleOrIcon.trim().toLowerCase();
  if (!s) return null;

  if (s.includes("reservoir") || s.includes("водохранил") || s.includes("water")) {
    return "/icons/buildings/WaterTower_IconRealm.webp";
  }
  if (s.includes("arms") || s.includes("оружей") || s.includes("weapon-discount")) {
    return "/icons/buildings/ArmsFactory_IconRealm.webp";
  }
  if (s.includes("gear") || s.includes("снаряж") || s.includes("equipment-discount")) {
    return "/icons/buildings/EquipmentFactory_1_IconRealm.webp";
  }
  if (s.includes("bunker") || s.includes("бункер") || s.includes("defense-points")) {
    return "/icons/buildings/Bunker_IconRealm.webp";
  }
  if (s.includes("lab") || s.includes("лаборат")) {
    return "/icons/buildings/Laboratory_IconRealm.webp";
  }
  if (
    s.includes("black market") ||
    s.includes("чёрный рынок") ||
    s.includes("черный рынок") ||
    s.includes("cargo-exchange")
  ) {
    return "/icons/buildings/BlackMarket_IconRealm.webp";
  }
  if (
    s.includes("headquarters") ||
    s.includes("sector center") ||
    s.includes("штаб") ||
    s.includes("military")
  ) {
    return "/icons/buildings/MilitaryBase_IconRealm.webp";
  }
  if (s.includes("checkpoint") || s.includes("блокпост") || s.includes("block-station")) {
    return "/icons/buildings/Distributor_1_IconRealm.webp";
  }
  if (s.includes("farm") || s.includes("ферм")) {
    return "/icons/buildings/DrugFarm_IconRealm.webp";
  }
  if (s.includes("washing") || s.includes("отмыв")) {
    return "/icons/buildings/WashingUp_IconRealm.webp";
  }

  return null;
}

/**
 * Resolves a heist target slug/ID to its corresponding in-game location illustration.
 */
export function resolveHeistIllustration(heistId: string): string {
  const id = heistId.trim().toLowerCase();
  if (id.includes("bank")) return "/icons/ui/Bank.webp";
  if (id.includes("hotel")) return "/icons/ui/Hotel.webp";
  if (id.includes("gallery") || id.includes("museum")) return "/icons/ui/Museum.webp";
  if (id === "cottage-no-3") return "/icons/ui/MakingDrugs.webp";
  if (id.includes("police")) return "/icons/ui/Robbery_Chase.webp";
  return "/icons/ui/Robbery.webp";
}

/**
 * Resolves an operation card (`heist` | `bizwar` | `convoy`) and optional target ID to an illustration.
 */
export function resolveOperationIllustration(
  type: "heist" | "bizwar" | "convoy" | string,
  targetId?: string | null
): string {
  if (type === "convoy") return "/icons/ui/CarTheft.webp";
  if (type === "bizwar") return "/icons/ui/BgScreenVendor.webp";
  if (targetId) return resolveHeistIllustration(targetId);
  return "/icons/ui/Robbery.webp";
}
