"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import {
  canKickMembers,
  canManageMemberTarget,
  canManagePermabans,
  canTriggerWipe,
  getAssignableRanks,
  getDict,
  type ClanRank,
  type SupportedLang,
  type TrustTier,
} from "@robrun/shared";
import { GameIcon } from "@/components/ui/GameIcon";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

interface RosterMember {
  id: number;
  discordId: string;
  displayName: string;
  rank: ClanRank;
  jailYears: number;
  veteranEligible: boolean;
  allTimeRep: number;
  seasonRep: number;
  opsAttended: number;
  opsMissed: number;
  treasuryContributed: number;
  trustTier: TrustTier;
  promotionHint: boolean;
}

interface ArchivedSeason {
  id: number;
  seasonNumber: number;
  serverName: string;
  endedAt: string | null;
  summaryJson: {
    topMembers?: Array<{ displayName: string; seasonRep: number; opsAttended: number }>;
  } | null;
}

interface StreamRow {
  id: number;
  userId: number;
  platform: string;
  handle: string;
  channelUrl: string;
  isLive: boolean;
  ownerRank?: ClanRank;
}

interface ExcludedMemberRow {
  id: number;
  discordId: string;
  displayName: string;
  username: string;
  rank: string;
  kickedAt: string | null;
  kickReason: string | null;
  kickedByName: string | null;
  bannedAt: string | null;
  banReason: string | null;
  bannedByName: string | null;
}

interface ClanApplicationRow {
  id: number;
  applicantDiscordId: string;
  applicantUsername: string;
  applicantDisplayName: string;
  inGameNick: string;
  hoursAndVeteran: string;
  playstyleAndPrime: string;
  referralNote: string | null;
  status: "pending" | "approved" | "rejected";
  assignedRank: string | null;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  kickHistory?: {
    kickCount: number;
    lastKickReason: string | null;
    lastKickAt: string | null;
    lastKickedByName: string | null;
    isBanned: boolean;
  };
}

