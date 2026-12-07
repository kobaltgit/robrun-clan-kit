import type L from "leaflet";

export type MapId = "looty_bay" | "settlements" | "sales_center" | "lennys_motel" | "prison";

export interface ClanMarkerRow {
  id: number;
  mapId: MapId;
  x: number;
  y: number;
  category: string;
  title: string;
  description: string | null;
  persistence: "seasonal" | "permanent";
  approvedUseful: boolean;
  createdByUserId: number | null;
  authorName: string | null;
}

export interface HexOwnershipRow {
  hexId: string;
  districtId: string;
  ownerType: "clan" | "enemy" | "ally" | "target";
  taxRatePct: number;
  notes?: string | null;
}

export interface SettlementHexNode {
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
}

export interface MapSpaceSpec {
  width: number;
  height: number;
  divisor: number;
  bounds: L.LatLngBoundsExpression;
  background: string;
}

export const MARKER_COLORS: Record<string, string> = {
  enemy_base: "#ef4444",
  clan_base: "#22c55e",
  ambush: "#f97316",
  sniper: "#a855f7",
  loot: "#f59e0b",
  convoy: "#34acb2",
  note: "#94a3b8",
};

export function getMapSpaceSpec(
  activeMap: MapId,
  lootyMode: "svg" | "satellite",
  baseData: Record<string, unknown> | null,
  settlementSubView: "world" | "layout",
  layoutWidth = 1174,
  layoutHeight = 1174
): MapSpaceSpec {
  let width = 4096;
  let height = 4096;
  let background = "#0b0e14";

  if (activeMap === "looty_bay") {
    width = 4096;
    height = 4096;
    background = lootyMode === "svg" ? "#34acb2" : "#1f3f4a";
  } else if (activeMap === "settlements") {
    if (settlementSubView === "layout") {
      width = layoutWidth;
      height = layoutHeight;
      background = "#c09460";
    } else {
      width = Number(baseData?.sourceWidth || 2048);
      height = Number(baseData?.sourceHeight || 2048);
      background = "#2c4b35";
    }
  } else if (activeMap === "sales_center") {
    width = Number(baseData?.width || 1174);
    height = Number(baseData?.height || 1174);
    background = "#c09460";
  } else if (activeMap === "lennys_motel") {
    width = Number(baseData?.width || 404);
    height = Number(baseData?.height || 404);
    background = "#c09460";
  } else if (activeMap === "prison") {
    width = Number(baseData?.width || 964.9702);
    height = Number(baseData?.height || 593.6642);
    background = "#c09460";
  }

  const divisor = width / 256;
  const heightUnits = height / divisor;
  return {
    width,
    height,
    divisor,
    bounds: [
      [-heightUnits, 0],
      [0, 256],
    ],
    background,
  };
}

export function toLatLng(x: number, y: number, divisor: number): [number, number] {
  return [-y / divisor, x / divisor];
}

export function escapeHtml(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function getLootyPoiColor(group?: string, kind?: string): string {
  if (group === "sell") return "#22c55e";
  if (kind === "helicopter_terminal") return "#10b981";
  if (group === "services" || kind === "exit") return "#38bdf8";
  if (group === "shops" || group === "other") return "#c084fc";
  if (group === "heists") return "#f59e0b";
  if (kind?.includes("alarm") || kind?.includes("door") || kind?.includes("camera")) return "#ef4444";
  return "#94a3b8";
}

export function getSubmapPointStyle(typeRaw: string): { fill: string; text: string; shortTag: string } {
  const t = typeRaw.toLowerCase();
  if (t.includes("ангар") || t.includes("hangar") || t.includes("мотел") || t.includes("motel")) {
    return { fill: "#f59e0b", text: "#0b0e14", shortTag: "HQ" };
  }
  if (t.includes("вертол") || t.includes("helicopter")) {
    return { fill: "#10b981", text: "#052e16", shortTag: "HELI" };
  }
  if (t.includes("сервис") || t.includes("service")) return { fill: "#22c55e", text: "#052e16", shortTag: "$" };
  if (t.includes("участ") || t.includes("plot")) return { fill: "#1e293b", text: "#f8fafc", shortTag: "H" };
  if (t.includes("выезд") || t.includes("exit")) return { fill: "#a3e635", text: "#0b0e14", shortTag: "EX" };
  if (t.includes("трансп") || t.includes("vehicle") || t.includes("transport")) {
    return { fill: "#38bdf8", text: "#082f49", shortTag: "P" };
  }
  if (t.includes("npc")) return { fill: "#2dd4bf", text: "#042f2e", shortTag: "NPC" };
  if (t.includes("клад") || t.includes("treasure")) return { fill: "#eab308", text: "#0b0e14", shortTag: "★" };
  if (t.includes("объект") || t.includes("point") || t.includes("poi")) {
    return { fill: "#818cf8", text: "#0b0e14", shortTag: "POI" };
  }
  if (t.includes("лут") || t.includes("loot")) return { fill: "#fb923c", text: "#0b0e14", shortTag: "L" };
  return { fill: "#94a3b8", text: "#0b0e14", shortTag: "•" };
}

export function getSpecialHexShortBadge(hx: SettlementHexNode, isRu: boolean): { color: string; short: string } {
  const icon = (hx.icon || "").toLowerCase();
  const title = `${hx.title_ru || ""} ${hx.title_en || ""} ${hx.type || ""}`.toLowerCase();
  if (
    title.includes("headquarters") ||
    title.includes("sector center") ||
    title.includes("штаб") ||
    title.includes("hq") ||
    icon.includes("headquarters") ||
    icon.includes("hangar")
  ) {
    return { color: "#f59e0b", short: isRu ? "ШТАБ" : "HQ" };
  }
  if (title.includes("checkpoint") || title.includes("блокпост") || icon.includes("block-station")) {
    return { color: "#14b8a6", short: isRu ? "БЛОК" : "CHK" };
  }
  if (title.includes("arms") || title.includes("оружей")) return { color: "#ef4444", short: isRu ? "ОРУЖ" : "ARMS" };
  if (title.includes("gear") || title.includes("снаряж")) return { color: "#3b82f6", short: isRu ? "СНАР" : "GEAR" };
  if (title.includes("lab") || title.includes("лаборат")) return { color: "#a855f7", short: isRu ? "ЛАБ" : "LAB" };
  if (title.includes("bunker") || title.includes("бункер")) return { color: "#f97316", short: isRu ? "БУНК" : "BNK" };
  if (title.includes("reservoir") || title.includes("водо")) return { color: "#06b6d4", short: isRu ? "ВОД" : "RES" };
  if (title.includes("black market") || title.includes("черный") || title.includes("чёрный")) return { color: "#ec4899", short: "BM" };
  return { color: "#eab308", short: isRu ? "БОН" : "BON" };
}
