export interface ShipmentBranchMeta {
  id: string;
  name_ru: string;
  name_en: string;
  accent: string;
  position: "top" | "bottom";
}

export const SHIPMENT_BRANCHES: readonly ShipmentBranchMeta[] = [
  {
    id: "custom_node_documents",
    name_ru: "Документы",
    name_en: "Documents",
    accent: "#38bdf8",
    position: "top",
  },
  {
    id: "custom_node_houses",
    name_ru: "Дома",
    name_en: "Houses",
    accent: "#22c55e",
    position: "top",
  },
  {
    id: "custom_node_furniture",
    name_ru: "Мебель",
    name_en: "Furniture",
    accent: "#f59e0b",
    position: "top",
  },
  {
    id: "custom_node_farm",
    name_ru: "Ферма",
    name_en: "Farm",
    accent: "#84cc16",
    position: "top",
  },
  {
    id: "custom_node_gadjets",
    name_ru: "Гаджеты",
    name_en: "Gadgets",
    accent: "#34acb2",
    position: "top",
  },
  {
    id: "custom_node_cars",
    name_ru: "Машины",
    name_en: "Vehicles",
    accent: "#fb7185",
    position: "bottom",
  },
  {
    id: "custom_node_ammo",
    name_ru: "Оружие и патроны",
    name_en: "Weapons & Ammo",
    accent: "#f97316",
    position: "bottom",
  },
  {
    id: "custom_node_gears",
    name_ru: "Снаряжение",
    name_en: "Gear",
    accent: "#a78bfa",
    position: "bottom",
  },
] as const;

const BRANCH_BY_ID = new Map<string, ShipmentBranchMeta>(
  SHIPMENT_BRANCHES.map((branch) => [branch.id, branch])
);

export function getShipmentBranch(category: string): ShipmentBranchMeta | undefined {
  return BRANCH_BY_ID.get(category);
}

export interface ShipmentGraphNode {
  id: string;
  category?: string;
  unlock_cost_usd: number;
  years_required?: number;
  prerequisites: readonly string[];
}

export interface ShipmentChainCostSummary {
  chainIds: string[];
  missingIds: string[];
  totalCostUsd: number;
  remainingCostUsd: number;
  maxYearsRequired: number;
}

/**
 * Returns prerequisite chain IDs in topological order from roots to `targetId` (inclusive),
 * ignoring missing nodes and breaking cycles safely.
 */
export function getShipmentChainIds(
  nodes: readonly ShipmentGraphNode[],
  targetId: string
): string[] {
  const byId = new Map<string, ShipmentGraphNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }
  if (!byId.has(targetId)) {
    return [];
  }

  const ordered: string[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  function visit(id: string) {
    if (visited.has(id) || visiting.has(id)) return;
    const node = byId.get(id);
    if (!node) return;

    visiting.add(id);
    for (const prereqId of node.prerequisites) {
      visit(prereqId);
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(id);
  }

  visit(targetId);
  return ordered;
}

/**
 * Computes full and remaining unlock cost for the prerequisite chain leading to `targetId`.
 */
export function calculateShipmentChainCost(
  nodes: readonly ShipmentGraphNode[],
  targetId: string,
  unlockedIds: Iterable<string>
): ShipmentChainCostSummary {
  const byId = new Map<string, ShipmentGraphNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }

  const unlockedSet = new Set<string>(unlockedIds);
  const chainIds = getShipmentChainIds(nodes, targetId);
  const missingIds: string[] = [];
  let totalCostUsd = 0;
  let remainingCostUsd = 0;
  let maxYearsRequired = 0;

  for (const id of chainIds) {
    const node = byId.get(id);
    if (!node) continue;
    const cost = Math.max(0, node.unlock_cost_usd || 0);
    const years = Math.max(0, node.years_required ?? 0);
    totalCostUsd += cost;
    if (years > maxYearsRequired) {
      maxYearsRequired = years;
    }
    if (!unlockedSet.has(id)) {
      missingIds.push(id);
      remainingCostUsd += cost;
    }
  }

  return {
    chainIds,
    missingIds,
    totalCostUsd,
    remainingCostUsd,
    maxYearsRequired,
  };
}

export type ShipmentStatTuple = readonly [string, string];

