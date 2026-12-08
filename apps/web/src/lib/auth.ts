import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  and,
  ensureActiveSeasonAndSettings,
  eq,
  getDb,
  isNull,
  users,
} from "@robrun/db";
import type { ClanRank, SupportedLang } from "@robrun/shared";

const COOKIE_NAME = "robrun_session";
const DEV_FALLBACK_SESSION_SECRET = "dev_insecure_session_secret_change_me";

export interface SessionPayload {
  userId: number;
  sessionVersion: number;
  exp: number;
}

function getSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (
    process.env.NODE_ENV === "production" &&
    (!secret || secret === DEV_FALLBACK_SESSION_SECRET || secret.startsWith("change_me"))
  ) {
    throw new Error("SESSION_SECRET must be set to a secure non-default value in production");
  }
  return secret || DEV_FALLBACK_SESSION_SECRET;
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: number, sessionVersion: number) {
  const store = await cookies();
  const token = signSessionToken({
    userId,
    sessionVersion,
    exp: Date.now() + 14 * 24 * 60 * 60 * 1000,
  });
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.APP_URL?.startsWith("https://") ?? false,
    maxAge: 14 * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function getAuthContext() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  const parsed = verifySessionToken(token);

  const guildId = process.env.DISCORD_GUILD_ID || "default";
  const db = getDb();
  const { settings, activeSeason } = await ensureActiveSeasonAndSettings(guildId, db);

  if (!parsed) {
    return { user: null, settings, activeSeason };
  }

  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, parsed.userId), isNull(users.kickedAt), isNull(users.bannedAt)))
    .limit(1);

  if (!user || user.sessionVersion !== parsed.sessionVersion) {
    return { user: null, settings, activeSeason };
  }

  return {
    user: {
      ...user,
      rank: user.rank as ClanRank,
      lang: (user.lang as SupportedLang) || (settings.defaultLang as SupportedLang) || "ru",
    },
    settings,
    activeSeason,
  };
}

export async function requireUser() {
  const ctx = await getAuthContext();
  if (!ctx.user) {
    redirect("/login");
  }
  return {
    ...ctx,
    user: ctx.user,
  };
}

export async function requireApiUser() {
  const ctx = await getAuthContext();
  if (!ctx.user) {
    return null;
  }
  return {
    ...ctx,
    user: ctx.user,
  };
}
