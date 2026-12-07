import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { ensureActiveSeasonAndSettings, eq, getDb, users } from "@robrun/db";
import { resolveRankFromDiscordRoles } from "@robrun/shared";
import { setSessionCookie } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  const botToken = process.env.DISCORD_BOT_TOKEN;
  const guildId = process.env.DISCORD_GUILD_ID;

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const store = await cookies();
  const savedState = store.get("robrun_oauth_state")?.value;
  store.delete("robrun_oauth_state");

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(`${appUrl}/login?error=invalid_state`);
  }
  if (!clientId || !clientSecret || !botToken || !guildId) {
    return NextResponse.redirect(`${appUrl}/login?error=server_config`);
  }

  try {
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: `${appUrl}/api/auth/callback`,
      }),
    });
    if (!tokenRes.ok) {
      return NextResponse.redirect(`${appUrl}/login?error=oauth_token`);
    }
    const tokenJson = (await tokenRes.json()) as { access_token: string };

    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userRes.ok) {
      return NextResponse.redirect(`${appUrl}/login?error=discord_user`);
    }
    const discordUser = (await userRes.json()) as {
      id: string;
      username: string;
      global_name?: string | null;
      avatar?: string | null;
    };

    const [guildRes, memberRes] = await Promise.all([
      fetch(`https://discord.com/api/guilds/${guildId}`, {
        headers: { Authorization: `Bot ${botToken}` },
      }),
      fetch(`https://discord.com/api/guilds/${guildId}/members/${discordUser.id}`, {
        headers: { Authorization: `Bot ${botToken}` },
      }),
    ]);

    if (!guildRes.ok) {
      return NextResponse.redirect(`${appUrl}/login?error=internal`);
    }
    if (!memberRes.ok) {
      if (memberRes.status === 404) {
        return NextResponse.redirect(`${appUrl}/login?error=not_in_guild`);
      }
      return NextResponse.redirect(`${appUrl}/login?error=internal`);
    }

    const guildJson = (await guildRes.json()) as { owner_id?: string };
    const memberJson = (await memberRes.json()) as {
      roles: string[];
      nick?: string | null;
    };

    const isOwner = guildJson.owner_id === discordUser.id;
    const db = getDb();
    const { settings } = await ensureActiveSeasonAndSettings(guildId, db);

    const resolvedRank = resolveRankFromDiscordRoles(
      memberJson.roles,
      {
        leaderRoleId: settings.leaderRoleId,
        officerRoleId: settings.officerRoleId,
        fighterRoleId: settings.fighterRoleId,
        recruitRoleId: settings.recruitRoleId,
      },
      isOwner
    );

    let finalRank = resolvedRank;
    if (settings.setupCompleted) {
      if (!finalRank) {
        return NextResponse.redirect(`${appUrl}/login?error=no_clan_role`);
      }
    } else if (!finalRank) {
      const guildsRes = await fetch("https://discord.com/api/users/@me/guilds", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (!guildsRes.ok) {
        return NextResponse.redirect(`${appUrl}/login?error=internal`);
      }
      const userGuilds = (await guildsRes.json()) as Array<{
        id: string;
        permissions?: string;
      }>;
      const targetGuild = userGuilds.find((g) => g.id === guildId);
      const isAdmin =
        targetGuild?.permissions !== undefined &&
        (BigInt(targetGuild.permissions) & 0x8n) === 0x8n;
      if (!isAdmin) {
        return NextResponse.redirect(`${appUrl}/login?error=no_clan_role`);
      }
      finalRank = "leader";
    }

    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.discordId, discordUser.id))
      .limit(1);

    if (existing && !isOwner) {
      if (existing.bannedAt != null) {
        return NextResponse.redirect(`${appUrl}/login?error=banned`);
      }
      if (existing.kickedAt != null) {
        return NextResponse.redirect(`${appUrl}/login?error=kicked`);
      }
    }

    const avatarUrl = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png`
      : null;
    const displayName = memberJson.nick || discordUser.global_name || discordUser.username;

    let activeUser = existing;
    if (existing) {
      const [updated] = await db
        .update(users)
        .set({
          username: discordUser.username,
          displayName,
          avatarUrl,
          rank: finalRank,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      activeUser = updated!;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          discordId: discordUser.id,
          username: discordUser.username,
          displayName,
          avatarUrl,
          rank: finalRank,
          lang: settings.defaultLang,
        })
        .returning();
      activeUser = created!;
    }

    await setSessionCookie(activeUser.id, activeUser.sessionVersion);

    if (!settings.setupCompleted && activeUser.rank === "leader") {
      return NextResponse.redirect(`${appUrl}/setup`);
    }
    return NextResponse.redirect(`${appUrl}/`);
  } catch (err) {
    console.error("[oauth] Callback error:", err);
    return NextResponse.redirect(`${appUrl}/login?error=internal`);
  }
}
