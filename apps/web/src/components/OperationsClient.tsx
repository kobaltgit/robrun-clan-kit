"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Backpack,
  CheckCircle2,
  Clock,
  Crosshair,
  Headphones,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  calculateOperationPayout,
  canManageOperations,
  formatDateTimeInputValue,
  formatOperationDateTime,
  getDict,
  getTimezoneOptions,
  resolveOperationIllustration,
  resolveToolIcon,
  zonedDateTimeToIso,
  type ClanRank,
  type SupportedLang,
} from "@robrun/shared";
import { GameIcon } from "@/components/ui/GameIcon";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

interface SignupRow {
  id: number;
  userId: number;
  displayName: string;
  rank: string;
  slotRole: string;
  status: string;
  rankWarning: boolean;
}

interface OperationRow {
  id: number;
  type: "heist" | "bizwar" | "convoy";
  title: string;
  targetId: string | null;
  format: string;
  scheduledAt: string;
  status: string;
  outcome: string | null;
  betAmount: number;
  betStatus: string;
  totalLootUsd: number;
  clanSharePct: number;
  clanShareUsd: number;
  perMemberShareUsd: number;
  payoutWallet: string;
  summaryNotes: string | null;
  notes: string | null;
  createdByUserId: number | null;
  discordChannelId?: string | null;
  discordVoiceChannelId: string | null;
  signups: SignupRow[];
}

interface HeistItem {
  id: string;
  name_ru: string;
  name_en: string;
  type?: string;
  required_tools: Array<{
    item_id?: string;
    name_ru: string;
    name_en: string;
    qty: number;
    optional?: boolean;
    purpose_ru?: string;
    purpose_en?: string;
    icon?: string;
  }>;
}

type HeistToolItem = HeistItem["required_tools"][number];

