import path from "node:path";

export const ROOT = process.cwd();
export const RAW_DIR = path.join(ROOT, "raw");
export const DATA_DIR = path.join(ROOT, "data");
export const MAPS_DATA_DIR = path.join(DATA_DIR, "maps");

export interface MetaForgeItemsResp {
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

export interface MetaForgeHeistsResp {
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

export interface MetaForgeShipmentsResp {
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

export interface WikiCityData {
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

export interface WikiSubmapJson {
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

export interface WikiWorldGeometry {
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