const SHIPMENT_STAT_LABELS_RU: Record<string, string> = {
  "Top speed": "Макс. скорость",
  Acceleration: "Ускорение",
  Handling: "Управляемость",
  "Inventory rows": "Строки багажника",
  "Row upgrade slots": "Слоты строк багажника",
  "Cargo slots": "Грузовые слоты",
  "Cargo upgrade slots": "Слоты груз. отсека",
  Affects: "Улучшает",
  "Extra trunk rows": "Доп. строки багажника",
  "Extra cargo slots": "Доп. грузовые слоты",
  "Top speed (config)": "Макс. скорость (баз.)",
  "Climb speed": "Набор высоты",
  "Descent speed": "Скорость снижения",
  Mass: "Масса",
  "Ceiling (soft / hard)": "Потолок высоты",
  "Points needed to fill": "Очков до заполнения",
  Damage: "Урон",
  Headshot: "Множитель в голову",
  "Rate of fire": "Скорострельность",
  Magazine: "Магазин",
  "Full damage range": "Дальность макс. урона",
  Reload: "Перезарядка",
  Aiming: "Прицеливание",
  Draw: "Доставание",
  "Reuse delay": "Задержка повтора",
  Use: "Применение",
  "After use": "Пауза после",
  "Fuse timer": "Таймер взрывателя",
  "Armor segments": "Сегменты брони",
  "Block rate": "Поглощение",
  Segments: "Сегменты",
  "Usable on the move": "Можно на ходу",
  "Interrupted by jumping": "Сбивается прыжком",
  Pockets: "Карманы",
  "Healing amount": "Лечение",
  "Effect period": "Интервал эффекта",
  "Effect ticks": "Тики эффекта",
  "Dirty cash limit": "Лимит грязных денег",
  "Laundering speedup slots": "Слоты ускорения отмыва",
  "Defense points": "Очки защиты",
  "Decoders to cancel it": "Декодеры для отмены",
  Slots: "Слоты",
  Speedup: "Ускорение",
  "Base slots": "Базовые слоты",
  "Speedup slots": "Слоты ускорения",
  "Extra space slots": "Слоты доп. места",
  Capacity: "Вместимость",
  "Hacking without a key": "Взлом без ключа",
  "Hacking time": "Время взлома",
  Protected: "Защищён",
  "Tick period": "Период цикла",
  "Collecting the result": "Сбор результата",
  "Cycle length": "Длительность цикла",
  Cycles: "Циклов",
  "Max damage": "Макс. урон",
  DPS: "Урон в секунду (DPS)",
};

const AFFECTS_VALUES_RU: Record<string, string> = {
  Handling: "Управляемость",
  "Top speed": "Макс. скорость",
  Acceleration: "Ускорение",
};

function formatStatValueRu(key: string, rawValue: string): string {
  const val = rawValue.trim();
  if (val === "Yes") return "Да";
  if (val === "No") return "Нет";
  if (key === "Affects") return AFFECTS_VALUES_RU[val] ?? val;
  if (key === "Dirty cash limit" && /^\d[\d,]*$/.test(val)) return `$${val}`;
  if (key === "Full damage range" && /^\d+(\.\d+)?$/.test(val)) return `${val} м`;
  if (key === "Mass" && /^\d+(\.\d+)?$/.test(val)) return `${val} кг`;

  return val
    .replace(/\brounds\/min\b/g, "выстр/мин")
    .replace(/\brounds\b/g, "патр.")
    .replace(/\bcells\b/g, "яч.")
    .replace(/\bLegendary\b/g, "Легенд.")
    .replace(/\bEpic\b/g, "Эпич.")
    .replace(/\bRare\b/g, "Редк.")
    .replace(/\bUncommon\b/g, "Необыч.")
    .replace(/(\d)\s+s\b/g, "$1 с");
}

/**
 * Formats a shipment item stat tuple into localized label and value strings.
 */
export function formatShipmentStat(
  key: string,
  value: string,
  lang: "ru" | "en"
): { label: string; value: string } {
  if (lang === "en") {
    const enValue =
      key === "Dirty cash limit" && /^\d[\d,]*$/.test(value.trim())
        ? `$${value.trim()}`
        : key === "Full damage range" && /^\d+(\.\d+)?$/.test(value.trim())
          ? `${value.trim()} m`
          : value.trim();
    return { label: key, value: enValue };
  }
  return {
    label: SHIPMENT_STAT_LABELS_RU[key] ?? key,
    value: formatStatValueRu(key, value),
  };
}