function HeistToolChip({ tool, isRu }: { tool: HeistToolItem; isRu: boolean }) {
  const name = isRu ? tool.name_ru : tool.name_en;
  const purpose = isRu ? tool.purpose_ru : tool.purpose_en;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 ${
        tool.optional
          ? "border border-dashed border-hq-border/90 bg-hq-surface/60 text-slate-300"
          : "border border-hq-amber/40 bg-hq-surface text-white"
      }`}
    >
      <GameIcon
        src={tool.icon ?? (tool.item_id ? resolveToolIcon(tool.item_id) : null)}
        alt={name}
        size={24}
        framed={false}
      />
      <span>
        {name} ×{tool.qty}
      </span>
      {(tool.optional || purpose) && (
        <span className="text-[10px] text-slate-400">
          ({tool.optional ? (isRu ? "опц." : "opt.") : ""}
          {tool.optional && purpose ? " · " : ""}
          {purpose ?? ""})
        </span>
      )}
    </span>
  );
}

interface BusinessItem {
  id: string;
  name_ru: string;
  name_en: string;
  format: string;
  min_bet_usd: number;
  reward_usd: number;
  district_id?: string;
}

export function OperationsClient({
  lang,
  rank,
  userId,
  guildId,
}: {
  lang: SupportedLang;
  rank: ClanRank;
  userId: number;
  guildId: string;
}) {
  const isRu = lang === "ru";
  const dict = getDict(lang);
  const [ops, setOps] = useState<OperationRow[]>([]);
  const [heists, setHeists] = useState<HeistItem[]>([]);
  const [businesses, setBusinesses] = useState<BusinessItem[]>([]);
  const [tab, setTab] = useState<"all" | "heist" | "bizwar" | "convoy">("all");

  // Timezone state (initialized safely on mount to avoid SSR hydration mismatch)
  const [browserTz, setBrowserTz] = useState<string>("Europe/Moscow");
  const [timeZone, setTimeZone] = useState<string>("Europe/Moscow");
  const [scheduledAt, setScheduledAt] = useState<string>("");

  // Creation form
  const [opType, setOpType] = useState<"heist" | "bizwar" | "convoy">("heist");
  const [title, setTitle] = useState("");
  const [isTitleManual, setIsTitleManual] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [format, setFormat] = useState<"3v3" | "6v6" | "12v12" | "custom">("custom");
  const [betAmount, setBetAmount] = useState(0);
  const [notes, setNotes] = useState("");
  const [includeGearInNotes, setIncludeGearInNotes] = useState(true);
  const [createVoiceChannel, setCreateVoiceChannel] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastGearLineRef = useRef("");

  // Completion modal state
  const [completingOp, setCompletingOp] = useState<OperationRow | null>(null);
  const [attendance, setAttendance] = useState<Record<number, "attended" | "noshow" | "skip">>({});
  const [outcome, setOutcome] = useState<"success" | "failed">("success");
  const [betOutcome, setBetOutcome] = useState<"won" | "refunded" | "burned">("won");
  const [rewardAmount, setRewardAmount] = useState(250_000);
  const [totalLootUsd, setTotalLootUsd] = useState(0);
  const [clanSharePct, setClanSharePct] = useState(20);
  const [clanDepositOverride, setClanDepositOverride] = useState<number | null>(null);
  const [payoutWallet, setPayoutWallet] = useState<"dirty" | "clean">("dirty");
  const [summaryNotes, setSummaryNotes] = useState("");
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/operations");
    if (!res.ok) return;
    const data = await res.json();
    setOps(data.operations || []);
    setHeists(data.heists || []);
    setBusinesses(data.businesses || []);
  }, []);

  useEffect(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Moscow";
    setBrowserTz(detected);
    setTimeZone(detected);
    setScheduledAt(formatDateTimeInputValue(new Date(Date.now() + 3600_000), detected));
    void refresh();
  }, [refresh]);

  const { connected: liveConnected } = useRealtimeRefresh(["operations", "season"], refresh);

  const timezoneOptions = useMemo(() => getTimezoneOptions(browserTz), [browserTz]);

  const selectedHeist = useMemo(
    () => (opType === "heist" && targetId ? heists.find((h) => h.id === targetId) ?? null : null),
    [opType, targetId, heists]
  );

  const selectedBusiness = useMemo(
    () =>
      opType === "bizwar" && targetId ? businesses.find((b) => b.id === targetId) ?? null : null,
    [opType, targetId, businesses]
  );

  const buildGearLine = useCallback(
    (h: HeistItem | null) => {
      if (!h || h.required_tools.length === 0) return "";
      const required = h.required_tools.filter((t) => !t.optional);
      const optional = h.required_tools.filter((t) => t.optional);
      const fmt = (t: HeistItem["required_tools"][number]) => {
        const base = `${isRu ? t.name_ru : t.name_en} ×${t.qty}`;
        const purpose = isRu ? t.purpose_ru : t.purpose_en;
        return purpose ? `${base} (${purpose})` : base;
      };
      const parts: string[] = [];
      if (required.length > 0) {
        parts.push(`${isRu ? "Инструменты" : "Gear"}: ${required.map(fmt).join(", ")}`);
      }
      if (optional.length > 0) {
        parts.push(`${isRu ? "Опционально" : "Optional"}: ${optional.map(fmt).join(", ")}`);
      }
      return parts.join(" · ");
    },
    [isRu]
  );

  const applyGearLineToNotes = useCallback((nextLine: string, include: boolean) => {
    const targetLine = include ? nextLine : "";
    setNotes((prev) => {
      const prevLine = lastGearLineRef.current;
      let cleaned = prev;
      if (prevLine && cleaned.includes(prevLine)) {
        cleaned = cleaned
          .replace(prevLine, "")
          .replace(/^\n+|\n+$/g, "")
          .replace(/\n{2,}/g, "\n");
      }
      lastGearLineRef.current = targetLine;
      if (!targetLine) return cleaned;
      return cleaned ? `${targetLine}\n${cleaned}` : targetLine;
    });
  }, []);

  const previewBrowserTime = useMemo(() => {
    if (!scheduledAt || timeZone === browserTz) return null;
    try {
      const iso = zonedDateTimeToIso(scheduledAt, timeZone);
      return formatOperationDateTime(iso, lang, browserTz);
    } catch {
      return null;
    }
  }, [scheduledAt, timeZone, browserTz, lang]);

  function applyQuickTimeOffset(minutes: number) {
    const nextDate = new Date(Date.now() + minutes * 60_000);
    setScheduledAt(formatDateTimeInputValue(nextDate, timeZone));
  }

  async function createOperation() {
    if (!title.trim() || !scheduledAt || busyAction) return;
    let scheduledIso: string;
    try {
      scheduledIso = zonedDateTimeToIso(scheduledAt, timeZone);
    } catch {
      const parsed = new Date(scheduledAt);
      if (Number.isNaN(parsed.getTime())) {
        setErrorMsg(isRu ? "Некорректная дата или время сбора." : "Invalid operation date/time.");
        return;
      }
      scheduledIso = parsed.toISOString();
    }
    if (Number.isNaN(Date.parse(scheduledIso))) {
      setErrorMsg(isRu ? "Некорректная дата или время сбора." : "Invalid operation date/time.");
      return;
    }

    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: opType,
          title: title.trim(),
          targetId: targetId || undefined,
          format,
          scheduledAt: scheduledIso,
          betAmount: opType === "bizwar" ? Math.max(0, betAmount) : 0,
          notes: notes.trim() || undefined,
          createVoiceChannel,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      setTitle("");
      setIsTitleManual(false);
      setTargetId("");
      setBetAmount(0);
      lastGearLineRef.current = "";
      setNotes("");
      await refresh();
    } finally {
      setBusyAction(false);
    }
  }

  async function signupAction(opId: number, action: "join" | "reserve" | "leave", slotRole?: string) {
    if (busyAction) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: opId, action, slotRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      await refresh();
    } finally {
      setBusyAction(false);
    }
  }

  async function cancelOperation(opId: number) {
    if (busyAction) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: opId, action: "cancel" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      setConfirmCancelId(null);
      await refresh();
    } finally {
      setBusyAction(false);
    }
  }

  const modalAttendedCount = useMemo(() => {
    if (!completingOp) return 0;
    return completingOp.signups.filter((s) => attendance[s.userId] === "attended").length;
  }, [completingOp, attendance]);

  const modalPayoutPreview = useMemo(
    () =>
      calculateOperationPayout({
        totalLootUsd: outcome === "failed" ? 0 : totalLootUsd,
        clanSharePct,
        attendedCount: modalAttendedCount,
        clanDepositOverrideUsd:
          outcome === "failed" ? 0 : clanDepositOverride ?? undefined,
      }),
    [outcome, totalLootUsd, clanSharePct, modalAttendedCount, clanDepositOverride]
  );

  async function submitCompletion() {
    if (!completingOp || busyAction) return;
    const isBizwar = completingOp.type === "bizwar";
    const resolvedDeposit =
      isBizwar
        ? Math.max(0, clanDepositOverride ?? 0)
        : outcome === "failed"
        ? 0
        : modalPayoutPreview.clanShareUsd;

    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: completingOp.id,
          action: "complete",
          attendance,
          outcome: isBizwar ? (betOutcome === "won" ? "success" : "failed") : outcome,
          betOutcome: isBizwar ? betOutcome : undefined,
          rewardAmount: isBizwar && betOutcome === "won" ? Math.max(0, rewardAmount) : undefined,
          totalLootUsd: isBizwar || outcome === "failed" ? 0 : Math.max(0, totalLootUsd),
          clanSharePct: isBizwar ? 0 : clanSharePct,
          clanDepositDirtyUsd: resolvedDeposit,
          payoutWallet: isBizwar ? "dirty" : payoutWallet,
          summaryNotes: summaryNotes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error ?? (isRu ? "Ошибка запроса" : "Request failed"));
        return;
      }
      setCompletingOp(null);
      await refresh();
    } finally {
      setBusyAction(false);
    }
  }

  const opStatusLabel = (s: string) =>
    ({
      open: dict.operations.statusOpen,
      locked: dict.operations.statusLocked,
      completed: dict.operations.statusCompleted,
      cancelled: dict.operations.statusCancelled,
    })[s] ?? s;

  const betStatusLabel = (s: string) =>
    ({
      none: dict.operations.betNone,
      pending: dict.operations.betPending,
      won: dict.operations.betWon,
      refunded: dict.operations.betRefunded,
      burned: dict.operations.betBurned,
    })[s] ?? s;

  const signupStatusLabel = (s: string) =>
    ({
      joined: dict.operations.signupJoined,
      reserve: dict.operations.signupReserve,
      attended: dict.operations.signupAttended,
      noshow: dict.operations.signupNoshow,
    })[s] ?? s;

  const filtered = tab === "all" ? ops : ops.filter((o) => o.type === tab);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Crosshair className="h-6 w-6 text-hq-amber" />
            {isRu ? "Операции: Ограбления, Бизвары и Конвои" : "Operations: Heists, Bizwars & Convoys"}
          </h1>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              liveConnected
                ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
                : "border-hq-border bg-hq-surface text-slate-400"
            }`}
            title={dict.operations.liveConnected}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                liveConnected ? "bg-emerald-400 animate-pulse" : "bg-slate-500"
              }`}
            />
            {liveConnected ? (isRu ? "Live-синхр." : "Live sync") : isRu ? "Переподключение" : "Reconnecting"}
          </span>
        </div>

        <div className="flex gap-1.5">
          {(["all", "heist", "bizwar", "convoy"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold uppercase ${
                tab === t
                  ? "border-hq-amber bg-hq-amber/20 text-hq-amber"
                  : "border-hq-border bg-hq-surface text-slate-300"
              }`}
            >
              {t === "all" ? (isRu ? "Все" : "All") : dict.operations[t]}
            </button>
          ))}
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Create Operation Panel */}
      {canManageOperations(rank) && (
        <div className="rounded-xl border border-hq-border bg-hq-surface p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-hq-teal">
            <Plus className="h-4 w-4" />
            {isRu ? "Создать сбор (автопост в Discord)" : "Create Operation (Auto-syncs to Discord)"}
          </div>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            <select
              value={opType}
              onChange={(e) => {
                const next = e.target.value as "heist" | "bizwar" | "convoy";
                setOpType(next);
                setTargetId("");
                setBetAmount(0);
                if (!isTitleManual) setTitle("");
                applyGearLineToNotes("", false);
                if (next === "bizwar") setFormat("6v6");
                else setFormat("custom");
              }}
              className="rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-sm text-white"
            >
              <option value="heist">{dict.operations.heist}</option>
              <option value="bizwar">{dict.operations.bizwar}</option>
              <option value="convoy">{dict.operations.convoy}</option>
            </select>

            {opType === "heist" && (
              <select
                value={targetId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setTargetId(nextId);
                  const found = heists.find((h) => h.id === nextId) ?? null;
                  if (found) {
                    if (!isTitleManual) setTitle(isRu ? found.name_ru : found.name_en);
                    applyGearLineToNotes(buildGearLine(found), includeGearInNotes);
                  } else {
                    if (!isTitleManual) setTitle("");
                    applyGearLineToNotes("", false);
                  }
                }}
                className="rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-sm text-white"
              >
                <option value="">
                  {isRu ? `Выбрать цель (${heists.length})...` : `Select heist (${heists.length})...`}
                </option>
                {heists.map((h) => (
                  <option key={h.id} value={h.id}>
                    {isRu ? h.name_ru : h.name_en}
                  </option>
                ))}
              </select>
            )}

            {opType === "bizwar" && (
              <select
                value={targetId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setTargetId(nextId);
                  const b = businesses.find((x) => x.id === nextId);
                  if (b) {
                    if (!isTitleManual) setTitle(isRu ? b.name_ru : b.name_en);
                    setFormat(b.format as "3v3" | "6v6" | "12v12");
                    setBetAmount(b.min_bet_usd);
                  } else if (!isTitleManual) {
                    setTitle("");
                  }
                }}
                className="rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-sm text-white"
              >
                <option value="">
                  {isRu
                    ? `Выбрать бизнес (${businesses.length})...`
                    : `Select business (${businesses.length})...`}
                </option>
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    [{b.format}] {isRu ? b.name_ru : b.name_en} (${b.min_bet_usd.toLocaleString("en-US")})
                  </option>
                ))}
              </select>
            )}

            <input
              value={title}
              onChange={(e) => {
                const val = e.target.value;
                setTitle(val);
                setIsTitleManual(val.trim().length > 0);
              }}
              placeholder={isRu ? "Название вылазки..." : "Operation title..."}
              className="rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-sm text-white"
            />

            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-sm text-white"
            />
          </div>

          {/* Timezone & Quick Time Presets */}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-hq-border bg-hq-bg/70 px-3 py-2 text-xs text-slate-300">
            <Clock className="h-4 w-4 shrink-0 text-hq-teal" />
            <label className="flex items-center gap-2">
              <span className="text-slate-400">{dict.operations.timezoneLabel}:</span>
              <select
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
                className="rounded border border-hq-border bg-hq-surface px-2 py-1 text-xs text-white"
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {isRu ? tz.labelRu : tz.labelEn}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-1.5">
              {[
                { label: isRu ? "+30м" : "+30m", min: 30 },
                { label: isRu ? "+1ч" : "+1h", min: 60 },
                { label: isRu ? "+2ч" : "+2h", min: 120 },
              ].map((p) => (
                <button
                  key={p.min}
                  type="button"
                  onClick={() => applyQuickTimeOffset(p.min)}
                  className="rounded border border-hq-border bg-hq-surface px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-hq-teal"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {previewBrowserTime && (
              <span className="ml-auto text-hq-teal">
                {isRu ? "По вашему времени:" : "Your local time:"} <b>{previewBrowserTime}</b>
              </span>
            )}
          </div>

          {/* Heist Required Inventory Plaque + Notes Toggle */}
          {selectedHeist && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hq-teal/40 bg-hq-bg/80 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-200">
                <GameIcon
                  src={resolveOperationIllustration("heist", selectedHeist.id)}
                  alt={isRu ? selectedHeist.name_ru : selectedHeist.name_en}
                  width={56}
                  height={36}
                  className="border-hq-teal/40"
                  imgClassName="h-full w-full object-cover select-none"
                />
                <Backpack className="h-4 w-4 shrink-0 text-hq-teal" />
                <span className="font-semibold text-hq-teal">
                  {dict.operations.requiredGearLabel}:
                </span>
                {selectedHeist.required_tools.length > 0 ? (
                  selectedHeist.required_tools.map((t, idx) => (
                    <HeistToolChip key={`${t.name_en}-${idx}`} tool={t} isRu={isRu} />
                  ))
                ) : (
                  <span className="text-slate-400">
                    {isRu ? "Особые инструменты не требуются" : "No special tools required"}
                  </span>
                )}
              </div>
              {selectedHeist.required_tools.length > 0 && (
                <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeGearInNotes}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIncludeGearInNotes(checked);
                      applyGearLineToNotes(buildGearLine(selectedHeist), checked);
                    }}
                    className="h-4 w-4 accent-amber-500"
                  />
                  <span>{dict.operations.includeGearInNotes}</span>
                </label>
              )}
            </div>
          )}

          {/* Bizwar Info Plaque + Reminder */}
          {opType === "bizwar" && (
            <div className="space-y-2">
              {selectedBusiness && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-hq-amber/30 bg-hq-bg/80 px-3 py-2 text-xs text-slate-200">
                  <span className="rounded bg-hq-amber/20 px-2 py-0.5 font-bold text-hq-amber">
                    {selectedBusiness.format}
                  </span>
                  <span>
                    {isRu ? "Мин. ставка:" : "Min bet:"}{" "}
                    <b>${selectedBusiness.min_bet_usd.toLocaleString("en-US")}</b>
                  </span>
                  <span>
                    {isRu ? "Награда:" : "Reward:"}{" "}
                    <b className="text-emerald-400">
                      ${selectedBusiness.reward_usd.toLocaleString("en-US")}
                    </b>
                  </span>
                  {selectedBusiness.district_id && (
                    <span className="text-slate-400">
                      {isRu ? "Район:" : "District:"} {selectedBusiness.district_id}
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-950/25 p-3 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-hq-amber" />
                <span>{dict.operations.bizwarReminder}</span>
                <label className="ml-auto flex items-center gap-2">
                  <span>{isRu ? "Ставка из казны ($):" : "Treasury Bet ($):"}</span>
                  <input
                    type="number"
                    min={0}
                    value={betAmount}
                    onChange={(e) => setBetAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-28 rounded border border-hq-border bg-hq-bg px-2 py-1 text-white"
                  />
                </label>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-start gap-3">
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isRu
                  ? "Роли, инструменты или маршрут отхода..."
                  : "Roles, tools, or extraction plan..."
              }
              className="min-w-0 flex-1 rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-sm text-white"
            />
            <div className="flex flex-col items-end gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={createVoiceChannel}
                  onChange={(e) => setCreateVoiceChannel(e.target.checked)}
                  className="h-4 w-4 accent-teal-500"
                />
                <span>{isRu ? "Голосовой канал в Discord" : "Discord voice channel"}</span>
              </label>
              <button
                onClick={createOperation}
                disabled={busyAction}
                className="rounded-lg bg-hq-amber px-5 py-2.5 text-sm font-bold text-slate-950 hover:opacity-90 disabled:opacity-50"
              >
                {isRu ? "Опубликовать сбор" : "Launch Operation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Operations List */}
      <div className="grid gap-4 md:grid-cols-2">
        {filtered.map((op) => {
          const mySignup = op.signups.find((s) => s.userId === userId);
          const heistMeta = op.targetId ? heists.find((h) => h.id === op.targetId) : null;
          const opIllustration = resolveOperationIllustration(op.type, op.targetId);

          return (
            <div key={op.id} className="rounded-xl border border-hq-border bg-hq-surface p-5 space-y-3">
              <div className="relative flex items-start justify-between gap-3 overflow-hidden rounded-lg">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-hq-amber/20 px-2 py-0.5 text-[11px] font-bold uppercase text-hq-amber">
                      {dict.operations[op.type]} · {op.format}
                    </span>
                    {op.status === "completed" && op.outcome && (
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${
                          op.outcome === "success"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-red-500/20 text-red-300"
                        }`}
                      >
                        {op.outcome === "success"
                          ? dict.operations.outcomeSuccess
                          : dict.operations.outcomeFailed}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 text-lg font-bold text-white">{op.title}</h3>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                    <span>{formatOperationDateTime(op.scheduledAt, lang, browserTz)}</span>
                    <span>·</span>
                    <span className="uppercase text-hq-teal">{opStatusLabel(op.status)}</span>
                    {op.betAmount > 0 && (
                      <span>
                        · {isRu ? "Ставка" : "Bet"} ${op.betAmount.toLocaleString("en-US")} (
                        {betStatusLabel(op.betStatus)})
                      </span>
                    )}
                    {op.discordVoiceChannelId && op.status === "open" && guildId && (
                      <a
                        href={`https://discord.com/channels/${guildId}/${op.discordVoiceChannelId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-hq-teal/40 bg-hq-teal/10 px-2 py-0.5 text-[11px] font-semibold text-hq-teal hover:bg-hq-teal/20"
                      >
                        <Headphones className="h-3 w-3" />
                        {isRu ? "Войс" : "Voice"}
                      </a>
                    )}
                  </div>
                </div>

                <div className="relative shrink-0 overflow-hidden rounded-lg border border-hq-border/80 bg-hq-bg/80">
                  <GameIcon
                    src={opIllustration}
                    alt={op.title}
                    width={76}
                    height={48}
                    framed={false}
                    imgClassName="h-full w-full object-cover opacity-85 select-none"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-hq-surface/60 via-transparent to-transparent" />
                </div>
              </div>

              {heistMeta && heistMeta.required_tools.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-hq-border bg-hq-bg p-2.5 text-xs text-slate-300">
                  <b className="mr-1 text-slate-200">{isRu ? "Инструменты:" : "Gear:"}</b>
                  {heistMeta.required_tools.map((t, idx) => (
                    <HeistToolChip key={`${t.name_en}-${idx}`} tool={t} isRu={isRu} />
                  ))}
                </div>
              )}

              {op.notes && <p className="whitespace-pre-line text-xs text-slate-300">{op.notes}</p>}

              {op.status === "completed" &&
                (op.totalLootUsd > 0 || op.clanShareUsd > 0 || op.summaryNotes) && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-2.5 text-xs text-slate-200 space-y-1">
                    {op.totalLootUsd > 0 ? (
                      <div>
                        {isRu ? "Добыча:" : "Loot:"}{" "}
                        <b>${op.totalLootUsd.toLocaleString("en-US")}</b> ·{" "}
                        {isRu ? `Казна (${op.clanSharePct}%):` : `Clan (${op.clanSharePct}%):`}{" "}
                        <b className="text-hq-amber">
                          ${op.clanShareUsd.toLocaleString("en-US")}
                        </b>{" "}
                        ({op.payoutWallet === "clean" ? dict.operations.walletClean : dict.operations.walletDirty}) ·{" "}
                        {isRu ? "На бойца:" : "Per member:"}{" "}
                        <b className="text-emerald-300">
                          ${op.perMemberShareUsd.toLocaleString("en-US")}
                        </b>
                      </div>
                    ) : (
                      op.clanShareUsd > 0 && (
                        <div>
                          {isRu ? "В казну:" : "Treasury:"}{" "}
                          <b className="text-hq-amber">${op.clanShareUsd.toLocaleString("en-US")}</b>
                        </div>
                      )
                    )}
                    {op.summaryNotes && <div className="text-slate-300">{op.summaryNotes}</div>}
                  </div>
                )}

              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-400">
                  {isRu ? `Участники (${op.signups.length})` : `Roster (${op.signups.length})`}
                </div>
                {op.signups.map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-xs">
                    <span className="text-slate-200">
                      {s.displayName}{" "}
                      <span className="text-slate-500">
                        ({s.slotRole} · {signupStatusLabel(s.status)})
                      </span>
                    </span>
                    {s.rankWarning && (
                      <span className="flex items-center gap-1 text-amber-400" title={dict.ranks.recruitWarning}>
                        <ShieldAlert className="h-3.5 w-3.5" /> Recruit!
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {op.status === "open" && (
                <div className="flex flex-wrap gap-2 border-t border-hq-border pt-3">
                  <button
                    onClick={() =>
                      signupAction(
                        op.id,
                        "join",
                        op.type === "convoy" ? "Cover / Carrier" : "Fighter"
                      )
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      mySignup?.status === "joined"
                        ? "bg-green-700 text-white"
                        : "bg-hq-card text-slate-200 hover:bg-green-700/60"
                    }`}
                  >
                    {isRu ? "Иду в основу" : "Join"}
                  </button>
                  <button
                    onClick={() => signupAction(op.id, "reserve")}
                    className="rounded-lg bg-hq-card px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-hq-border"
                  >
                    {isRu ? "В запас" : "Reserve"}
                  </button>
                  {mySignup && (
                    <button
                      onClick={() => signupAction(op.id, "leave")}
                      className="rounded-lg border border-hq-border px-3 py-1.5 text-xs text-slate-400"
                    >
                      {isRu ? "Выйти" : "Leave"}
                    </button>
                  )}

                  {canManageOperations(rank) && (
                    confirmCancelId === op.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => cancelOperation(op.id)}
                          className="flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {isRu ? "Точно удалить?" : "Confirm delete"}
                        </button>
                        <button
                          onClick={() => setConfirmCancelId(null)}
                          className="rounded-lg border border-hq-border px-2 py-1.5 text-xs text-slate-400 hover:text-white"
                        >
                          {dict.common.cancel}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmCancelId(op.id)}
                        className="flex items-center gap-1 rounded-lg border border-red-500/40 px-2.5 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-950/40"
                        title={
                          isRu
                            ? "Отменить сбор, удалить из БД и из Discord"
                            : "Cancel operation, delete from DB & Discord"
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {isRu ? "Отменить" : "Cancel"}
                      </button>
                    )
                  )}

                  {canManageOperations(rank) && (
                    <button
                      onClick={() => {
                        setCompletingOp(op);
                        const initAtt: Record<number, "attended" | "noshow" | "skip"> = {};
                        for (const s of op.signups) {
                          initAtt[s.userId] = s.status === "reserve" ? "skip" : "attended";
                        }
                        setAttendance(initAtt);
                        setOutcome("success");
                        setBetOutcome("won");
                        const biz = op.targetId ? businesses.find((b) => b.id === op.targetId) : null;
                        setRewardAmount(biz?.reward_usd ?? 250_000);
                        setTotalLootUsd(0);
                        setClanSharePct(20);
                        setClanDepositOverride(null);
                        setPayoutWallet("dirty");
                        setSummaryNotes("");
                      }}
                      className="ml-auto flex items-center gap-1 rounded-lg bg-hq-teal px-3 py-1.5 text-xs font-bold text-slate-950"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isRu ? "Закрыть и начислить репу" : "Complete & Score Rep"}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Completion Modal */}
      {completingOp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-hq-border bg-hq-surface p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">
              {isRu ? `Итоги: ${completingOp.title}` : `Complete: ${completingOp.title}`}
            </h3>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              <div className="text-xs font-semibold text-slate-400">
                {isRu ? "Явка (начисляет репутацию участникам):" : "Attendance (awards member reputation):"}
              </div>
              {completingOp.signups.map((s) => (
                <div key={s.userId} className="flex items-center justify-between text-sm">
                  <span>{s.displayName}</span>
                  <select
                    value={attendance[s.userId] ?? (s.status === "reserve" ? "skip" : "attended")}
                    onChange={(e) =>
                      setAttendance({
                        ...attendance,
                        [s.userId]: e.target.value as "attended" | "noshow" | "skip",
                      })
                    }
                    className="rounded border border-hq-border bg-hq-bg px-2 py-1 text-xs"
                  >
                    <option value="attended">{isRu ? "Пришёл (+Rep)" : "Attended (+Rep)"}</option>
                    <option value="noshow">{isRu ? "Прогул (−Rep)" : "No-show (−Rep)"}</option>
                    <option value="skip">{isRu ? "Запас / не учитывать (0 Rep)" : "Reserve / Skip (0 Rep)"}</option>
                  </select>
                </div>
              ))}
            </div>

            {completingOp.type === "bizwar" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="block">
                    <span>{isRu ? "Исход ставки бизвара" : "Bet Outcome"}</span>
                    <select
                      value={betOutcome}
                      onChange={(e) => setBetOutcome(e.target.value as "won" | "refunded" | "burned")}
                      className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1.5 text-white"
                    >
                      <option value="won">{isRu ? "Победа (возврат + награда)" : "Won (+Reward)"}</option>
                      <option value="refunded">{isRu ? "Отозвана (возврат)" : "Refunded"}</option>
                      <option value="burned">{isRu ? "Проигран аукцион/бой (сгорела)" : "Burned"}</option>
                    </select>
                  </label>
                  {betOutcome === "won" && (
                    <label className="block">
                      <span>{isRu ? "Награда ($)" : "Reward ($)"}</span>
                      <input
                        type="number"
                        min={0}
                        value={rewardAmount}
                        onChange={(e) => setRewardAmount(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1.5 text-white"
                      />
                    </label>
                  )}
                </div>
                <label className="block text-xs">
                  <span>{isRu ? "Доп. доля в казну ($)" : "Extra Treasury Deposit ($)"}</span>
                  <input
                    type="number"
                    min={0}
                    value={clanDepositOverride ?? 0}
                    onChange={(e) => setClanDepositOverride(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex gap-2">
                  {(["success", "failed"] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setOutcome(val);
                        if (val === "failed") setClanDepositOverride(0);
                        else setClanDepositOverride(null);
                      }}
                      className={`flex-1 rounded-lg border py-2 font-bold uppercase ${
                        outcome === val
                          ? val === "success"
                            ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                            : "border-red-500 bg-red-500/20 text-red-300"
                          : "border-hq-border bg-hq-bg text-slate-400"
                      }`}
                    >
                      {val === "success"
                        ? dict.operations.outcomeSuccess
                        : dict.operations.outcomeFailed}
                    </button>
                  ))}
                </div>

                {outcome === "success" && (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span>{dict.operations.totalLootLabel}</span>
                        <input
                          type="number"
                          min={0}
                          value={totalLootUsd}
                          onChange={(e) => {
                            setTotalLootUsd(Math.max(0, Number(e.target.value) || 0));
                            setClanDepositOverride(null);
                          }}
                          className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
                        />
                      </label>
                      <label className="block">
                        <span>{dict.operations.clanSharePctLabel}</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={clanSharePct}
                          onChange={(e) => {
                            setClanSharePct(Math.min(100, Math.max(0, Number(e.target.value) || 0)));
                            setClanDepositOverride(null);
                          }}
                          className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
                        />
                      </label>
                      <label className="block">
                        <span>{dict.operations.payoutWalletLabel}</span>
                        <select
                          value={payoutWallet}
                          onChange={(e) => setPayoutWallet(e.target.value as "dirty" | "clean")}
                          className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1.5 text-white"
                        >
                          <option value="dirty">{dict.operations.walletDirty}</option>
                          <option value="clean">{dict.operations.walletClean}</option>
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-3 rounded-lg border border-hq-border bg-hq-bg p-3">
                      <label className="block">
                        <span className="text-slate-400">
                          {isRu ? "В казну (можно поправить):" : "To treasury (editable):"}
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={modalPayoutPreview.clanShareUsd}
                          onChange={(e) => setClanDepositOverride(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-1 w-full rounded border border-hq-border bg-hq-surface px-2 py-1 font-bold text-hq-amber"
                        />
                      </label>
                      <div className="flex flex-col justify-center">
                        <span className="text-slate-400">
                          {isRu
                            ? `На бойца (${modalAttendedCount} чел.):`
                            : `Per attendee (${modalAttendedCount}):`}
                        </span>
                        <span className="mt-1 text-base font-bold text-emerald-400">
                          ${modalPayoutPreview.perMemberShareUsd.toLocaleString("en-US")}
                        </span>
                      </div>
                    </div>
                  </>
                )}

                <label className="block">
                  <span>{dict.operations.summaryNotesLabel}</span>
                  <input
                    value={summaryNotes}
                    onChange={(e) => setSummaryNotes(e.target.value)}
                    placeholder={
                      isRu
                        ? "Например: вынесли 2 мешка золота, ушли на катере..."
                        : "e.g. Secured 2 gold bags, extracted by boat..."
                    }
                    className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
                  />
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setCompletingOp(null)}
                className="rounded-lg border border-hq-border px-4 py-2 text-xs text-slate-300"
              >
                {dict.common.cancel}
              </button>
              <button
                onClick={submitCompletion}
                disabled={busyAction}
                className="rounded-lg bg-hq-amber px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
              >
                {dict.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
