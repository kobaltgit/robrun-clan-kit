"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  Coins,
  Crosshair,
  GitBranch,
  Globe,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Radio,
  Server,
  Settings,
  Users,
} from "lucide-react";
import { getDict, type ClanRank, type SupportedLang } from "@robrun/shared";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

interface HqShellProps {
  lang: SupportedLang;
  clanName: string;
  serverName: string;
  wipeAtIso: string | null;
  user: {
    id: number;
    displayName: string;
    avatarUrl: string | null;
    rank: ClanRank;
    allTimeRep: number;
  };
  activeRaid: { id: number; location: string } | null;
  liveStreams: Array<{ id: number; handle: string; channelUrl: string; platform: string }>;
  children: React.ReactNode;
}

export function HqShell({
  lang,
  clanName,
  serverName,
  wipeAtIso,
  user,
  activeRaid,
  liveStreams,
  children,
}: HqShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const dict = getDict(lang);
  const [busy, setBusy] = useState(false);
  const [shellError, setShellError] = useState<string | null>(null);

  const refreshShell = useCallback(() => {
    router.refresh();
  }, [router]);

  useRealtimeRefresh(["raid", "season", "roster"], refreshShell);

  const navItems = [
    { href: "/", label: dict.nav.dashboard, icon: LayoutDashboard },
    { href: "/maps", label: dict.nav.maps, icon: MapIcon },
    { href: "/operations", label: dict.nav.operations, icon: Crosshair },
    { href: "/treasury", label: dict.nav.treasury, icon: Coins },
    { href: "/shipments", label: dict.nav.shipments, icon: GitBranch },
    { href: "/calculators", label: dict.nav.calculators, icon: Calculator },
    { href: "/roster", label: dict.nav.roster, icon: Users },
    ...(user.rank === "leader"
      ? [{ href: "/setup", label: dict.nav.setup, icon: Settings }]
      : []),
  ];

  const wipeCountdown = (() => {
    if (!wipeAtIso) return "—";
    const diff = new Date(wipeAtIso).getTime() - Date.now();
    if (diff <= 0) return lang === "ru" ? "Вайп сегодня" : "Wipe Due";
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    return `${days}d ${hours}h`;
  })();

  const safeStreams = liveStreams.filter((s) => /^https?:\/\//i.test(s.channelUrl));

  async function toggleLang() {
    setBusy(true);
    setShellError(null);
    try {
      const next = lang === "ru" ? "en" : "ru";
      const res = await fetch("/api/auth/lang", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang: next }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setShellError(data.error || "Failed to update language");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function resolveRaid() {
    if (!activeRaid) return;
    setBusy(true);
    setShellError(null);
    try {
      const res = await fetch("/api/raid", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeRaid.id }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setShellError(data.error || "Failed to resolve raid alert");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full shrink-0 border-b border-hq-border bg-hq-surface md:w-64 md:border-b-0 md:border-r">
        <div className="flex h-full flex-col justify-between p-4">
          <div>
            <div className="mb-5 flex items-center justify-between border-b border-hq-border pb-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-hq-amber">
                  ROB RUN // HQ
                </div>
                <div className="mt-0.5 text-lg font-bold text-white">{clanName}</div>
              </div>
              <button
                onClick={toggleLang}
                disabled={busy}
                className="flex items-center gap-1 rounded border border-hq-border bg-hq-card px-2 py-1 text-xs font-semibold text-slate-300 hover:border-hq-teal hover:text-white disabled:opacity-50"
                title="Switch RU / EN"
              >
                <Globe className="h-3.5 w-3.5 text-hq-teal" />
                {lang.toUpperCase()}
              </button>
            </div>

            {/* Current Server Banner */}
            <div className="mb-4 rounded-lg border border-hq-border bg-hq-card p-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Server className="h-3.5 w-3.5 text-hq-teal" />
                <span>{lang === "ru" ? "Текущий сервер" : "Current Server"}</span>
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-white">{serverName}</div>
              <div className="mt-1 text-xs text-hq-amber">
                {lang === "ru" ? "До вайпа:" : "Wipe in:"} {wipeCountdown}
              </div>
            </div>

            {/* Navigation */}
            <nav className="grid grid-cols-2 gap-1 md:grid-cols-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      active
                        ? "border border-hq-amber/40 bg-hq-amber/15 text-hq-amber"
                        : "text-slate-300 hover:bg-hq-card hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* User card */}
          <div className="mt-6 border-t border-hq-border pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-white">
                  {user.displayName}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="uppercase text-hq-teal">{dict.ranks[user.rank]}</span>
                  <span>·</span>
                  <span>{user.allTimeRep} rep</span>
                </div>
              </div>
              <button
                onClick={logout}
                disabled={busy}
                className="rounded p-1.5 text-slate-400 hover:bg-hq-card hover:text-hq-red disabled:opacity-50"
                title={lang === "ru" ? "Выйти" : "Sign out"}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {activeRaid && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-500/40 bg-red-950/70 px-6 py-3 text-red-100">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 animate-pulse text-red-400" />
              <span className="font-bold tracking-wide">
                {lang === "ru"
                  ? `ТРЕВОГА / РЕЙД: ${activeRaid.location}`
                  : `RAID ALERT: ${activeRaid.location}`}
              </span>
            </div>
            <button
              onClick={resolveRaid}
              disabled={busy}
              className="rounded bg-green-600 px-3 py-1 text-xs font-bold text-white hover:bg-green-500 disabled:opacity-50"
            >
              {lang === "ru" ? "Отбой тревоги" : "All Clear"}
            </button>
          </div>
        )}

        {safeStreams.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-b border-purple-500/30 bg-purple-950/30 px-6 py-2 text-xs">
            <span className="flex items-center gap-1.5 font-bold text-purple-300">
              <Radio className="h-3.5 w-3.5 animate-pulse text-purple-400" />
              {dict.streams.liveBadge}
            </span>
            {safeStreams.map((s) => (
              <a
                key={s.id}
                href={s.channelUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded border border-purple-500/40 bg-purple-900/40 px-2.5 py-0.5 text-purple-100 hover:bg-purple-800/60"
              >
                {s.handle} ({s.platform})
              </a>
            ))}
            <span className="ml-auto text-[11px] text-purple-200/80">
              {dict.streams.streamerModeHint}
            </span>
          </div>
        )}

        {shellError && (
          <div className="border-b border-red-500/40 bg-red-950/60 px-6 py-2 text-xs text-red-200">
            {shellError}
          </div>
        )}

        <main className="flex-1 p-4 md:p-6">{children}</main>

        <footer className="border-t border-hq-border px-6 py-3 text-center text-xs text-slate-500">
          {dict.common.attribution} ·{" "}
          <a
            href="https://metaforge.app/rob-run"
            target="_blank"
            rel="noreferrer"
            className="text-slate-400 underline hover:text-hq-teal"
          >
            MetaForge
          </a>{" "}
          ·{" "}
          <a
            href="https://robrunwiki.com/"
            target="_blank"
            rel="noreferrer"
            className="text-slate-400 underline hover:text-hq-teal"
          >
            ROB RUN Wiki
          </a>
        </footer>
      </div>
    </div>
  );
}
