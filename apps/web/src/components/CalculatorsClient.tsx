"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import {
  calculateBaseIncome,
  calculateLaundering,
  calculateLootSplit,
  calculatePreWipeJailYears,
  calculateSquadLoadout,
  calculateWeaponTtk,
  estimateRaidDecoders,
  evaluateHeavyCargo,
  resolveStashItemIcon,
  resolveWeaponIcon,
  type GameWeapon,
  type LaunderingPreset,
  type SupportedLang,
} from "@robrun/shared";
import { GameIcon } from "@/components/ui/GameIcon";

type CalcTab =
  | "raid"
  | "loot"
  | "launder"
  | "loadout"
  | "income"
  | "ttk"
  | "wipe"
  | "cargo";

function toNonNegNum(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function toPosNum(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

export function CalculatorsClient({
  lang,
  weapons,
}: {
  lang: SupportedLang;
  weapons: GameWeapon[];
}) {
  const isRu = lang === "ru";
  const [tab, setTab] = useState<CalcTab>("raid");

  // 1. Raid
  const [regDoors, setRegDoors] = useState(2);
  const [reinfDoors, setReinfDoors] = useState(1);
  const [safes, setSafes] = useState(1);
  const [panels, setPanels] = useState(1);
  const raidRes = estimateRaidDecoders({
    regularDoors: regDoors,
    reinforcedDoors: reinfDoors,
    safes,
    securityPanels: panels,
  });

  // 2. Loot split
  const [lootVal, setLootVal] = useState(200_000);
  const [notorietyPct, setNotorietyPct] = useState(10);
  const [taxPct, setTaxPct] = useState(20);
  const [squadCount, setSquadCount] = useState(4);
  const lootRes = calculateLootSplit({
    items: [{ name: "Loot", baseFenceMinUsd: lootVal, baseFenceMaxUsd: Math.round(lootVal * 1.25), qty: 1 }],
    notorietyBonusPct: notorietyPct,
    clanTaxPct: taxPct,
    participantCount: squadCount,
  });

  // 3. Launder
  const [dirtyCash, setDirtyCash] = useState(250_000);
  const [preset, setPreset] = useState<LaunderingPreset>("own_plot");
  const [customFee, setCustomFee] = useState(5);
  const [counterTier, setCounterTier] = useState<0 | 1 | 2 | 3>(1);
  const [districtBoost, setDistrictBoost] = useState(false);
  const launderRes = calculateLaundering({
    dirtyCashUsd: dirtyCash,
    preset,
    customFeePct: customFee,
    banknoteCounterTier: counterTier,
    districtControlBoost: districtBoost,
  });

  // 4. Loadout
  const [bwFormat, setBwFormat] = useState<"3v3" | "6v6" | "12v12">("6v6");
  const [reserves, setReserves] = useState(2);
  const [kitCost, setKitCost] = useState(45_000);
  const [kitsInStash, setKitsInStash] = useState(3);
  const loadoutRes = calculateSquadLoadout({
    format: bwFormat,
    reserveCount: reserves,
    kitLines: [
      { itemId: "kit", name: "Combat Kit", unitCostUsd: kitCost, qtyPerFighter: 1, stashAvailableQty: kitsInStash },
    ],
  });

  // 5. Base Income
  const [chemLab, setChemLab] = useState(15_000);
  const [growRoom, setGrowRoom] = useState(10_000);
  const [bizIncome, setBizIncome] = useState(35_000);
  const [taxIncome, setTaxIncome] = useState(5_000);
  const [upkeep, setUpkeep] = useState(4_000);
  const [upgradeCost, setUpgradeCost] = useState(150_000);
  const incomeRes = calculateBaseIncome({
    chemLabHourlyUsd: chemLab,
    growRoomHourlyUsd: growRoom,
    controlledBusinessesHourlyUsd: bizIncome,
    settlementTaxHourlyUsd: taxIncome,
    upkeepHourlyUsd: upkeep,
    upgradeCostUsd: upgradeCost,
  });

  // 6. Weapon TTK
  const [effectiveHp, setEffectiveHp] = useState(150);
  const ttkRows = weapons
    .map((w) => calculateWeaponTtk(w, effectiveHp))
    .sort((a, b) => a.ttkBodyMs - b.ttkBodyMs);

  // 7. Wipe Jail Time
  const [assetsUsd, setAssetsUsd] = useState(6_000_000);
  const [existingYears, setExistingYears] = useState(240);
  const wipeRes = calculatePreWipeJailYears({
    confiscatedAssetsAndCashUsd: assetsUsd,
    existingTotalYears: existingYears,
  });

  // 8. Heavy Cargo
  const [directSale, setDirectSale] = useState(45_000);
  const [plotBonus, setPlotBonus] = useState(15);
  const [workbenchAvg, setWorkbenchAvg] = useState(60_000);
  const [convoyRisk, setConvoyRisk] = useState(25);
  const cargoRes = evaluateHeavyCargo({
    directSaleUsd: directSale,
    salesCenterPlotBonusPct: plotBonus,
    workbenchAvgYieldUsd: workbenchAvg,
    workbenchCostUsd: 2_500,
    convoyRiskPct: convoyRisk,
  });

  const tabs: Array<{ id: CalcTab; ru: string; en: string }> = [
    { id: "raid", ru: "1. Рейд базы", en: "1. Base Raid" },
    { id: "loot", ru: "2. Скупщик / Делёжка", en: "2. Loot & Split" },
    { id: "launder", ru: "3. Отмыв казны", en: "3. Laundering" },
    { id: "loadout", ru: "4. Комплект Бизвара", en: "4. Bizwar Loadout" },
    { id: "income", ru: "5. Доход базы/бизнеса", en: "5. Base Income" },
    { id: "ttk", ru: "6. Оружие (TTK)", en: "6. Weapon TTK" },
    { id: "wipe", ru: "7. Срок до вайпа", en: "7. Pre-Wipe Jail" },
    { id: "cargo", ru: "8. Грузы (Сбыт/Верстак)", en: "8. Heavy Cargo" },
  ];

  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
        <Calculator className="h-6 w-6 text-hq-amber" />
        {isRu ? "Тактические калькуляторы (8 инструментов)" : "Tactical Calculators (8 Tools)"}
      </h1>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              tab === t.id
                ? "border-hq-amber bg-hq-amber/20 text-hq-amber"
                : "border-hq-border bg-hq-surface text-slate-300"
            }`}
          >
            {isRu ? t.ru : t.en}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-hq-border bg-hq-surface p-6">
        {tab === "raid" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <label className="block">
                <span>{isRu ? "Обычные двери" : "Regular Doors"}</span>
                <input type="number" min={0} value={regDoors} onChange={(e) => setRegDoors(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Укреплённые двери" : "Reinforced Doors"}</span>
                <input type="number" min={0} value={reinfDoors} onChange={(e) => setReinfDoors(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Сейфы" : "Safes"}</span>
                <input type="number" min={0} value={safes} onChange={(e) => setSafes(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Щитки / Панели" : "Security Panels"}</span>
                <input type="number" min={0} value={panels} onChange={(e) => setPanels(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
            </div>
            <div className="rounded-xl border border-hq-border bg-hq-card p-5 space-y-2.5 text-sm">
              <div className="flex items-center gap-2.5 font-bold text-hq-green">
                <GameIcon
                  src={resolveStashItemIcon("decoder_green")}
                  alt="Green Decoder"
                  size={24}
                />
                <span>Green Decoders: {raidRes.greenDecoders}</span>
              </div>
              <div className="flex items-center gap-2.5 font-bold text-purple-400">
                <GameIcon
                  src={resolveStashItemIcon("decoder_purple")}
                  alt="Purple Decoder"
                  size={24}
                />
                <span>Purple Decoders: {raidRes.purpleDecoders}</span>
              </div>
              <div className="flex items-center gap-2.5 font-bold text-hq-amber">
                <GameIcon
                  src={resolveStashItemIcon("decoder_gold")}
                  alt="Gold Decoder"
                  size={24}
                />
                <span>Gold Decoders: {raidRes.goldDecoders}</span>
              </div>
              <div className="pt-2 text-slate-300">
                {isRu ? "Ориентир по стоимости:" : "Est. Cost:"} ${raidRes.estimatedCashUsd.toLocaleString()}
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <GameIcon src={resolveStashItemIcon("usb_cracker_1")} alt="USB" size={20} framed={false} />
                  USB: {raidRes.barterHints.usbDrives}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <GameIcon src={resolveStashItemIcon("code_tablet_1")} alt="Code Tablets" size={20} framed={false} />
                  Code Tablets: {raidRes.barterHints.codeTablets}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <GameIcon src={resolveStashItemIcon("action_camera_1_cumulative")} alt="Action Cameras" size={20} framed={false} />
                  Action Cameras: {raidRes.barterHints.actionCameras}
                </span>
              </div>
            </div>
          </div>
        )}

        {tab === "loot" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <label className="block">
                <span>{isRu ? "Базовая сумма лута ($)" : "Base Loot Value ($)"}</span>
                <input type="number" min={0} value={lootVal} onChange={(e) => setLootVal(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Бонус Notoriety (%)" : "Notoriety Bonus (%)"}</span>
                <input type="number" min={0} value={notorietyPct} onChange={(e) => setNotorietyPct(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Налог в казну клана (%)" : "Clan Treasury Tax (%)"}</span>
                <input type="number" min={0} max={100} value={taxPct} onChange={(e) => setTaxPct(Math.min(100, toNonNegNum(e.target.value)))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Бойцов в отряде" : "Squad Size"}</span>
                <input type="number" min={1} value={squadCount} onChange={(e) => setSquadCount(toPosNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
            </div>
            <div className="rounded-xl border border-hq-border bg-hq-card p-5 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 pb-1">
                <GameIcon src="/icons/ui/Fence.webp" alt="Fence" size={32} />
                <GameIcon src="/icons/ui/Cargo_CashBag_01.webp" alt="Loot" size={32} />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {isRu ? "Расчёт скупщика" : "Fence Payout"}
                </span>
              </div>
              <div>{isRu ? "Грязными с бонусом:" : "Gross Dirty:"} ${lootRes.grossDirtyMinUsd.toLocaleString()} – ${lootRes.grossDirtyMaxUsd.toLocaleString()}</div>
              <div className="text-hq-amber">{isRu ? "Налог в казну:" : "Clan Tax:"} ${lootRes.clanTaxMinUsd.toLocaleString()} – ${lootRes.clanTaxMaxUsd.toLocaleString()}</div>
              <div className="text-hq-green font-bold">{isRu ? "Доля на бойца:" : "Per Member:"} ${lootRes.perMemberMinUsd.toLocaleString()} – ${lootRes.perMemberMaxUsd.toLocaleString()}</div>
            </div>
          </div>
        )}

        {tab === "launder" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <label className="block">
                <span>{isRu ? "Грязные наличные ($)" : "Dirty Cash ($)"}</span>
                <input type="number" min={0} value={dirtyCash} onChange={(e) => setDirtyCash(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <select value={preset} onChange={(e) => setPreset(e.target.value as LaunderingPreset)} className="w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white">
                <option value="own_plot">{isRu ? "Своя база (0% налога)" : "Own Plot (0% fee)"}</option>
                <option value="tenant_5pct">{isRu ? "Чужое поселение (5%)" : "Tenant Plot (5%)"}</option>
                <option value="custom">{isRu ? "Свой %" : "Custom %"}</option>
              </select>
              {preset === "custom" && (
                <input type="number" min={0} max={100} value={customFee} onChange={(e) => setCustomFee(Math.min(100, toNonNegNum(e.target.value)))} className="w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              )}
              <select value={counterTier} onChange={(e) => setCounterTier(Number(e.target.value) as 0 | 1 | 2 | 3)} className="w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white">
                <option value={0}>Banknote Counter Tier 0</option>
                <option value={1}>Banknote Counter Tier 1</option>
                <option value={2}>Banknote Counter Tier 2</option>
                <option value={3}>Banknote Counter Tier 3</option>
              </select>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={districtBoost} onChange={(e) => setDistrictBoost(e.target.checked)} />
                <span>{isRu ? "Бонус контроля района (+25% скорость)" : "District Control (+25% speed)"}</span>
              </label>
            </div>
            <div className="rounded-xl border border-hq-border bg-hq-card p-5 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 pb-1">
                <GameIcon src="/icons/buildings/WashingUp_IconRealm.webp" alt="Laundering" size={28} />
                <GameIcon src="/icons/ui/MoneyCard.webp" alt="Clean Cash" size={28} />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {isRu ? "Итог отмыва" : "Launder Output"}
                </span>
              </div>
              <div className="text-hq-green font-bold">{isRu ? "Выйдет чистыми:" : "Clean Output:"} ${launderRes.cleanOutputUsd.toLocaleString()}</div>
              <div>{isRu ? "Потеря на налоге:" : "Fee Lost:"} ${launderRes.feeLostUsd.toLocaleString()} ({launderRes.feePct}%)</div>
              <div>
                {isRu ? "Время отмыва:" : "Estimated Time:"} ~{launderRes.estimatedHours}{" "}
                {isRu ? "ч." : "h"} (${launderRes.hourlyThroughputUsd.toLocaleString()}
                {isRu ? "/ч" : "/h"})
              </div>
            </div>
          </div>
        )}

        {tab === "loadout" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <select value={bwFormat} onChange={(e) => setBwFormat(e.target.value as "3v3" | "6v6" | "12v12")} className="w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white">
                <option value="3v3">3v3</option>
                <option value="6v6">6v6</option>
                <option value="12v12">12v12</option>
              </select>
              <label className="block">
                <span>{isRu ? "Запасных бойцов" : "Reserves"}</span>
                <input type="number" min={0} value={reserves} onChange={(e) => setReserves(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Цена 1 боекомплекта ($)" : "Cost per Kit ($)"}</span>
                <input type="number" min={0} value={kitCost} onChange={(e) => setKitCost(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Уже есть в общаке (шт)" : "In Stash"}</span>
                <input type="number" min={0} value={kitsInStash} onChange={(e) => setKitsInStash(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
            </div>
            <div className="rounded-xl border border-hq-border bg-hq-card p-5 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 pb-1">
                <GameIcon src={resolveStashItemIcon("war_kit")} alt="Combat Kit" size={28} />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {isRu ? "Смета на боекомплект" : "Squad Kit Budget"}
                </span>
              </div>
              <div>{isRu ? "Всего бойцов:" : "Total Fighters:"} {loadoutRes.totalFighters}</div>
              <div>{isRu ? "Полный бюджет:" : "Total Budget:"} ${loadoutRes.totalBudgetUsd.toLocaleString()}</div>
              <div className="text-hq-amber font-bold">{isRu ? "Нужно докупить:" : "Net Purchase:"} ${loadoutRes.netPurchaseUsd.toLocaleString()}</div>
            </div>
          </div>
        )}

        {tab === "income" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="block"><span>Chem Lab ($/h)</span><input type="number" min={0} value={chemLab} onChange={(e) => setChemLab(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1 text-white" /></label>
              <label className="block"><span>Grow Room ($/h)</span><input type="number" min={0} value={growRoom} onChange={(e) => setGrowRoom(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1 text-white" /></label>
              <label className="block"><span>{isRu ? "Бизнесы ($/ч)" : "Businesses ($/h)"}</span><input type="number" min={0} value={bizIncome} onChange={(e) => setBizIncome(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1 text-white" /></label>
              <label className="block"><span>{isRu ? "Налоги ($/ч)" : "Taxes ($/h)"}</span><input type="number" min={0} value={taxIncome} onChange={(e) => setTaxIncome(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1 text-white" /></label>
              <label className="block"><span>{isRu ? "Содержание ($/ч)" : "Upkeep ($/h)"}</span><input type="number" min={0} value={upkeep} onChange={(e) => setUpkeep(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1 text-white" /></label>
              <label className="block"><span>{isRu ? "Цена апгрейда ($)" : "Upgrade Cost ($)"}</span><input type="number" min={0} value={upgradeCost} onChange={(e) => setUpgradeCost(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1 text-white" /></label>
            </div>
            <div className="rounded-xl border border-hq-border bg-hq-card p-5 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 pb-1">
                <GameIcon src="/icons/buildings/Laboratory_IconRealm.webp" alt="Laboratory" size={28} />
                <GameIcon src="/icons/buildings/DrugFarm_IconRealm.webp" alt="Grow Room" size={28} />
                <GameIcon src="/icons/buildings/Bunker_IconRealm.webp" alt="Base Defense" size={28} />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {isRu ? "Экономика базы" : "Base Economics"}
                </span>
              </div>
              <div className="text-hq-green font-bold">{isRu ? "Чистыми в час:" : "Net/Hour:"} ${incomeRes.netHourlyUsd.toLocaleString()}</div>
              <div>24h: ${incomeRes.daily24hNetUsd.toLocaleString()}</div>
              <div>7d: ${incomeRes.weekly7dNetUsd.toLocaleString()}</div>
              <div>{isRu ? "Окупаемость:" : "Payback:"} {incomeRes.paybackHours ?? "—"} h</div>
            </div>
          </div>
        )}

        {tab === "ttk" && (
          <div className="space-y-4">
            <label className="flex items-center gap-3 text-sm">
              <span>{isRu ? "Эффективное HP цели (с бронёй):" : "Target Effective HP:"}</span>
              <input type="number" min={1} value={effectiveHp} onChange={(e) => setEffectiveHp(toPosNum(e.target.value))} className="w-24 rounded border border-hq-border bg-hq-bg px-2 py-1 text-white" />
            </label>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hq-border text-slate-400">
                  <tr>
                    <th className="py-2">{isRu ? "Оружие" : "Weapon"}</th>
                    <th>TTK (Body)</th>
                    <th>TTK (Head)</th>
                    <th>Shots</th>
                    <th>DPS</th>
                    <th>Range (m)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hq-border/50">
                  {ttkRows.map((w) => (
                    <tr key={w.id}>
                      <td className="py-1.5 font-semibold text-white">
                        <div className="flex items-center gap-2.5">
                          <GameIcon
                            src={w.icon ?? resolveWeaponIcon(w.id)}
                            alt={isRu ? w.name_ru : w.name_en}
                            width={48}
                            height={24}
                            framed={false}
                            className="shrink-0"
                          />
                          <span>{isRu ? w.name_ru : w.name_en}</span>
                        </div>
                      </td>
                      <td className="font-mono text-hq-amber">{w.ttkBodyMs} ms</td>
                      <td className="font-mono text-hq-teal">{w.ttkHeadMs} ms</td>
                      <td>{w.shotsToKillBody} / {w.shotsToKillHead}</td>
                      <td>{w.dps}</td>
                      <td>{w.fullDamageRangeM}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "wipe" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <label className="block">
                <span>{isRu ? "Активы и деньги к вайпу ($)" : "Assets & Cash at Wipe ($)"}</span>
                <input type="number" min={0} value={assetsUsd} onChange={(e) => setAssetsUsd(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
              <label className="block">
                <span>{isRu ? "Уже накоплено лет на аккаунте" : "Existing Jail Years"}</span>
                <input type="number" min={0} value={existingYears} onChange={(e) => setExistingYears(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" />
              </label>
            </div>
            <div className="rounded-xl border border-hq-border bg-hq-card p-5 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 pb-1">
                <GameIcon src="/icons/ui/HallFame.webp" alt="Hall of Fame" size={32} />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {isRu ? "Итоги срока до вайпа" : "Pre-Wipe Jail Forecast"}
                </span>
              </div>
              <div className="text-hq-amber font-bold">{isRu ? "Начислят за цикл (макс 40):" : "Earned This Cycle (cap 40):"} {wipeRes.earnedYearsThisWipe}</div>
              <div>{isRu ? "Не хватает до потолка 40 лет:" : "Missing for 40y cap:"} ${wipeRes.missingUsdForMax40Years.toLocaleString()}</div>
              <div className="text-hq-green">{isRu ? "Итого лет после вайпа:" : "Projected Total:"} {wipeRes.projectedTotalYears}</div>
            </div>
          </div>
        )}

        {tab === "cargo" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <label className="block"><span>{isRu ? "Прямая продажа ($)" : "Direct Sale ($)"}</span><input type="number" min={0} value={directSale} onChange={(e) => setDirectSale(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" /></label>
              <label className="block"><span>{isRu ? "Бонус участка в районе (%)" : "Plot Bonus (%)"}</span><input type="number" min={0} value={plotBonus} onChange={(e) => setPlotBonus(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" /></label>
              <label className="block"><span>{isRu ? "Средний дроп с верстака ($)" : "Workbench Avg Yield ($)"}</span><input type="number" min={0} value={workbenchAvg} onChange={(e) => setWorkbenchAvg(toNonNegNum(e.target.value))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" /></label>
              <label className="block"><span>{isRu ? "Риск засады у сбыта (%)" : "Ambush Risk (%)"}</span><input type="number" min={0} max={100} value={convoyRisk} onChange={(e) => setConvoyRisk(Math.min(100, toNonNegNum(e.target.value)))} className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white" /></label>
            </div>
            <div className="rounded-xl border border-hq-border bg-hq-card p-5 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 pb-1">
                <GameIcon src="/icons/ui/Cargo_Safe_01.webp" alt="Safe" size={28} />
                <GameIcon src="/icons/ui/Cargo_ContrabandBox_01.webp" alt="Contraband" size={28} />
                <GameIcon src="/icons/ui/Cargo_Jewelry.webp" alt="Jewelry" size={28} />
                <GameIcon src="/icons/ui/Cargo_DrugBag_01.webp" alt="Drug Bag" size={28} />
                <GameIcon src="/icons/ui/Cargo_Statue_01.webp" alt="Statue" size={28} />
                <GameIcon src="/icons/ui/Fence.webp" alt="Fence" size={28} />
              </div>
              <div>{isRu ? "Сбыт с учётом риска:" : "Risk-Adjusted Sale:"} ${cargoRes.riskAdjustedSalesCenterUsd.toLocaleString()}</div>
              <div>{isRu ? "Чистый выход с верстака:" : "Net Workbench:"} ${cargoRes.netWorkbenchExpectedUsd.toLocaleString()}</div>
              <div className="text-hq-teal font-bold">
                {isRu ? "Рекомендация:" : "Recommendation:"}{" "}
                {cargoRes.recommendation === "open_workbench"
                  ? isRu
                    ? "Вскрывать дома на верстаке"
                    : "Open on Workbench"
                  : isRu
                  ? "Везти конвоем в Центр сбыта"
                  : "Sell at Sales Center"}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
