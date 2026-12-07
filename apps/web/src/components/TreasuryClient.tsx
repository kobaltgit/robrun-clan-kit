"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRightLeft, Coins, Crown, Minus, Package, Plus } from "lucide-react";
import {
  canManageTreasury,
  getDict,
  resolveStashItemIcon,
  type ClanRank,
  type SupportedLang,
} from "@robrun/shared";
import { GameIcon } from "@/components/ui/GameIcon";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

interface LedgerEntry {
  id: number;
  wallet: "clean" | "dirty";
  direction: "in" | "out";
  category: string;
  amount: number;
  launderFeePct: number | null;
  note: string | null;
  memberName: string | null;
  createdAt: string;
}

interface StashItemRow {
  id: number;
  itemKey: string;
  nameRu: string;
  nameEn: string;
  category: string;
  quantity: number;
  minThreshold: number;
}

interface StashRequestRow {
  id: number;
  requesterUserId?: number | null;
  itemKey?: string;
  itemName: string;
  qtyNeeded: number;
  qtyFulfilled: number;
  status: string;
  note: string | null;
  requesterName: string | null;
}

export function TreasuryClient({ lang, rank }: { lang: SupportedLang; rank: ClanRank }) {
  const isRu = lang === "ru";
  const dict = getDict(lang);
  const [cleanBalance, setCleanBalance] = useState(0);
  const [dirtyBalance, setDirtyBalance] = useState(0);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [stash, setStash] = useState<StashItemRow[]>([]);
  const [requests, setRequests] = useState<StashRequestRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pyramid, setPyramid] = useState({
    clanHexCount: 0,
    districtCount: 0,
    controlsHighlands: false,
  });

  // Ledger form
  const [wallet, setWallet] = useState<"clean" | "dirty">("dirty");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [category, setCategory] = useState("loot_split");
  const [amount, setAmount] = useState(50_000);
  const [note, setNote] = useState("");

  // Launder form
  const [launderAmount, setLaunderAmount] = useState(100_000);
  const [launderFeePct, setLaunderFeePct] = useState(0);

  // Stash request form
  const [reqItemName, setReqItemName] = useState("");
  const [reqQty, setReqQty] = useState(2);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/treasury");
    if (!res.ok) return;
    const data = await res.json();
    setCleanBalance(data.cleanBalance ?? 0);
    setDirtyBalance(data.dirtyBalance ?? 0);
    setEntries(data.entries || []);
    setStash(data.stash || []);
    setRequests(data.requests || []);
    if (typeof data.currentUserId === "number") setCurrentUserId(data.currentUserId);
    if (data.powerPyramid) setPyramid(data.powerPyramid);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimeRefresh(["treasury", "season"], refresh);

  async function submitLedger() {
    if (amount <= 0 || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/treasury", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet, direction, category, amount, note: note.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      setNote("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function submitLaunder() {
    if (launderAmount <= 0 || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/treasury", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "launder",
          amount: launderAmount,
          feePct: Math.min(100, Math.max(0, Math.trunc(launderFeePct))),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function adjustStash(itemKey: string, delta: number) {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/treasury", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "stash_adjust", itemKey, delta }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function createStashRequest() {
    if (!reqItemName.trim() || busy) return;
    const boundedQty = Math.min(50, Math.max(1, Math.trunc(reqQty) || 1));
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/treasury", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_request",
          itemName: reqItemName.trim(),
          qtyNeeded: boundedQty,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      setReqItemName("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function fulfillRequest(requestId: number) {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/treasury", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "fulfill_request", requestId, qtyDelivered: 1 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const pyramidStage = pyramid.controlsHighlands
    ? isRu
      ? "Теневой Губернатор (Highlands)"
      : "Shadow Governor (Highlands)"
    : pyramid.districtCount > 0
    ? isRu
      ? `Контроль районов (${pyramid.districtCount})`
      : `District Owner (${pyramid.districtCount})`
    : pyramid.clanHexCount > 0
    ? isRu
      ? `Владелец поселений (${pyramid.clanHexCount} гексов)`
      : `Settlement Owner (${pyramid.clanHexCount} hexes)`
    : isRu
    ? "Старт (без земли)"
    : "No Land Yet";

  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
        <Coins className="h-6 w-6 text-hq-amber" />
        {isRu ? "Клановая бухгалтерия и общак" : "Clan Accounting & Stash"}
      </h1>

      {errorMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Balances + Power Pyramid */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-green-500/30 bg-hq-surface p-4">
          <div>
            <div className="text-xs uppercase text-slate-400">
              {isRu ? "Чистая казна (Банк — ставки и земля)" : "Clean Treasury (Bank)"}
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-hq-green">
              ${cleanBalance.toLocaleString("en-US")}
            </div>
          </div>
          <GameIcon
            src="/icons/ui/MoneyCard.webp"
            alt={isRu ? "Чистая казна" : "Clean Treasury"}
            size={40}
            className="border-green-500/30 bg-green-950/30 p-1"
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-hq-surface p-4">
          <div>
            <div className="text-xs uppercase text-slate-400">
              {isRu ? "Грязные деньги (На отмыве)" : "Dirty Cash (Laundering)"}
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-hq-amber">
              ${dirtyBalance.toLocaleString("en-US")}
            </div>
          </div>
          <GameIcon
            src="/icons/ui/Cargo_CashBag_01.webp"
            alt={isRu ? "Грязные деньги" : "Dirty Cash"}
            size={40}
            className="border-amber-500/30 bg-amber-950/30 p-0.5"
          />
        </div>
        <div className="rounded-xl border border-hq-teal/30 bg-hq-surface p-4">
          <div className="flex items-center gap-1.5 text-xs uppercase text-slate-400">
            <Crown className="h-3.5 w-3.5 text-hq-teal" />
            {isRu ? "Пирамида власти Поселений" : "Settlement Power Pyramid"}
          </div>
          <div className="mt-1 text-base font-bold text-white">{pyramidStage}</div>
          <div className="mt-1 text-xs text-slate-400">
            {isRu
              ? "Гексы из раздела Карты влияют на налог и скорость отмыва."
              : "Hexes marked in Maps drive district taxes & laundering speed."}
          </div>
        </div>
      </div>

      {/* Ledger & Laundering Controls */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-hq-border bg-hq-surface p-5 space-y-3">
          <h2 className="text-base font-bold text-white">
            {isRu ? "Запись в журнал (Вклад / Расход)" : "Record Ledger Entry"}
          </h2>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <select
              value={wallet}
              onChange={(e) => setWallet(e.target.value as "clean" | "dirty")}
              className="rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
            >
              <option value="dirty">{dict.treasury.walletDirty}</option>
              <option value="clean">{dict.treasury.walletClean}</option>
            </select>
            <select
              value={direction}
              onChange={(e) => {
                const nextDir = e.target.value as "in" | "out";
                setDirection(nextDir);
                if (nextDir === "in" && category === "member_payout") {
                  setCategory("loot_split");
                }
              }}
              disabled={!canManageTreasury(rank)}
              className="rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
            >
              <option value="in">{isRu ? "Приход" : "Income"}</option>
              {canManageTreasury(rank) && <option value="out">{isRu ? "Расход" : "Expense"}</option>}
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
            >
              <option value="loot_split">{dict.treasury.categories.loot_split}</option>
              <option value="tax">{dict.treasury.categories.tax}</option>
              <option value="business_income">{dict.treasury.categories.business_income}</option>
              <option value="base_upkeep">{dict.treasury.categories.base_upkeep}</option>
              <option value="gear">{dict.treasury.categories.gear}</option>
              {canManageTreasury(rank) && direction === "out" && (
                <option value="member_payout">{dict.treasury.categories.member_payout}</option>
              )}
              <option value="other">{dict.treasury.categories.other}</option>
            </select>
            <input
              type="number"
              min={1}
              value={amount}
              onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))}
              className="rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
            />
          </div>
          <div className="text-[11px] text-slate-400">
            {isRu
              ? "Репутация начисляется за приход от $5,000 в категориях «Доля с вылазки» и «Прочее» (лимит 80 Rep / 24 ч)."
              : "Reputation is awarded on Income >= $5,000 in Loot Split / Other (80 Rep / 24h cap)."}
          </div>
          <div className="flex gap-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isRu ? "Комментарий..." : "Note..."}
              className="flex-1 rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-sm text-white"
            />
            <button
              onClick={submitLedger}
              disabled={busy}
              className="rounded-lg bg-hq-amber px-4 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              {isRu ? "Записать" : "Save"}
            </button>
          </div>
        </div>

        {canManageTreasury(rank) && (
          <div className="rounded-xl border border-hq-border bg-hq-surface p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <GameIcon
                src="/icons/buildings/WashingUp_IconRealm.webp"
                alt=""
                size={22}
                framed={false}
                fallback={<ArrowRightLeft className="h-4 w-4 text-hq-teal" />}
              />
              {isRu ? "Провести отмыв (Грязные → Чистые)" : "Settle Laundering Batch"}
            </h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="block text-xs">
                <span className="text-slate-400">{isRu ? "Сумма грязных ($)" : "Dirty Amount ($)"}</span>
                <input
                  type="number"
                  min={1}
                  value={launderAmount}
                  onChange={(e) => setLaunderAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
                />
              </label>
              <label className="block text-xs">
                <span className="text-slate-400">{isRu ? "Комиссия / налог (%)" : "Fee / Tax (%)"}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={launderFeePct}
                  onChange={(e) =>
                    setLaunderFeePct(Math.min(100, Math.max(0, Math.trunc(Number(e.target.value) || 0))))
                  }
                  className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex gap-1.5">
                <button onClick={() => setLaunderFeePct(0)} className="rounded border border-hq-border px-2 py-1 text-slate-300">
                  {isRu ? "Своя база (0%)" : "Own Plot (0%)"}
                </button>
                <button onClick={() => setLaunderFeePct(5)} className="rounded border border-hq-border px-2 py-1 text-slate-300">
                  {isRu ? "Чужое поселение (5%)" : "Tenant (5%)"}
                </button>
              </div>
              <button
                onClick={submitLaunder}
                disabled={busy}
                className="rounded-lg bg-hq-teal px-4 py-1.5 font-bold text-slate-950 disabled:opacity-50"
              >
                {isRu ? "Отмыть в чистую" : "Convert to Clean"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Physical Stash & Requests */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-hq-border bg-hq-surface p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Package className="h-4 w-4 text-hq-amber" />
            {isRu ? "Вещевой общак (Декодеры, Фьюзы, Наборы)" : "Clan Stash (Decoders, Fuses, Kits)"}
          </h2>
          <div className="space-y-2">
            {stash.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-hq-border bg-hq-card px-3 py-2 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <GameIcon
                    src={resolveStashItemIcon(item.itemKey)}
                    alt={isRu ? item.nameRu : item.nameEn}
                    size={32}
                    className="p-0.5"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-white">
                      {isRu ? item.nameRu : item.nameEn}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {dict.treasury.stashCategories[
                        item.category as keyof typeof dict.treasury.stashCategories
                      ] ?? item.category}{" "}
                      · min {item.minThreshold}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {canManageTreasury(rank) && (
                    <button
                      onClick={() => adjustStash(item.itemKey, -1)}
                      disabled={busy}
                      className="rounded border border-hq-border p-1 text-slate-300 hover:text-red-400 disabled:opacity-50"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <span
                    className={`w-8 text-center font-mono font-bold ${
                      item.quantity < item.minThreshold ? "text-red-400" : "text-hq-green"
                    }`}
                  >
                    {item.quantity}
                  </span>
                  <button
                    onClick={() => adjustStash(item.itemKey, 1)}
                    disabled={busy}
                    className="rounded border border-hq-border p-1 text-slate-300 hover:text-green-400 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-hq-border bg-hq-surface p-5 space-y-3">
          <h2 className="text-base font-bold text-white">
            {isRu ? "Запросы ресурсов (синхрон с Discord)" : "Resource Requests (Synced)"}
          </h2>
          <div className="flex gap-2">
            <input
              value={reqItemName}
              onChange={(e) => setReqItemName(e.target.value)}
              placeholder={isRu ? "Что нужно (напр. Красный фьюз)..." : "Item needed..."}
              className="flex-1 rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-sm text-white"
            />
            <input
              type="number"
              min={1}
              max={50}
              value={reqQty}
              onChange={(e) => setReqQty(Math.min(50, Math.max(1, Math.trunc(Number(e.target.value) || 1))))}
              className="w-16 rounded border border-hq-border bg-hq-bg px-2 py-1.5 text-sm text-white"
            />
            <button
              onClick={createStashRequest}
              disabled={busy}
              className="rounded-lg bg-hq-amber px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              {isRu ? "Запросить" : "Request"}
            </button>
          </div>
          <div className="space-y-2">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-hq-border bg-hq-card px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <GameIcon
                    src={(r.itemKey ? resolveStashItemIcon(r.itemKey) : null) ?? resolveStashItemIcon(r.itemName)}
                    alt={r.itemName}
                    size={24}
                  />
                  <div className="min-w-0">
                    <span className="font-semibold text-white">{r.itemName}</span>{" "}
                    <span className="text-slate-400">({r.requesterName || "Clan"})</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-hq-amber">
                    {r.qtyFulfilled} / {r.qtyNeeded}
                  </span>
                  {r.status === "open" && (
                    <button
                      onClick={() => fulfillRequest(r.id)}
                      disabled={busy}
                      className="rounded bg-hq-teal px-2 py-1 font-bold text-slate-950 disabled:opacity-50"
                    >
                      {r.requesterUserId && currentUserId && r.requesterUserId === currentUserId
                        ? "+1"
                        : "+1 (+Rep)"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="rounded-xl border border-hq-border bg-hq-surface p-5">
        <h2 className="mb-3 text-base font-bold text-white">
          {isRu ? "Журнал финансовых операций" : "Financial Ledger"}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-hq-border text-slate-400">
              <tr>
                <th className="py-2">{isRu ? "Кошелёк" : "Wallet"}</th>
                <th>{isRu ? "Категория" : "Category"}</th>
                <th>{isRu ? "Сумма" : "Amount"}</th>
                <th>{isRu ? "Участник" : "Member"}</th>
                <th>{isRu ? "Комментарий" : "Note"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hq-border/50">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 text-slate-300">
                    {e.wallet === "clean" ? dict.treasury.walletClean : dict.treasury.walletDirty}
                  </td>
                  <td className="text-slate-300">
                    {dict.treasury.categories[
                      e.category as keyof typeof dict.treasury.categories
                    ] ?? e.category}
                  </td>
                  <td className={`font-mono font-bold ${e.direction === "in" ? "text-hq-green" : "text-hq-red"}`}>
                    {e.direction === "in" ? "+" : "−"}${e.amount.toLocaleString("en-US")}
                  </td>
                  <td className="text-slate-400">{e.memberName || "—"}</td>
                  <td className="text-slate-400">{e.note || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
