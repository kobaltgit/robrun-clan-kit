"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  GitBranch,
  Layers,
  List,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Users,
  X,
} from "lucide-react";
import {
  calculateShipmentChainCost,
  canManageOperations,
  formatShipmentStat,
  getDict,
  getShipmentBranch,
  SHIPMENT_BRANCHES,
  type ClanRank,
  type SupportedLang,
} from "@robrun/shared";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { ShipmentIcon } from "./shipments/ShipmentIcon";
import {
  ShipmentTreeCanvas,
  type TreeFocusRequest,
  type TreeShipmentNode,
} from "./shipments/ShipmentTreeCanvas";

function formatYearsLabel(years: number, isRu: boolean): string {
  if (!isRu) return `${years}y`;
  const mod100 = years % 100;
  const mod10 = years % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${years} лет`;
  if (mod10 === 1) return `${years} год`;
  if (mod10 >= 2 && mod10 <= 4) return `${years} года`;
  return `${years} лет`;
}

export function ShipmentsClient({ lang, rank }: { lang: SupportedLang; rank: ClanRank }) {
  const isRu = lang === "ru";
  const dict = getDict(lang);

  const [nodes, setNodes] = useState<TreeShipmentNode[]>([]);
  const [targets, setTargets] = useState<Array<{ shipmentId: string }>>([]);
  const [unlocked, setUnlocked] = useState<
    Array<{ shipmentId: string; userId: number; displayName: string }>
  >([]);
  const [currentUserId, setCurrentUserId] = useState<number>(0);

  const [viewMode, setViewMode] = useState<"tree" | "list">("tree");
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "targets" | "mine">("all");
  const [activeBranch, setActiveBranch] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<TreeFocusRequest | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const seqRef = useRef(0);
  const mobileDialogRef = useRef<HTMLDialogElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/shipments", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setNodes(data.nodes || []);
    setTargets(data.targets || []);
    setUnlocked(data.unlocked || []);
    setCurrentUserId(data.currentUserId || 0);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimeRefresh(["shipments", "season"], refresh);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const targetSet = useMemo(() => new Set(targets.map((t) => t.shipmentId)), [targets]);

  const myUnlockSet = useMemo(
    () =>
      new Set(
        unlocked.filter((u) => u.userId === currentUserId).map((u) => u.shipmentId)
      ),
    [unlocked, currentUserId]
  );

  const ownersByShipment = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const u of unlocked) {
      const list = map.get(u.shipmentId) ?? [];
      list.push(u.displayName);
      map.set(u.shipmentId, list);
    }
    return map;
  }, [unlocked]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return nodes.filter((n) => {
      if (activeBranch !== "all" && n.category !== activeBranch) return false;
      if (filterMode === "targets" && !targetSet.has(n.id)) return false;
      if (filterMode === "mine" && !myUnlockSet.has(n.id)) return false;
      if (q) {
        return (
          n.name_ru.toLowerCase().includes(q) ||
          n.name_en.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q) ||
          n.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [nodes, activeBranch, filterMode, targetSet, myUnlockSet, search]);

  const hasActiveFilter =
    activeBranch !== "all" || filterMode !== "all" || search.trim().length > 0;

  const matchedIds = useMemo(
    () => (hasActiveFilter ? new Set(filtered.map((n) => n.id)) : null),
    [hasActiveFilter, filtered]
  );

  const selectedNode = selectedId ? nodeById.get(selectedId) ?? null : null;

  const selectedChainSummary = useMemo(() => {
    if (!selectedNode) return null;
    return calculateShipmentChainCost(nodes, selectedNode.id, myUnlockSet);
  }, [nodes, selectedNode, myUnlockSet]);

  const selectedChainIds = useMemo(
    () => new Set(selectedChainSummary?.chainIds ?? []),
    [selectedChainSummary]
  );

  const branchCounts = useMemo(() => {
    const counts = new Map<string, { total: number; mine: number }>();
    for (const n of nodes) {
      const prev = counts.get(n.category) ?? { total: 0, mine: 0 };
      prev.total += 1;
      if (myUnlockSet.has(n.id)) prev.mine += 1;
      counts.set(n.category, prev);
    }
    return counts;
  }, [nodes, myUnlockSet]);

  const targetRemainingCost = useMemo(
    () =>
      nodes
        .filter((n) => targetSet.has(n.id) && (ownersByShipment.get(n.id)?.length ?? 0) === 0)
        .reduce((acc, n) => acc + n.unlock_cost_usd, 0),
    [nodes, targetSet, ownersByShipment]
  );

  const nextSeq = () => ++seqRef.current;

  function focusNode(nodeId: string, alsoSwitchToTree = false) {
    setSelectedId(nodeId);
    if (alsoSwitchToTree) {
      setViewMode("tree");
    }
    setFocusRequest({ kind: "node", nodeId, seq: nextSeq() });
  }

  function handleBranchClick(category: string) {
    setActiveBranch(category);
    if (viewMode === "tree") {
      if (category === "all") {
        setFocusRequest({ kind: "fit", seq: nextSeq() });
      } else {
        setFocusRequest({ kind: "branch", category, seq: nextSeq() });
      }
    }
  }

  // Open mobile <dialog> inspector when a node is selected on small viewports
  useEffect(() => {
    const dlg = mobileDialogRef.current;
    if (!dlg) return;
    const isDesktop =
      typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
    if (selectedNode && viewMode === "tree" && !isDesktop) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [selectedNode, viewMode]);

  async function toggleUser(shipmentId: string) {
    setBusyAction(`user:${shipmentId}`);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/shipments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_user", shipmentId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      await refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function toggleTarget(shipmentId: string) {
    setBusyAction(`target:${shipmentId}`);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/shipments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_target", shipmentId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      await refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function unlockChain(shipmentId: string) {
    setBusyAction(`chain:${shipmentId}`);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/shipments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlock_chain", shipmentId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      await refresh();
    } finally {
      setBusyAction(null);
    }
  }

  const renderInspectorBody = () => {
    if (!selectedNode || !selectedChainSummary) {
      return (
        <div className="space-y-4 p-4">
          <div className="rounded-lg border border-hq-border/80 bg-hq-bg/70 p-3 text-xs text-slate-300">
            {dict.shipments.selectNodeHint}
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isRu ? "Прогресс по веткам" : "Branch progress"}
            </div>
            {SHIPMENT_BRANCHES.map((branch) => {
              const st = branchCounts.get(branch.id) ?? { total: 0, mine: 0 };
              const pct = st.total > 0 ? Math.round((st.mine / st.total) * 100) : 0;
              return (
                <button
                  key={branch.id}
                  type="button"
                  onClick={() => handleBranchClick(branch.id)}
                  className="w-full rounded-lg border border-hq-border/70 bg-hq-bg/60 p-2 text-left transition hover:border-hq-amber/60"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-white">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: branch.accent }}
                      />
                      {isRu ? branch.name_ru : branch.name_en}
                    </span>
                    <span className="font-mono text-slate-400">
                      {st.mine}/{st.total}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: branch.accent }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    const branch = getShipmentBranch(selectedNode.category);
    const accent = branch?.accent ?? "#34acb2";
    const isMine = myUnlockSet.has(selectedNode.id);
    const isTarget = targetSet.has(selectedNode.id);
    const owners = ownersByShipment.get(selectedNode.id) ?? [];
    const primaryName = isRu ? selectedNode.name_ru : selectedNode.name_en;
    const secondaryName = isRu ? selectedNode.name_en : selectedNode.name_ru;
    const missingCount = selectedChainSummary.missingIds.length;

    return (
      <div className="space-y-4 p-4">
        {/* Top bar */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <ShipmentIcon
              icon={selectedNode.icon}
              category={selectedNode.category}
              alt={primaryName}
              size={64}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span
                  className="rounded px-1.5 py-0.5 uppercase"
                  style={{ backgroundColor: `${accent}22`, color: accent }}
                >
                  {branch ? (isRu ? branch.name_ru : branch.name_en) : selectedNode.category}
                </span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                  Tier {selectedNode.tier}
                </span>
                {selectedNode.size && (
                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-slate-400">
                    {selectedNode.size}
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-base font-bold leading-snug text-white">
                {primaryName}
              </h2>
              {secondaryName !== primaryName && (
                <div className="text-xs text-slate-400">{secondaryName}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            aria-label={dict.shipments.closeInspector}
            className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border border-hq-border bg-hq-bg text-slate-400 hover:text-white [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Node stats grid */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-hq-border bg-hq-bg/80 p-2.5">
            <div className="text-[11px] text-slate-400">{dict.shipments.unlockCost}</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-hq-green">
              ${selectedNode.unlock_cost_usd.toLocaleString("en-US")}
            </div>
          </div>
          <div className="rounded-lg border border-hq-border bg-hq-bg/80 p-2.5">
            <div className="text-[11px] text-slate-400">{dict.shipments.buyPrice}</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-200">
              {selectedNode.buy_usd > 0
                ? `$${selectedNode.buy_usd.toLocaleString("en-US")}`
                : "—"}
            </div>
          </div>
          <div className="rounded-lg border border-hq-border bg-hq-bg/80 p-2.5">
            <div className="text-[11px] text-slate-400">{dict.shipments.yearsRequired}</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-200">
              {selectedNode.years_required > 0
                ? formatYearsLabel(selectedNode.years_required, isRu)
                : "—"}
            </div>
          </div>
          <div className="rounded-lg border border-hq-border bg-hq-bg/80 p-2.5">
            <div className="text-[11px] text-slate-400">{dict.shipments.clanOwners}</div>
            <div className="mt-0.5 flex items-center gap-1 font-mono text-sm font-bold text-slate-200">
              <Users className="h-3.5 w-3.5 text-hq-teal" aria-hidden="true" />
              {owners.length}
            </div>
          </div>
          {selectedNode.fence_price_max_usd && selectedNode.fence_price_max_usd > 0 ? (
            <div className="col-span-2 flex items-center justify-between rounded-lg border border-hq-border bg-hq-bg/80 px-3 py-2">
              <span className="text-[11px] text-slate-400">{dict.shipments.fencePrice}</span>
              <span className="font-mono text-xs font-bold text-amber-300">
                ${(selectedNode.fence_price_min_usd ?? 0).toLocaleString("en-US")} – $
                {selectedNode.fence_price_max_usd.toLocaleString("en-US")}
              </span>
            </div>
          ) : null}
        </div>

        {/* Chain Summary & Batch Unlock */}
        <div className="space-y-2.5 rounded-xl border border-hq-border bg-hq-bg/80 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">
              {dict.shipments.chainTotalCost} ({selectedChainSummary.chainIds.length})
            </span>
            <span className="font-mono font-semibold text-white">
              ${selectedChainSummary.totalCostUsd.toLocaleString("en-US")}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">{dict.shipments.chainRemainingCost}</span>
            <span className="font-mono font-bold text-hq-amber">
              ${selectedChainSummary.remainingCostUsd.toLocaleString("en-US")}
            </span>
          </div>
          {selectedChainSummary.maxYearsRequired > 0 && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                {isRu ? "Требуемый срок в цепочке" : "Max term in chain"}
              </span>
              <span className="font-mono text-slate-200">
                {formatYearsLabel(selectedChainSummary.maxYearsRequired, isRu)}
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={missingCount === 0 || busyAction !== null}
            onClick={() => void unlockChain(selectedNode.id)}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-hq-amber px-3 py-2 text-xs font-bold text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400 [@media(pointer:coarse)]:min-h-[44px]"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {missingCount > 0
              ? `${dict.shipments.unlockChainButton} (+${missingCount})`
              : dict.shipments.chainAlreadyUnlocked}
          </button>
        </div>

        {/* Single-node actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void toggleUser(selectedNode.id)}
            className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition [@media(pointer:coarse)]:min-h-[44px] ${
              isMine
                ? "bg-green-700 text-white hover:bg-green-600"
                : "border border-hq-border bg-hq-bg text-slate-200 hover:border-hq-green/70"
            }`}
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {isMine ? dict.shipments.unmarkUnlocked : dict.shipments.markUnlocked}
          </button>

          {canManageOperations(rank) && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void toggleTarget(selectedNode.id)}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition [@media(pointer:coarse)]:min-h-[44px] ${
                isTarget
                  ? "border-hq-amber bg-hq-amber/20 text-hq-amber"
                  : "border-hq-border bg-hq-bg text-slate-300 hover:border-hq-amber/60"
              }`}
            >
              <Star
                className="h-3.5 w-3.5"
                fill={isTarget ? "currentColor" : "none"}
                aria-hidden="true"
              />
              {dict.shipments.clanTarget}
            </button>
          )}
        </div>

        {/* Item Specifications */}
        {selectedNode.stats && selectedNode.stats.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-hq-border bg-hq-bg/80">
            <div className="flex items-center justify-between border-b border-hq-border/80 bg-hq-card/50 px-3 py-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                <SlidersHorizontal
                  className="h-3.5 w-3.5"
                  style={{ color: accent }}
                  aria-hidden="true"
                />
                {dict.shipments.statsTitle}
              </span>
              <span className="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                {selectedNode.stats.length}
              </span>
            </div>

            <div className="divide-y divide-hq-border/40 px-3 py-1">
              {selectedNode.stats.map(([rawKey, rawVal], idx) => {
                const { label, value } = formatShipmentStat(rawKey, rawVal, lang);
                const isBarStat =
                  rawKey === "Top speed" ||
                  rawKey === "Acceleration" ||
                  rawKey === "Handling";
                const numVal = isBarStat ? Number(rawVal) : NaN;
                const isBoolYes = rawVal === "Yes";
                const isBoolNo = rawVal === "No";

                return (
                  <div key={`${rawKey}-${idx}`} className="py-1.5 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-400">{label}</span>
                      {isBoolYes || isBoolNo ? (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            isBoolYes
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {value}
                        </span>
                      ) : (
                        <span className="text-right font-mono font-semibold text-slate-100">
                          {value}
                        </span>
                      )}
                    </div>
                    {isBarStat && Number.isFinite(numVal) && (
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.min(100, Math.max(0, numVal))}%`,
                            backgroundColor: accent,
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Prerequisites chips */}
        {selectedNode.prerequisites.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {dict.shipments.prerequisites}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedNode.prerequisites.map((pid) => {
                const p = nodeById.get(pid);
                if (!p) return null;
                const pUnlocked = myUnlockSet.has(pid);
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => focusNode(pid)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                      pUnlocked
                        ? "border-hq-green/50 bg-hq-green/10 text-green-300"
                        : "border-hq-border bg-hq-bg text-slate-200 hover:border-sky-400/60"
                    }`}
                  >
                    {pUnlocked && <Check className="h-3 w-3" aria-hidden="true" />}
                    <span>{isRu ? p.name_ru : p.name_en}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Unlocks chips */}
        {selectedNode.unlocks.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {dict.shipments.unlocks}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedNode.unlocks.map((uid) => {
                const u = nodeById.get(uid);
                if (!u) return null;
                const uUnlocked = myUnlockSet.has(uid);
                return (
                  <button
                    key={uid}
                    type="button"
                    onClick={() => focusNode(uid)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                      uUnlocked
                        ? "border-hq-green/50 bg-hq-green/10 text-green-300"
                        : "border-hq-border bg-hq-bg text-slate-200 hover:border-sky-400/60"
                    }`}
                  >
                    <ArrowRight className="h-3 w-3 opacity-70" aria-hidden="true" />
                    <span>{isRu ? u.name_ru : u.name_en}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Clan owners list */}
        <div className="space-y-1.5 border-t border-hq-border pt-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {dict.shipments.clanOwners}
          </div>
          {owners.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {owners.map((name) => (
                <span
                  key={name}
                  className="rounded-md border border-hq-border bg-hq-bg px-2 py-0.5 text-xs text-slate-200"
                >
                  {name}
                </span>
              ))}
            </div>
          ) : (
            <div className="text-xs text-slate-500">{dict.shipments.noOwners}</div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2 text-xs text-red-300">
          {errorMsg}
        </div>
      )}
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <GitBranch className="h-6 w-6 text-hq-amber" aria-hidden="true" />
            {isRu ? `Поставки Ленни (${nodes.length})` : `Lenny's Shipments (${nodes.length})`}
          </h1>
          <p className="text-xs text-slate-400">
            {isRu
              ? `Цели клана: ${targets.length} · Осталось на цели: $${targetRemainingCost.toLocaleString("en-US")} · Открыто мной: ${myUnlockSet.size}/${nodes.length}`
              : `Clan Targets: ${targets.length} · Remaining target unlock cost: $${targetRemainingCost.toLocaleString("en-US")} · My unlocks: ${myUnlockSet.size}/${nodes.length}`}
          </p>
        </div>

        {/* View Mode Switcher + Search + Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-hq-border bg-hq-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("tree")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "tree"
                  ? "bg-hq-amber text-black"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              {dict.shipments.viewTree}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "list"
                  ? "bg-hq-amber text-black"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              {dict.shipments.viewList}
            </button>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filtered.length > 0 && viewMode === "tree") {
                  focusNode(filtered[0]!.id);
                }
              }}
              placeholder={isRu ? "Поиск поставки (Enter — перейти)..." : "Search shipment (Enter to focus)..."}
              className="min-h-[36px] rounded-lg border border-hq-border bg-hq-bg pl-8 pr-7 text-sm text-white placeholder:text-slate-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label={isRu ? "Очистить поиск" : "Clear search"}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {(["all", "targets", "mine"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setFilterMode(m)}
              className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                filterMode === m
                  ? "border-hq-amber bg-hq-amber/20 text-hq-amber"
                  : "border-hq-border bg-hq-surface text-slate-300 hover:text-white"
              }`}
            >
              {m === "all"
                ? isRu
                  ? "Все"
                  : "All"
                : m === "targets"
                  ? dict.shipments.clanTarget
                  : isRu
                    ? "Открыто мной"
                    : "My Unlocks"}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Branch Navigation Bar (8 branches) */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleBranchClick("all")}
          className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
            activeBranch === "all"
              ? "border-hq-amber bg-hq-amber/20 text-hq-amber"
              : "border-hq-border bg-hq-surface text-slate-300 hover:text-white"
          }`}
        >
          {dict.shipments.allBranches} ({nodes.length})
        </button>

        {SHIPMENT_BRANCHES.map((branch) => {
          const st = branchCounts.get(branch.id) ?? { total: 0, mine: 0 };
          const active = activeBranch === branch.id;
          return (
            <button
              key={branch.id}
              type="button"
              onClick={() => handleBranchClick(branch.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                active
                  ? "bg-hq-card text-white"
                  : "border-hq-border bg-hq-surface text-slate-300 hover:text-white"
              }`}
              style={active ? { borderColor: branch.accent } : undefined}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: branch.accent }}
              />
              {isRu ? branch.name_ru : branch.name_en}
              <span className="font-mono text-[11px] text-slate-400">
                {st.mine}/{st.total}
              </span>
            </button>
          );
        })}
      </div>

      {/* Quick Search Hits Bar in Tree Mode */}
      {viewMode === "tree" && search.trim().length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-hq-border bg-hq-surface/80 p-2 text-xs">
          <span className="px-1 text-slate-400">
            {isRu ? `Найдено: ${filtered.length}` : `Matches: ${filtered.length}`}
          </span>
          {filtered.slice(0, 8).map((hit) => (
            <button
              key={hit.id}
              type="button"
              onClick={() => focusNode(hit.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hq-border bg-hq-bg px-2.5 py-1 text-slate-200 hover:border-sky-400/70 hover:text-white"
            >
              <ShipmentIcon
                icon={hit.icon}
                category={hit.category}
                alt=""
                size={20}
              />
              <span>{isRu ? hit.name_ru : hit.name_en}</span>
            </button>
          ))}
        </div>
      )}

      {/* Main Content */}
      {viewMode === "tree" ? (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            <ShipmentTreeCanvas
              nodes={nodes}
              lang={lang}
              selectedId={selectedId}
              selectedChainIds={selectedChainIds}
              myUnlockSet={myUnlockSet}
              targetSet={targetSet}
              ownersByShipment={ownersByShipment}
              matchedIds={matchedIds}
              focusRequest={focusRequest}
              onSelectNode={(id) => focusNode(id)}
            />
          </div>

          {/* Desktop Side Inspector */}
          <aside className="hidden w-full shrink-0 rounded-xl border border-hq-border bg-hq-surface lg:block lg:w-[370px] xl:w-[390px]">
            {renderInspectorBody()}
          </aside>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((n) => {
            const branch = getShipmentBranch(n.category);
            const accent = branch?.accent ?? "#34acb2";
            const isTarget = targetSet.has(n.id);
            const isMine = myUnlockSet.has(n.id);
            const owners = ownersByShipment.get(n.id) ?? [];

            return (
              <div
                key={n.id}
                className={`space-y-3 rounded-xl border p-4 ${
                  isTarget
                    ? "border-hq-amber/50 bg-hq-amber/5"
                    : isMine
                      ? "border-hq-green/40 bg-[#101c17]"
                      : "border-hq-border bg-hq-surface"
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <ShipmentIcon
                      icon={n.icon}
                      category={n.category}
                      alt={isRu ? n.name_ru : n.name_en}
                      size={48}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] uppercase">
                        <span style={{ color: accent }} className="font-semibold">
                          {branch ? (isRu ? branch.name_ru : branch.name_en) : n.category}
                        </span>
                        <span className="text-slate-500">· Tier {n.tier}</span>
                      </div>
                      <div className="font-bold text-white">
                        {isRu ? n.name_ru : n.name_en}
                      </div>
                    </div>
                  </div>
                  {canManageOperations(rank) && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void toggleTarget(n.id)}
                      aria-label={dict.shipments.clanTarget}
                      title={dict.shipments.clanTarget}
                      className={`rounded p-1.5 ${
                        isTarget
                          ? "text-hq-amber"
                          : "text-slate-500 hover:text-slate-300"
                      }`}
                    >
                      <Star
                        className="h-4 w-4"
                        fill={isTarget ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold text-hq-green">
                      ${n.unlock_cost_usd.toLocaleString("en-US")}
                    </span>
                    {n.buy_usd > 0 && (
                      <span className="font-mono text-slate-400">
                        {isRu ? "Покупка:" : "Buy:"} ${n.buy_usd.toLocaleString("en-US")}
                      </span>
                    )}
                  </div>
                  {n.years_required > 0 && (
                    <span>
                      {isRu
                        ? `Срок: ${formatYearsLabel(n.years_required, true)}`
                        : `Req: ${n.years_required}y`}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-hq-border pt-2.5 text-xs">
                  <div className="truncate text-slate-400">
                    {owners.length > 0
                      ? `${isRu ? "Открыто:" : "Owners:"} ${owners.join(", ")}`
                      : dict.shipments.noOwners}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => focusNode(n.id, true)}
                      className="rounded border border-hq-border bg-hq-bg px-2 py-1 font-semibold text-slate-300 hover:border-sky-400/70 hover:text-white"
                    >
                      {isRu ? "На схеме" : "Tree"}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void toggleUser(n.id)}
                      className={`flex items-center gap-1 rounded px-2.5 py-1 font-semibold ${
                        isMine
                          ? "bg-green-700 text-white"
                          : "border border-hq-border bg-hq-card text-slate-300 hover:border-hq-green/70"
                      }`}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      {isMine ? dict.shipments.unmarkUnlocked : dict.shipments.markUnlocked}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mobile Inspector Dialog (top-layer modal sheet on < lg screens) */}
      <dialog
        ref={mobileDialogRef}
        aria-label={isRu ? "Инспектор поставки" : "Shipment node inspector"}
        onCancel={(e) => {
          e.preventDefault();
          setSelectedId(null);
        }}
        onClick={(e) => {
          if (mobileSheetRef.current && !mobileSheetRef.current.contains(e.target as Node)) {
            setSelectedId(null);
          }
        }}
        className="m-0 h-dvh max-h-none w-dvw max-w-none border-0 bg-transparent p-0 backdrop:bg-black/70 lg:hidden"
      >
        <div className="flex h-full w-full items-end justify-center sm:items-center sm:p-4">
          <div
            ref={mobileSheetRef}
            className="max-h-[85svh] w-full overflow-y-auto rounded-t-2xl border border-hq-border bg-hq-surface shadow-2xl sm:max-w-md sm:rounded-2xl"
          >
            {renderInspectorBody()}
          </div>
        </div>
      </dialog>
    </div>
  );
}
