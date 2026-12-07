import type { GameWeapon } from "../schemas.js";

export interface WeaponTtkResult {
  id: string;
  name_ru: string;
  name_en: string;
  targetEffectiveHp: number;
  shotsToKillBody: number;
  shotsToKillHead: number;
  ttkBodyMs: number;
  ttkHeadMs: number;
  requiresReloadBody: boolean;
  dps: number;
  fullDamageRangeM: number;
  icon?: string;
}

/**
 * Calculates Time-To-Kill (body and headshot) against target effective HP (e.g. 100 base + armor).
 */
export function calculateWeaponTtk(
  weapon: GameWeapon,
  targetEffectiveHp = 100
): WeaponTtkResult {
  const hp = Math.max(1, targetEffectiveHp);
  const bodyDmg = Math.max(1, weapon.damage);
  const headDmg = Math.max(1, weapon.headshot_damage);

  const shotsToKillBody = Math.ceil(hp / bodyDmg);
  const shotsToKillHead = Math.ceil(hp / headDmg);

  const msPerShot = 60_000 / Math.max(1, weapon.rounds_per_minute);
  const ttkBodyMs = Math.round(Math.max(0, shotsToKillBody - 1) * msPerShot);
  const ttkHeadMs = Math.round(Math.max(0, shotsToKillHead - 1) * msPerShot);

  return {
    id: weapon.id,
    name_ru: weapon.name_ru,
    name_en: weapon.name_en,
    targetEffectiveHp: hp,
    shotsToKillBody,
    shotsToKillHead,
    ttkBodyMs,
    ttkHeadMs,
    requiresReloadBody: shotsToKillBody > weapon.magazine,
    dps: weapon.damage_per_second,
    fullDamageRangeM: weapon.full_damage_range_m,
    ...(weapon.icon ? { icon: weapon.icon } : {}),
  };
}
