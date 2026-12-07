"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Coins,
  Crosshair,
  Package,
  Server,
} from "lucide-react";
import {
  canManageTerritory,
  formatOperationDateTime,
  getDict,
  resolveOperationIllustration,
  resolveStashItemIcon,
  type ClanRank,
  type SupportedLang,
} from "@robrun/shared";
import { GameIcon } from "@/components/ui/GameIcon";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

interface DashboardProps {
  lang: SupportedLang;
  rank: ClanRank;
  seasonNumber: number;
  serverName: string;
  cleanBalance: number;
  dirtyBalance: number;
  upcomingOps: Array<{
    id: number;
    type: string;
    title: string;
    targetId: string | null;
    format: string;
    scheduledAtIso: string;
  }>;
  openRequests: Array<{
    id: number;
    itemKey?: string;
    itemName: string;
    qtyNeeded: number;
    qtyFulfilled: number;
  }>;
}

export function DashboardClient({
  lang,
  rank,
  seasonNumber,
  serverName,
  cleanBalance,
  dirtyBalance,
  upcomingOps,
  openRequests,
}: DashboardProps) {
  const isRu = lang === "ru";
  const dict = getDict(lang);
  const router = useRouter();
  const [raidLocation, setRaidLocation] = useState("");
  const [newServer, setNewServer] = useState(serverName);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [browserTz, setBrowserTz] = useState<string>("Europe/Moscow");

  useEffect(() => {
    setBrowserTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Moscow");
  }, []);

  useEffect(() => {
    setNewServer(serverName);
  }, [serverName]);

  const refreshDashboard = useCallback(() => {
    router.refresh();
  }, [router]);

  useRealtimeRefresh(["operations", "raid", "treasury", "season"], refreshDashboard);

  async function triggerRaid() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/raid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: raidLocation.trim() || "Main Base" }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(data.error || (isRu ? "Не удалось отправить тревогу" : "Failed to trigger raid"));
        return;
      }
      setRaidLocation("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function updateServer() {
    if (!newServer.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/season", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serverName: newServer.trim() }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(data.error || (isRu ? "Не удалось обновить сервер" : "Failed to update server"));
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Top Action Bar */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Emergency Raid Trigger */}
        <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-red-400">
            <AlertTriangle className="h-4 w-4" />
            <span>{isRu ? "Экстренная тревога /raid" : "Emergency /raid Alert"}</span>
          </div>
          <div className="mt-3 flex gap-2">
            <input
              value={raidLocation}
              maxLength={200}
              onChange={(e) => setRaidLocation(e.target.value)}
              placeholder={isRu ? "Район / гекс / дом..." : "District / hex / base..."}
              className="min-w-0 flex-1 rounded-lg border border-hq-border bg-hq-bg px-3 py-1.5 text-sm text-white"
            />
            <button
              onClick={triggerRaid}
              disabled={busy}
              className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50"
            >
              {isRu ? "ТРЕВОГА!" : "RAID!"}
            </button>
          </div>
        </div>

        {/* Treasury Quick Snapshot */}
        <div className="rounded-xl border border-hq-border bg-hq-surface p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-400">
              <Coins className="h-4 w-4 text-hq-amber" />
              {isRu ? `Казна (Сезон #${seasonNumber})` : `Treasury (Season #${seasonNumber})`}
            </span>
            <Link href="/treasury" className="text-xs text-hq-teal hover:underline">
              {isRu ? "Бухгалтерия →" : "Accounting →"}
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-slate-400">{isRu ? "Чистые (Банк)" : "Clean (Bank)"}</div>
              <div className="font-mono text-lg font-bold text-hq-green">
                ${cleanBalance.toLocaleString("en-US")}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">{isRu ? "Грязные (Отмыв)" : "Dirty (Launder)"}</div>
              <div className="font-mono text-lg font-bold text-hq-amber">
                ${dirtyBalance.toLocaleString("en-US")}
              </div>
            </div>
          </div>
        </div>

        {/* Current Server Quick Control */}
        <div className="rounded-xl border border-hq-border bg-hq-surface p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-400">
            <Server className="h-4 w-4 text-hq-teal" />
            <span>{isRu ? "Сервер клана (после вайпа)" : "Clan Server (Post-Wipe)"}</span>
          </div>
          {canManageTerritory(rank) ? (
            <div className="mt-3 flex gap-2">
              <input
                value={newServer}
                maxLength={80}
                onChange={(e) => setNewServer(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-hq-border bg-hq-bg px-3 py-1.5 text-sm text-white"
              />
              <button
                onClick={updateServer}
                disabled={busy}
                className="rounded-lg bg-hq-teal px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
              >
                {isRu ? "Обновить" : "Save"}
              </button>
            </div>
          ) : (
            <div className="mt-3 font-mono text-lg font-bold text-white">{serverName}</div>
          )}
        </div>
      </div>

      {/* Main Grid: Upcoming Ops & Urgent Stash */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-hq-border bg-hq-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Crosshair className="h-4 w-4 text-hq-amber" />
              {isRu ? "Ближайшие операции и бизвары" : "Upcoming Operations & Bizwars"}
            </h2>
            <Link href="/operations" className="flex items-center gap-1 text-xs text-hq-teal hover:underline">
              {isRu ? "Все сборы" : "All Ops"} <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {upcomingOps.length === 0 ? (
            <p className="text-sm text-slate-400">
              {isRu ? "Открытых сборов пока нет." : "No open operations scheduled."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {upcomingOps.map((op) => {
                const opTypeLabel =
                  op.type === "heist"
                    ? dict.operations.heist
                    : op.type === "bizwar"
                    ? dict.operations.bizwar
                    : op.type === "convoy"
                    ? dict.operations.convoy
                    : op.type;
                return (
                  <Link
                    key={op.id}
                    href="/operations"
                    className="flex items-center justify-between gap-3 rounded-lg border border-hq-border bg-hq-card px-3.5 py-2.5 hover:border-hq-amber/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <GameIcon
                        src={resolveOperationIllustration(op.type, op.targetId)}
                        alt={op.title}
                        width={44}
                        height={30}
                        imgClassName="h-full w-full object-cover select-none"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-white">{op.title}</div>
                        <div className="text-xs text-slate-400">
                          <span className="uppercase text-hq-amber">{opTypeLabel}</span> · {op.format}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 text-xs text-slate-300">
                      <Clock className="h-3.5 w-3.5 text-hq-teal" />
                      {formatOperationDateTime(op.scheduledAtIso, lang, browserTz)}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-hq-border bg-hq-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Package className="h-4 w-4 text-hq-teal" />
              {isRu ? "Срочные запросы в общак" : "Urgent Stash Requests"}
            </h2>
            <Link href="/treasury" className="flex items-center gap-1 text-xs text-hq-teal hover:underline">
              {isRu ? "Открыть склад" : "Open Stash"} <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {openRequests.length === 0 ? (
            <p className="text-sm text-slate-400">
              {isRu ? "Активных запросов нет." : "No open stash requests."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {openRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-hq-border bg-hq-card px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <GameIcon
                      src={
                        (req.itemKey ? resolveStashItemIcon(req.itemKey) : null) ??
                        resolveStashItemIcon(req.itemName)
                      }
                      alt={req.itemName}
                      size={26}
                    />
                    <span className="truncate text-sm font-medium text-white">{req.itemName}</span>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold text-hq-amber">
                    {req.qtyFulfilled} / {req.qtyNeeded}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
