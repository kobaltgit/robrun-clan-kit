export const CLAN_RANKS = ["leader", "officer", "fighter", "recruit"] as const;
export type ClanRank = (typeof CLAN_RANKS)[number];

const RANK_WEIGHT: Record<ClanRank, number> = {
  leader: 4,
  officer: 3,
  fighter: 2,
  recruit: 1,
};

export function hasAtLeastRank(userRank: ClanRank, required: ClanRank): boolean {
  return RANK_WEIGHT[userRank] >= RANK_WEIGHT[required];
}

export function canManageSetup(rank: ClanRank): boolean {
  return rank === "leader";
}

export function canTriggerWipe(rank: ClanRank): boolean {
  return rank === "leader";
}

export function canManageOperations(rank: ClanRank): boolean {
  return hasAtLeastRank(rank, "officer");
}

export function canManageTreasury(rank: ClanRank): boolean {
  return hasAtLeastRank(rank, "officer");
}

export function canManageTerritory(rank: ClanRank): boolean {
  return hasAtLeastRank(rank, "officer");
}

export function canKickMembers(rank: ClanRank): boolean {
  return hasAtLeastRank(rank, "officer");
}

export function canApproveMarkers(rank: ClanRank): boolean {
  return hasAtLeastRank(rank, "officer");
}

export function canManageMemberTarget(
  actorRank: ClanRank,
  targetRank: ClanRank,
  isSelf = false
): boolean {
  if (isSelf) return false;
  if (actorRank === "leader") return true;
  if (actorRank === "officer") {
    return targetRank === "fighter" || targetRank === "recruit";
  }
  return false;
}

export function getAssignableRanks(actorRank: ClanRank): ClanRank[] {
  if (actorRank === "leader") return ["leader", "officer", "fighter", "recruit"];
  if (actorRank === "officer") return ["fighter", "recruit"];
  return [];
}

export function canAssignRank(actorRank: ClanRank, newRank: ClanRank): boolean {
  return getAssignableRanks(actorRank).includes(newRank);
}

export function canManagePermabans(actorRank: ClanRank): boolean {
  return actorRank === "leader";
}

/**
 * In ROB RUN, Recruits are blocked by the game from entering Clan Conflicts (Bizwars).
 */
export function isEligibleForBizwarInGame(rank: ClanRank): boolean {
  return hasAtLeastRank(rank, "fighter");
}

export interface RoleMappingConfig {
  leaderRoleId?: string | null;
  officerRoleId?: string | null;
  fighterRoleId?: string | null;
  recruitRoleId?: string | null;
}

export function resolveRankFromDiscordRoles(
  memberRoleIds: readonly string[],
  mapping: RoleMappingConfig,
  isGuildOwner = false
): ClanRank | null {
  if (isGuildOwner) return "leader";
  const set = new Set(memberRoleIds);
  if (mapping.leaderRoleId && set.has(mapping.leaderRoleId)) return "leader";
  if (mapping.officerRoleId && set.has(mapping.officerRoleId)) return "officer";
  if (mapping.fighterRoleId && set.has(mapping.fighterRoleId)) return "fighter";
  if (mapping.recruitRoleId && set.has(mapping.recruitRoleId)) return "recruit";
  return null;
}

export type ChannelAccessTier = "public_apply" | "clan" | "staff" | "voice";

export function getRoleIdForRank(rank: ClanRank, mapping: RoleMappingConfig): string | null {
  if (rank === "leader") return mapping.leaderRoleId ?? null;
  if (rank === "officer") return mapping.officerRoleId ?? null;
  if (rank === "fighter") return mapping.fighterRoleId ?? null;
  return mapping.recruitRoleId ?? null;
}

export function getAllMappedRoleIds(mapping: RoleMappingConfig): string[] {
  const seen = new Set<string>();
  for (const rank of CLAN_RANKS) {
    const id = getRoleIdForRank(rank, mapping);
    if (id) seen.add(id);
  }
  return Array.from(seen);
}

export function resolveChannelRoleAccess(
  tier: ChannelAccessTier,
  mapping: RoleMappingConfig
): Array<{ roleId: string; mode: "allow" | "deny" }> {
  const result: Array<{ roleId: string; mode: "allow" | "deny" }> = [];
  const seen = new Set<string>();

  // Priority order from CLAN_RANKS: leader > officer > fighter > recruit
  for (const rank of CLAN_RANKS) {
    const roleId = getRoleIdForRank(rank, mapping);
    if (!roleId || seen.has(roleId)) continue;
    seen.add(roleId);

    let mode: "allow" | "deny";
    if (tier === "public_apply") {
      mode = "deny";
    } else if (tier === "staff") {
      mode = rank === "leader" || rank === "officer" ? "allow" : "deny";
    } else {
      mode = "allow";
    }

    result.push({ roleId, mode });
  }

  return result;
}