export function RosterClient({ lang }: { lang: SupportedLang }) {
  const isRu = lang === "ru";
  const dict = getDict(lang);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [excludedMembers, setExcludedMembers] = useState<ExcludedMemberRow[]>([]);
  const [showExcluded, setShowExcluded] = useState(false);
  const [archived, setArchived] = useState<ArchivedSeason[]>([]);
  const [streams, setStreams] = useState<StreamRow[]>([]);
  const [streamsEnabled, setStreamsEnabled] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ id: number; rank: ClanRank; jailYears: number; veteranEligible: boolean } | null>(null);
  const [pendingApps, setPendingApps] = useState<ClanApplicationRow[]>([]);
  const [recentApps, setRecentApps] = useState<ClanApplicationRow[]>([]);
  const [appBusyId, setAppBusyId] = useState<number | null>(null);
  const [rejectingAppId, setRejectingAppId] = useState<number | null>(null);
  const [rejectingMode, setRejectingMode] = useState<"reject" | "reject_ban">("reject");
  const [rejectReason, setRejectReason] = useState("");
  const [statusMessage, setStatusMessage] = useState<{ type: "error" | "ok"; text: string } | null>(null);

  // Inline kick / ban / wipe confirmation state
  const [busy, setBusy] = useState(false);
  const [confirmKickUserId, setConfirmKickUserId] = useState<number | null>(null);
  const [kickReasonInput, setKickReasonInput] = useState("");
  const [kickPermanent, setKickPermanent] = useState(false);
  const [confirmPermabanUserId, setConfirmPermabanUserId] = useState<number | null>(null);
  const [permabanReasonInput, setPermabanReasonInput] = useState("");
  const [confirmWipe, setConfirmWipe] = useState(false);

  // Self profile & wipe state
  const [myJailYears, setMyJailYears] = useState(0);
  const [myVeteran, setMyVeteran] = useState(false);
  const profileInitializedRef = useRef(false);
  const [nextServerName, setNextServerName] = useState("");
  const [streamPlatform, setStreamPlatform] = useState<"twitch" | "youtube" | "kick">("twitch");
  const [streamHandle, setStreamHandle] = useState("");
  const [streamUrl, setStreamUrl] = useState("");

  const refresh = useCallback(async () => {
    const r = await fetch("/api/roster");
    if (!r.ok) return;
    const data = await r.json();
    setRoster(data.roster || []);
    setExcludedMembers(data.excludedMembers || []);
    setArchived(data.archivedSeasons || []);
    setStreams(data.streams || []);
    setStreamsEnabled(Boolean(data.streamsEnabled));
    if (data.currentUser) {
      setCurrentUser(data.currentUser);
      if (!profileInitializedRef.current) {
        setMyJailYears(data.currentUser.jailYears || 0);
        setMyVeteran(Boolean(data.currentUser.veteranEligible));
        profileInitializedRef.current = true;
      }
      if (canKickMembers(data.currentUser.rank)) {
        const appsR = await fetch("/api/applications");
        if (appsR.ok) {
          const appsData = await appsR.json();
          setPendingApps(appsData.pending || []);
          setRecentApps(appsData.recent || []);
        }
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimeRefresh(["applications", "roster", "season"], refresh);

  async function saveSelfProfile() {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/roster", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jailYears: myJailYears, veteranEligible: myVeteran }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({ type: "error", text: data.error || (isRu ? "Ошибка запроса" : "Request failed") });
        return;
      }
      setStatusMessage({ type: "ok", text: isRu ? "Профиль сохранён." : "Profile saved." });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function changeRank(userId: number, rank: ClanRank) {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/roster", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, rank }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({ type: "error", text: data.error || (isRu ? "Ошибка запроса" : "Request failed") });
        return;
      }
      if (data.discordRoleSynced === false) {
        setStatusMessage({
          type: "error",
          text: isRu
            ? `Ранг в БД обновлён, но роль в Discord не синхронизирована: ${data.syncError || "ошибка моста"}`
            : `Rank updated in DB, but Discord role sync failed: ${data.syncError || "bridge error"}`,
        });
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function reviewApplication(
    applicationId: number,
    decision: "approve" | "reject" | "reject_ban",
    assignedRank?: "recruit" | "fighter",
    reason?: string
  ) {
    if (decision === "reject_ban" && (!reason || reason.trim().length < 2)) {
      setStatusMessage({
        type: "error",
        text: isRu ? "Для перманентного бана укажите причину (минимум 2 символа)." : "Ban requires a reason (min 2 chars).",
      });
      return;
    }
    setAppBusyId(applicationId);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, decision, assignedRank, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({
          type: "error",
          text: data.error || (isRu ? "Не удалось обработать заявку" : "Failed to review application"),
        });
      } else {
        setRejectingAppId(null);
        setRejectReason("");
        setStatusMessage({
          type: "ok",
          text:
            decision === "approve"
              ? isRu
                ? `Заявка #${applicationId} одобрена (${assignedRank}).`
                : `Application #${applicationId} approved (${assignedRank}).`
              : decision === "reject_ban"
              ? isRu
                ? `Заявка #${applicationId} отклонена с перманентным баном.`
                : `Application #${applicationId} rejected & permanently banned.`
              : isRu
              ? `Заявка #${applicationId} отклонена.`
              : `Application #${applicationId} rejected.`,
        });
      }
      await refresh();
    } finally {
      setAppBusyId(null);
    }
  }

  async function executeKick(targetUserId: number) {
    const trimmed = kickReasonInput.trim();
    if (trimmed.length < 2 || busy) {
      setStatusMessage({
        type: "error",
        text: isRu ? "Укажите причину исключения (минимум 2 символа)." : "Kick reason is required (min 2 chars).",
      });
      return;
    }
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: kickPermanent ? "permaban" : "kick",
          targetUserId,
          reason: trimmed,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({ type: "error", text: data.error || (isRu ? "Ошибка запроса" : "Request failed") });
        return;
      }
      setConfirmKickUserId(null);
      setKickReasonInput("");
      setKickPermanent(false);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function executePermaban(targetUserId: number) {
    const trimmed = permabanReasonInput.trim();
    if (trimmed.length < 2 || busy) {
      setStatusMessage({
        type: "error",
        text: isRu ? "Укажите причину бана (минимум 2 символа)." : "Ban reason is required (min 2 chars).",
      });
      return;
    }
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "permaban", targetUserId, reason: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({ type: "error", text: data.error || (isRu ? "Ошибка запроса" : "Request failed") });
        return;
      }
      setConfirmPermabanUserId(null);
      setPermabanReasonInput("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function executeUnban(targetUserId: number) {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unban", targetUserId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({ type: "error", text: data.error || (isRu ? "Ошибка запроса" : "Request failed") });
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function triggerWipe() {
    if (!nextServerName.trim() || busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/season", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newServerName: nextServerName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({ type: "error", text: data.error || (isRu ? "Ошибка запроса" : "Request failed") });
        return;
      }
      setNextServerName("");
      setConfirmWipe(false);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function saveStream() {
    const trimmedUrl = streamUrl.trim();
    if (!trimmedUrl || busy) return;
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setStatusMessage({
        type: "error",
        text: isRu ? "Ссылка на канал должна начинаться с http:// или https://" : "Channel URL must start with http:// or https://",
      });
      return;
    }
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_stream",
          platform: streamPlatform,
          handle: streamHandle.trim() || undefined,
          channelUrl: trimmedUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({ type: "error", text: data.error || (isRu ? "Ошибка запроса" : "Request failed") });
        return;
      }
      setStreamUrl("");
      setStreamHandle("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleStreamLive(streamId: number, isLive: boolean) {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_stream", streamId, isLive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage({ type: "error", text: data.error || (isRu ? "Ошибка запроса" : "Request failed") });
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const myRank = currentUser?.rank ?? "recruit";

  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
        <Users className="h-6 w-6 text-hq-amber" />
        {isRu ? `Состав клана (${roster.length}) и Репутация` : `Clan Roster (${roster.length}) & Reputation`}
      </h1>

      {statusMessage && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            statusMessage.type === "error"
              ? "border-red-500/40 bg-red-950/50 text-red-200"
              : "border-green-500/40 bg-green-950/50 text-green-200"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Officer+ Recruitment Applications Queue */}
      {canKickMembers(myRank) && (
        <div className="rounded-xl border border-hq-amber/30 bg-hq-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-hq-amber">
              <UserCheck className="h-4 w-4" />
              {dict.applications.sectionTitle}
            </h2>
            <span className="rounded-full bg-hq-amber/15 px-3 py-0.5 text-xs font-semibold text-hq-amber">
              {dict.applications.pendingCount}: {pendingApps.length}
            </span>
          </div>

          {pendingApps.length === 0 ? (
            <p className="text-xs text-slate-400">{dict.applications.emptyPending}</p>
          ) : (
            <div className="space-y-3">
              {pendingApps.map((app) => (
                <div
                  key={app.id}
                  className="rounded-lg border border-hq-border bg-hq-card p-4 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white text-sm">
                        #{app.id} · {app.applicantDisplayName}
                      </span>{" "}
                      <span className="text-slate-400">
                        (@{app.applicantUsername} · {app.applicantDiscordId})
                      </span>
                    </div>
                    <span className="text-slate-400">
                      {new Date(app.createdAt).toLocaleString(isRu ? "ru-RU" : "en-US")}
                    </span>
                  </div>

                  <div className="grid gap-2 md:grid-cols-2 text-slate-200">
                    <div>
                      <span className="text-slate-400">{dict.applications.inGameNick}: </span>
                      <b>{app.inGameNick}</b>
                    </div>
                    <div>
                      <span className="text-slate-400">{dict.applications.hoursAndVeteran}: </span>
                      <b>{app.hoursAndVeteran}</b>
                    </div>
                    <div className="md:col-span-2">
                      <span className="text-slate-400">{dict.applications.playstyleAndPrime}: </span>
                      {app.playstyleAndPrime}
                    </div>
                    {app.referralNote && (
                      <div className="md:col-span-2">
                        <span className="text-slate-400">{dict.applications.referralNote}: </span>
                        {app.referralNote}
                      </div>
                    )}
                  </div>

                  {app.kickHistory && app.kickHistory.kickCount > 0 && (
                    <div className="flex items-start gap-2 rounded border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-amber-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-hq-amber" />
                      <div>
                        <div className="font-bold">
                          {isRu
                            ? `Ранее исключался: ${app.kickHistory.kickCount} раз(а)`
                            : `Previously kicked: ${app.kickHistory.kickCount} time(s)`}
                        </div>
                        {app.kickHistory.lastKickReason && (
                          <div className="text-[11px] text-amber-100/90">
                            {isRu ? "Последняя причина:" : "Last reason:"} {app.kickHistory.lastKickReason}
                            {app.kickHistory.lastKickedByName ? ` (${app.kickHistory.lastKickedByName})` : ""}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      disabled={appBusyId === app.id}
                      onClick={() => reviewApplication(app.id, "approve", "recruit")}
                      className="flex items-center gap-1 rounded bg-green-600 px-3 py-1.5 font-bold text-white hover:bg-green-500 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {dict.applications.approveRecruit}
                    </button>
                    <button
                      disabled={appBusyId === app.id}
                      onClick={() => reviewApplication(app.id, "approve", "fighter")}
                      className="flex items-center gap-1 rounded bg-hq-teal px-3 py-1.5 font-bold text-slate-950 hover:opacity-90 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {dict.applications.approveFighter}
                    </button>
                    <button
                      disabled={appBusyId === app.id}
                      onClick={() => {
                        setRejectingAppId(rejectingAppId === app.id && rejectingMode === "reject" ? null : app.id);
                        setRejectingMode("reject");
                        setRejectReason("");
                      }}
                      className="flex items-center gap-1 rounded border border-red-500/50 px-3 py-1.5 font-semibold text-red-300 hover:bg-red-950/60 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      {dict.applications.reject}
                    </button>
                    {canManagePermabans(myRank) && (
                      <button
                        disabled={appBusyId === app.id}
                        onClick={() => {
                          setRejectingAppId(rejectingAppId === app.id && rejectingMode === "reject_ban" ? null : app.id);
                          setRejectingMode("reject_ban");
                          setRejectReason("");
                        }}
                        className="flex items-center gap-1 rounded border border-red-700 bg-red-950/60 px-3 py-1.5 font-semibold text-red-200 hover:bg-red-900/80 disabled:opacity-50"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        {isRu ? "Отклонить + Пермбан" : "Reject & Permaban"}
                      </button>
                    )}
                  </div>

                  {rejectingAppId === app.id && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-hq-border/60">
                      <input
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder={
                          rejectingMode === "reject_ban"
                            ? isRu
                              ? "Причина перманентного бана (обязательно, 2–300 символов)..."
                              : "Permanent ban reason (required, 2–300 chars)..."
                            : dict.applications.rejectReasonPrompt
                        }
                        maxLength={300}
                        className="min-w-0 flex-1 rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white"
                      />
                      <button
                        disabled={
                          appBusyId === app.id ||
                          (rejectingMode === "reject_ban" && rejectReason.trim().length < 2)
                        }
                        onClick={() =>
                          reviewApplication(
                            app.id,
                            rejectingMode,
                            undefined,
                            rejectReason.trim() || undefined
                          )
                        }
                        className="rounded bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-500 disabled:opacity-50"
                      >
                        {rejectingMode === "reject_ban"
                          ? isRu
                            ? "Забанить"
                            : "Permaban"
                          : dict.common.confirm}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {recentApps.length > 0 && (
            <div className="pt-2 border-t border-hq-border/60 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {dict.applications.recentHistory}
              </div>
              <div className="grid gap-1.5 max-h-48 overflow-y-auto">
                {recentApps.map((app) => (
                  <div
                    key={app.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-hq-border/60 bg-hq-bg px-3 py-1.5 text-[11px]"
                  >
                    <span className="text-slate-200">
                      <b>#{app.id}</b> {app.applicantDisplayName} ({app.inGameNick})
                    </span>
                    <span
                      className={
                        app.status === "approved" ? "text-green-400 font-semibold" : "text-red-400 font-semibold"
                      }
                    >
                      {app.status === "approved"
                        ? `${dict.applications.statusApproved} (${app.assignedRank ?? "recruit"})`
                        : `${dict.applications.statusRejected}${app.rejectionReason ? `: ${app.rejectionReason}` : ""}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Self Profile: Jail Years & Veteran/Prime */}
      <div className="rounded-xl border border-hq-border bg-hq-surface p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-hq-teal">
          <ShieldCheck className="h-4 w-4" />
          {isRu ? "Мой профиль (переживает вайпы)" : "My Persistent Profile"}
        </h2>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-slate-300">{isRu ? "Срок отсидки (лет):" : "Jail Years:"}</span>
            <input
              type="number"
              min={0}
              value={myJailYears}
              onChange={(e) => setMyJailYears(Math.max(0, Math.trunc(Number(e.target.value) || 0)))}
              className="w-24 rounded border border-hq-border bg-hq-bg px-2.5 py-1 text-white"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-200">
            <input
              type="checkbox"
              checked={myVeteran}
              onChange={(e) => setMyVeteran(e.target.checked)}
            />
            <span>{isRu ? "Допуск на Veteran (прайм) серверы" : "Veteran / Prime Server Eligible"}</span>
          </label>
          <button
            onClick={saveSelfProfile}
            disabled={busy}
            className="rounded-lg bg-hq-teal px-4 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
          >
            {dict.common.save}
          </button>
        </div>
      </div>

      {/* Roster Table */}
      <div className="rounded-xl border border-hq-border bg-hq-surface p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-hq-border text-slate-400">
              <tr>
                <th className="py-2">{isRu ? "Боец" : "Member"}</th>
                <th>{isRu ? "Ранг" : "Rank"}</th>
                <th>{isRu ? "Доверие" : "Trust"}</th>
                <th>{isRu ? "Реп (Сезон / Всего)" : "Rep (Season / Total)"}</th>
                <th>{isRu ? "Явка / Прогулы" : "Ops / Miss"}</th>
                <th>{isRu ? "Veteran / Срок" : "Veteran / Jail"}</th>
                <th>{isRu ? "Действия" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hq-border/50">
              {roster.map((m) => {
                const canManageTarget = canManageMemberTarget(
                  myRank,
                  m.rank,
                  m.id === currentUser?.id
                );
                const assignable = getAssignableRanks(myRank);
                return (
                <tr key={m.id}>
                  <td className="py-2.5 font-semibold text-white">
                    {m.displayName}
                    {m.promotionHint && (
                      <div className="mt-0.5 flex items-center gap-1 text-[11px] text-hq-amber">
                        <Sparkles className="h-3 w-3" />
                        {isRu ? "Готов к повышению до Бойца!" : "Ready for Fighter promotion!"}
                      </div>
                    )}
                  </td>
                  <td>
                    {canManageTarget && assignable.length > 0 ? (
                      <select
                        value={m.rank}
                        disabled={busy}
                        onChange={(e) => changeRank(m.id, e.target.value as ClanRank)}
                        className="rounded border border-hq-border bg-hq-bg px-2 py-1 text-white disabled:opacity-50"
                      >
                        {assignable.map((r) => (
                          <option key={r} value={r}>
                            {dict.ranks[r]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-hq-teal">{dict.ranks[m.rank]}</span>
                    )}
                  </td>
                  <td>
                    <span className="rounded bg-hq-card px-2 py-0.5 text-slate-200">
                      {dict.trustTiers[m.trustTier]}
                    </span>
                  </td>
                  <td className="font-mono">
                    <span className="text-hq-amber">{m.seasonRep}</span> /{" "}
                    <span className="text-hq-green">{m.allTimeRep}</span>
                  </td>
                  <td className="font-mono">
                    {m.opsAttended} / <span className={m.opsMissed > 0 ? "text-red-400" : ""}>{m.opsMissed}</span>
                  </td>
                  <td>
                    {m.veteranEligible ? "Veteran" : "Standard"} · {m.jailYears}y
                  </td>
                  <td>
                    {canManageTarget && (
                      confirmKickUserId === m.id ? (
                        <div className="space-y-1.5 rounded border border-red-500/40 bg-hq-bg p-2">
                          <input
                            value={kickReasonInput}
                            onChange={(e) => setKickReasonInput(e.target.value)}
                            placeholder={isRu ? "Причина (обязательно)..." : "Reason (required)..."}
                            maxLength={300}
                            className="w-full min-w-[180px] rounded border border-hq-border bg-hq-surface px-2 py-1 text-xs text-white"
                          />
                          {canManagePermabans(myRank) && m.rank !== "leader" && (
                            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-red-300">
                              <input
                                type="checkbox"
                                checked={kickPermanent}
                                onChange={(e) => setKickPermanent(e.target.checked)}
                              />
                              <span>{isRu ? "Перманентный бан в Discord" : "Permaban from Discord"}</span>
                            </label>
                          )}
                          <div className="flex items-center gap-1.5">
                            <button
                              disabled={busy || kickReasonInput.trim().length < 2}
                              onClick={() => executeKick(m.id)}
                              className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-500 disabled:opacity-50"
                            >
                              {kickPermanent
                                ? isRu
                                  ? "Забанить"
                                  : "Permaban"
                                : isRu
                                ? "Подтвердить кик"
                                : "Confirm kick"}
                            </button>
                            <button
                              onClick={() => {
                                setConfirmKickUserId(null);
                                setKickReasonInput("");
                                setKickPermanent(false);
                              }}
                              className="rounded border border-hq-border px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                            >
                              {dict.common.cancel}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setConfirmKickUserId(m.id);
                            setKickReasonInput("");
                            setKickPermanent(false);
                          }}
                          className="flex items-center gap-1 rounded border border-red-500/40 px-2 py-1 text-red-400 hover:bg-red-950/60"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          {isRu ? "Кик" : "Kick"}
                        </button>
                      )
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Excluded & Banned History (Officer+) */}
      {canKickMembers(myRank) && (
        <div className="rounded-xl border border-hq-border bg-hq-surface p-5 space-y-3">
          <button
            type="button"
            onClick={() => setShowExcluded((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="flex items-center gap-2 text-sm font-bold text-slate-200">
              <Ban className="h-4 w-4 text-red-400" />
              {isRu
                ? `Исключённые и забаненные (${excludedMembers.length})`
                : `Kicked & Banned History (${excludedMembers.length})`}
            </span>
            {showExcluded ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {showExcluded && (
            excludedMembers.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isRu ? "Записей об исключении или бане пока нет." : "No kicked or banned records yet."}
              </p>
            ) : (
              <div className="space-y-2">
                {excludedMembers.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hq-border bg-hq-card px-3 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-white">
                        {ex.displayName}{" "}
                        <span className="font-normal text-slate-400">
                          (@{ex.username} · {ex.discordId})
                        </span>
                        {ex.bannedAt && (
                          <span className="ml-2 rounded bg-red-600/30 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                            {isRu ? "ПЕРМБАН" : "PERMABANNED"}
                          </span>
                        )}
                      </div>
                      {ex.kickReason && (
                        <div className="text-slate-300">
                          <span className="text-slate-400">{isRu ? "Кик:" : "Kick:"}</span> {ex.kickReason}
                          {ex.kickedByName ? ` · ${ex.kickedByName}` : ""}
                          {ex.kickedAt ? ` · ${new Date(ex.kickedAt).toLocaleString(isRu ? "ru-RU" : "en-US")}` : ""}
                        </div>
                      )}
                      {ex.banReason && (
                        <div className="text-red-300">
                          <span className="text-red-400">{isRu ? "Бан:" : "Ban:"}</span> {ex.banReason}
                          {ex.bannedByName ? ` · ${ex.bannedByName}` : ""}
                          {ex.bannedAt ? ` · ${new Date(ex.bannedAt).toLocaleString(isRu ? "ru-RU" : "en-US")}` : ""}
                        </div>
                      )}
                    </div>

                    {canManagePermabans(myRank) && ex.rank !== "leader" && (
                      <div className="flex items-center gap-2">
                        {ex.bannedAt ? (
                          <button
                            disabled={busy}
                            onClick={() => executeUnban(ex.id)}
                            className="rounded border border-emerald-500/40 px-2.5 py-1 font-semibold text-emerald-300 hover:bg-emerald-950/50 disabled:opacity-50"
                          >
                            {isRu ? "Разбанить" : "Unban"}
                          </button>
                        ) : confirmPermabanUserId === ex.id ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              value={permabanReasonInput}
                              onChange={(e) => setPermabanReasonInput(e.target.value)}
                              placeholder={isRu ? "Причина пермбана..." : "Permaban reason..."}
                              maxLength={300}
                              className="w-44 rounded border border-hq-border bg-hq-bg px-2 py-1 text-white"
                            />
                            <button
                              disabled={busy || permabanReasonInput.trim().length < 2}
                              onClick={() => executePermaban(ex.id)}
                              className="rounded bg-red-600 px-2.5 py-1 font-bold text-white hover:bg-red-500 disabled:opacity-50"
                            >
                              {dict.common.confirm}
                            </button>
                            <button
                              onClick={() => {
                                setConfirmPermabanUserId(null);
                                setPermabanReasonInput("");
                              }}
                              className="rounded border border-hq-border px-2 py-1 text-slate-400 hover:text-white"
                            >
                              {dict.common.cancel}
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setConfirmPermabanUserId(ex.id);
                              setPermabanReasonInput(ex.kickReason ?? "");
                            }}
                            className="rounded border border-red-500/40 px-2.5 py-1 font-semibold text-red-300 hover:bg-red-950/60"
                          >
                            {isRu ? "Пермбан" : "Permaban"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}

      {/* Optional Streams Module */}
      {streamsEnabled && (
        <div className="rounded-xl border border-purple-500/30 bg-hq-surface p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-purple-300">
            <Radio className="h-4 w-4" />
            {isRu ? "Стримы клана" : "Clan Streamers"}
          </h2>
          <p className="text-xs text-slate-400">{dict.streams.streamerModeHint}</p>
          <div className="flex flex-wrap gap-2 text-sm">
            <select
              value={streamPlatform}
              onChange={(e) => setStreamPlatform(e.target.value as "twitch" | "youtube" | "kick")}
              className="rounded border border-hq-border bg-hq-bg px-2.5 py-1.5 text-white"
            >
              <option value="twitch">Twitch</option>
              <option value="youtube">YouTube</option>
              <option value="kick">Kick</option>
            </select>
            <input
              value={streamHandle}
              onChange={(e) => setStreamHandle(e.target.value)}
              placeholder={isRu ? "Ник стримера" : "Streamer handle"}
              className="rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white"
            />
            <input
              value={streamUrl}
              onChange={(e) => setStreamUrl(e.target.value)}
              placeholder="https://twitch.tv/..."
              className="min-w-0 flex-1 rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-white"
            />
            <button onClick={saveStream} className="rounded-lg bg-purple-600 px-4 py-1.5 text-xs font-bold text-white">
              {dict.common.save}
            </button>
          </div>
          <div className="space-y-2">
            {streams.map((s) => {
              const canToggle =
                s.userId === currentUser?.id ||
                canManageMemberTarget(myRank, s.ownerRank ?? "recruit", false);
              return (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-hq-border bg-hq-card px-3 py-2 text-xs">
                  <span>
                    <b>{s.handle}</b> ({s.platform}) — {s.channelUrl}
                  </span>
                  {canToggle && (
                    <button
                      disabled={busy}
                      onClick={() => toggleStreamLive(s.id, !s.isLive)}
                      className={`rounded px-3 py-1 font-bold disabled:opacity-50 ${
                        s.isLive ? "bg-red-600 text-white" : "bg-green-700 text-white"
                      }`}
                    >
                      {s.isLive ? (isRu ? "Остановить анонс" : "Go Offline") : isRu ? "Начать стрим!" : "Go Live!"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Wipe Trigger & Hall of Fame Archive */}
      <div className="grid gap-6 lg:grid-cols-2">
        {canTriggerWipe(myRank) && (
          <div className="rounded-xl border border-amber-500/30 bg-hq-surface p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-hq-amber">
              <RefreshCw className="h-4 w-4" />
              {isRu ? "Новый сезон / Вайп (/wipe)" : "Start New Wipe (/wipe)"}
            </h2>
            <p className="text-xs text-slate-400">
              {isRu
                ? "Архивирует текущий сезон с доской почёта, сбрасывает казну/поставки/сезонные метки и сохраняет общую репутацию, срок отсидки и постоянные метки."
                : "Archives current season & Hall of Fame, resets treasury/shipments/seasonal markers, preserves all-time rep, jail years, and permanent markers."}
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                value={nextServerName}
                onChange={(e) => {
                  setNextServerName(e.target.value);
                  setConfirmWipe(false);
                }}
                maxLength={80}
                placeholder={isRu ? "Номер нового сервера (после перехода)..." : "New Server/State name..."}
                className="flex-1 rounded border border-hq-border bg-hq-bg px-3 py-1.5 text-sm text-white"
              />
              {confirmWipe ? (
                <div className="flex items-center gap-1.5">
                  <button
                    disabled={busy || !nextServerName.trim()}
                    onClick={triggerWipe}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50"
                  >
                    {isRu ? `Подтвердить вайп → ${nextServerName.trim()}` : `Confirm wipe → ${nextServerName.trim()}`}
                  </button>
                  <button
                    onClick={() => setConfirmWipe(false)}
                    className="rounded-lg border border-hq-border px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                  >
                    {dict.common.cancel}
                  </button>
                </div>
              ) : (
                <button
                  disabled={!nextServerName.trim()}
                  onClick={() => setConfirmWipe(true)}
                  className="rounded-lg bg-hq-amber px-4 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
                >
                  /wipe
                </button>
              )}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-hq-border bg-hq-surface p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <GameIcon
              src="/icons/ui/HallFame.webp"
              alt=""
              size={20}
              framed={false}
              fallback={<Award className="h-4 w-4 text-hq-amber" />}
            />
            {isRu ? "Архив сезонов (Доска почёта)" : "Season Archive (Hall of Fame)"}
          </h2>
          {archived.length === 0 ? (
            <p className="text-xs text-slate-400">
              {isRu ? "Завершённых сезонов пока нет." : "No archived seasons yet."}
            </p>
          ) : (
            <div className="space-y-2">
              {archived.map((s) => (
                <div key={s.id} className="rounded-lg border border-hq-border bg-hq-card p-3 text-xs">
                  <div className="font-bold text-white">
                    Season #{s.seasonNumber} · {s.serverName}
                  </div>
                  <div className="mt-1 text-slate-400">
                    {(s.summaryJson?.topMembers || [])
                      .map((t, i) => `${i + 1}. ${t.displayName} (${t.seasonRep} rep)`)
                      .join(" · ") || "—"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
