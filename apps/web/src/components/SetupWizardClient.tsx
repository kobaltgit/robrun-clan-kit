"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Sparkles } from "lucide-react";
import { formatDateTimeInputValue, type SupportedLang } from "@robrun/shared";

interface GuildMeta {
  guildName: string;
  roles: Array<{ id: string; name: string }>;
  channels: Array<{ id: string; name: string }>;
}

export function SetupWizardClient({ lang }: { lang: SupportedLang }) {
  const router = useRouter();
  const isRu = lang === "ru";
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guildMeta, setGuildMeta] = useState<GuildMeta | null>(null);
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  const [clanName, setClanName] = useState("RobRun Clan");
  const [defaultLang, setDefaultLang] = useState<SupportedLang>(lang);
  const [serverName, setServerName] = useState("EU Veterans #1");
  const [wipeAt, setWipeAt] = useState("");
  const [kickMode, setKickMode] = useState<"roles" | "guild">("roles");
  const [streamsEnabled, setStreamsEnabled] = useState(false);
  const [autoProvisionDiscord, setAutoProvisionDiscord] = useState(true);
  const [roleIds, setRoleIds] = useState({
    leader: "",
    officer: "",
    fighter: "",
    recruit: "",
  });
  const [channelIds, setChannelIds] = useState({
    applications: "",
    applicationsReview: "",
    announcements: "",
    raidAlert: "",
    heists: "",
    bizwars: "",
    stash: "",
    streams: "",
  });

  useEffect(() => {
    let active = true;
    fetch("/api/setup")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          throw new Error(d.error || `HTTP ${r.status}`);
        }
        return d;
      })
      .then((d) => {
        if (!active) return;
        if (d.settings) {
          setClanName(d.settings.clanName || "RobRun Clan");
          setDefaultLang(d.settings.defaultLang === "en" ? "en" : "ru");
          setKickMode(d.settings.kickMode === "guild" ? "guild" : "roles");
          setStreamsEnabled(Boolean(d.settings.streamsEnabled));
          setRoleIds({
            leader: d.settings.leaderRoleId || "",
            officer: d.settings.officerRoleId || "",
            fighter: d.settings.fighterRoleId || "",
            recruit: d.settings.recruitRoleId || "",
          });
          setChannelIds({
            applications: d.settings.applicationsChannelId || "",
            applicationsReview: d.settings.applicationsReviewChannelId || "",
            announcements: d.settings.announcementsChannelId || "",
            raidAlert: d.settings.raidAlertChannelId || "",
            heists: d.settings.heistsChannelId || "",
            bizwars: d.settings.bizwarsChannelId || "",
            stash: d.settings.stashChannelId || "",
            streams: d.settings.streamsChannelId || "",
          });
        }
        if (d.activeSeason) {
          setServerName(d.activeSeason.serverName || "EU #1");
          if (d.activeSeason.wipeAt) {
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
            setWipeAt(formatDateTimeInputValue(new Date(d.activeSeason.wipeAt), tz));
          }
        }
        setGuildMeta(d.guildMeta);
        setBridgeError(d.bridgeError);
      })
      .catch((err: Error) => {
        if (active) setErrorMsg(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function submitSetup() {
    setErrorMsg(null);
    let wipeAtIso: string | undefined;
    if (wipeAt.trim()) {
      const parsedMs = Date.parse(wipeAt);
      if (Number.isNaN(parsedMs)) {
        setErrorMsg(isRu ? "Некорректная дата вайпа" : "Invalid wipe timestamp");
        return;
      }
      wipeAtIso = new Date(parsedMs).toISOString();
    }

    setSaving(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clanName: clanName.trim() || undefined,
          defaultLang,
          serverName: serverName.trim() || undefined,
          wipeAt: wipeAtIso,
          kickMode,
          streamsEnabled,
          autoProvisionDiscord,
          roleIds,
          channelIds,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || (isRu ? "Ошибка сохранения настроек" : "Failed to save setup"));
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="text-sm text-slate-400">{isRu ? "Загрузка мастера..." : "Loading wizard..."}</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <div className="text-xs font-bold uppercase tracking-widest text-hq-amber">
          {isRu ? "Мастер первой настройки" : "First-Time Setup Wizard"}
        </div>
        <h1 className="mt-1 text-2xl font-bold text-white">
          {isRu ? "Запуск штаба клана за 4 шага" : "Configure Clan HQ in 4 Steps"}
        </h1>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Stepper */}
      <div className="grid grid-cols-4 gap-2">
        {[1, 2, 3, 4].map((s) => (
          <button
            key={s}
            onClick={() => setStep(s)}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
              step === s
                ? "border-hq-amber bg-hq-amber/15 text-hq-amber"
                : "border-hq-border bg-hq-surface text-slate-400"
            }`}
          >
            {isRu ? `Шаг ${s}` : `Step ${s}`}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-hq-border bg-hq-surface p-6 space-y-4">
        {step === 1 && (
          <>
            <h2 className="text-lg font-bold text-white">
              {isRu ? "1. Название клана и язык" : "1. Clan Name & Language"}
            </h2>
            <label className="block text-sm">
              <span className="text-slate-300">{isRu ? "Название клана" : "Clan Name"}</span>
              <input
                value={clanName}
                maxLength={80}
                onChange={(e) => setClanName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-white"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-300">{isRu ? "Язык по умолчанию (сайт и бот)" : "Default Language"}</span>
              <select
                value={defaultLang}
                onChange={(e) => setDefaultLang(e.target.value as SupportedLang)}
                className="mt-1 w-full rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-white"
              >
                <option value="ru">Русский (RU)</option>
                <option value="en">English (EN)</option>
              </select>
            </label>
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="text-lg font-bold text-white">
              {isRu ? "2. Текущий игровой сервер и вайп" : "2. Current Game Server & Wipe Timer"}
            </h2>
            <label className="block text-sm">
              <span className="text-slate-300">
                {isRu ? "На каком сервере / State клан живёт сейчас" : "Current Server / State"}
              </span>
              <input
                value={serverName}
                maxLength={80}
                onChange={(e) => setServerName(e.target.value)}
                placeholder="EU Veterans #14"
                className="mt-1 w-full rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-white"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-300">
                {isRu ? "Дата следующего 7-дневного вайпа" : "Next 7-Day Wipe Timestamp"}
              </span>
              <input
                type="datetime-local"
                value={wipeAt}
                onChange={(e) => setWipeAt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-white"
              />
            </label>
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="text-lg font-bold text-white">
              {isRu ? "3. Роли и каналы Discord" : "3. Discord Roles & Channels"}
            </h2>
            {bridgeError && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/40 p-3 text-xs text-amber-200">
                {isRu
                  ? `Бот сейчас недоступен (${bridgeError}). После запуска бота можно нажать /setup прямо в Discord.`
                  : `Bot bridge unavailable (${bridgeError}). You can also run /setup inside Discord later.`}
              </div>
            )}
            <label className="flex items-start gap-2 text-sm text-slate-200">
              <input
                type="checkbox"
                className="mt-1"
                checked={autoProvisionDiscord}
                onChange={(e) => setAutoProvisionDiscord(e.target.checked)}
              />
              <span>
                {isRu
                  ? "Автосоздать / синхронизировать в Discord роли, каналы и права доступа (закроет каналы штаба от @everyone, скроет 📋-applications-review от новичков/бойцов и настроит 📝-apply)"
                  : "Auto-create / sync Discord roles, channels & permissions (hides HQ channels from @everyone, restricts 📋-applications-review to Officer+, configures 📝-apply)"}
              </span>
            </label>
            {guildMeta && (
              <div className="space-y-4">
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {isRu ? "Роли клана" : "Clan Roles"}
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {(["leader", "officer", "fighter", "recruit"] as const).map((rk) => (
                      <label key={rk} className="block text-xs">
                        <span className="uppercase text-hq-teal">{rk}</span>
                        <select
                          value={roleIds[rk]}
                          onChange={(e) => setRoleIds({ ...roleIds, [rk]: e.target.value })}
                          className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1.5 text-sm text-white"
                        >
                          <option value="">{isRu ? "Автосоздание / не выбрано" : "Auto-create / unset"}</option>
                          {guildMeta.roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              @{r.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {isRu ? "Каналы Discord (вкл. приём заявок)" : "Discord Channels (incl. Recruitment)"}
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {(
                      [
                        ["applications", isRu ? "Входная: подача заявок (📝-apply)" : "Public Apply (📝-apply)"],
                        ["applicationsReview", isRu ? "Офицерская: заявки (📋-applications-review)" : "Staff Review (📋-applications-review)"],
                        ["announcements", isRu ? "Новости и вайпы (📢-clan-news)" : "Clan News (📢-clan-news)"],
                        ["raidAlert", isRu ? "Тревога /raid (🚨-raid-alert)" : "Raid Alert (🚨-raid-alert)"],
                        ["heists", isRu ? "Ограбления и конвои (💰-heists)" : "Heists & Convoys (💰-heists)"],
                        ["bizwars", isRu ? "Бизвары (⚔️-bizwars)" : "Bizwars (⚔️-bizwars)"],
                        ["stash", isRu ? "Общак и поставки (📦-stash)" : "Stash & Shipments (📦-stash)"],
                        ["streams", isRu ? "Стримы клана (📺-streams)" : "Clan Streams (📺-streams)"],
                      ] as const
                    ).map(([ck, label]) => (
                      <label key={ck} className="block text-xs">
                        <span className="text-hq-amber">{label}</span>
                        <select
                          value={channelIds[ck]}
                          onChange={(e) => setChannelIds({ ...channelIds, [ck]: e.target.value })}
                          className="mt-1 w-full rounded border border-hq-border bg-hq-bg px-2 py-1.5 text-sm text-white"
                        >
                          <option value="">{isRu ? "Автосоздание / по шаблону" : "Auto-create / default"}</option>
                          {guildMeta.channels.map((c) => (
                            <option key={c.id} value={c.id}>
                              #{c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {step === 4 && (
          <>
            <h2 className="text-lg font-bold text-white">
              {isRu ? "4. Авто-кик и стримы клана" : "4. Auto-Kick & Clan Streams"}
            </h2>
            <label className="block text-sm">
              <span className="text-slate-300">
                {isRu ? "Что делать в Discord при кике с сайта или через /kick" : "Action on kick"}
              </span>
              <select
                value={kickMode}
                onChange={(e) => setKickMode(e.target.value as "roles" | "guild")}
                className="mt-1 w-full rounded-lg border border-hq-border bg-hq-bg px-3 py-2 text-white"
              >
                <option value="roles">
                  {isRu ? "Снять все роли клана (оставить на сервере)" : "Strip clan roles"}
                </option>
                <option value="guild">
                  {isRu ? "Выгнать с Discord-сервера" : "Kick from Discord server"}
                </option>
              </select>
            </label>
            <div className="rounded-lg border border-hq-border bg-hq-bg p-3 text-xs text-slate-400">
              {isRu
                ? "Напоминание: чтобы мгновенно работал авто-кик при исключении из Discord (Вариант Б), в Discord Developer Portal должен быть включён Server Members Intent."
                : "Reminder: enable Server Members Intent in Discord Developer Portal for instant Discord -> Web auto-kick."}
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <input
                type="checkbox"
                checked={streamsEnabled}
                onChange={(e) => setStreamsEnabled(e.target.checked)}
              />
              <span>
                {isRu
                  ? "Включить опциональные анонсы стримов клана (Twitch / YouTube / Kick)"
                  : "Enable optional clan stream announcements"}
              </span>
            </label>
          </>
        )}

        <div className="flex items-center justify-between border-t border-hq-border pt-4">
          <button
            onClick={() => setStep(Math.max(1, step - 1))}
            disabled={step === 1}
            className="rounded-lg border border-hq-border px-4 py-2 text-sm text-slate-300 disabled:opacity-40"
          >
            {isRu ? "Назад" : "Back"}
          </button>
          {step < 4 ? (
            <button
              onClick={() => setStep(step + 1)}
              className="flex items-center gap-1.5 rounded-lg bg-hq-teal px-5 py-2 text-sm font-bold text-slate-950 hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" />
              {isRu ? "Далее" : "Next"}
            </button>
          ) : (
            <button
              onClick={submitSetup}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-hq-amber px-5 py-2 text-sm font-bold text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving
                ? isRu
                  ? "Сохранение..."
                  : "Saving..."
                : isRu
                ? "Завершить настройку"
                : "Finish Setup"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
