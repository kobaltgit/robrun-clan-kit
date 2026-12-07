import { NextRequest, NextResponse } from "next/server";
import { and, desc, emitRealtimeEvent, eq, getDb, raidAlerts, users } from "@robrun/db";
import { MAX_PG_INT4 } from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import { callBotBridge } from "@/lib/bridge";

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const alerts = await db
    .select({
      id: raidAlerts.id,
      location: raidAlerts.location,
      status: raidAlerts.status,
      triggeredBy: users.displayName,
      createdAt: raidAlerts.createdAt,
      resolvedAt: raidAlerts.resolvedAt,
    })
    .from(raidAlerts)
    .leftJoin(users, eq(raidAlerts.triggeredByUserId, users.id))
    .where(eq(raidAlerts.seasonId, ctx.activeSeason.id))
    .orderBy(desc(raidAlerts.createdAt))
    .limit(15);

  const activeAlert = alerts.find((a) => a.status === "active") ?? null;
  return NextResponse.json({ activeAlert, history: alerts });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { location?: unknown };
  const rawLocation = typeof body.location === "string" ? body.location.trim() : "";
  if (rawLocation.length > 200) {
    return NextResponse.json({ error: "location must be <= 200 characters" }, { status: 400 });
  }
  const location = rawLocation || "Main Clan Base";

  const db = getDb();
  const [created] = await db
    .insert(raidAlerts)
    .values({
      seasonId: ctx.activeSeason.id,
      location,
      status: "active",
      triggeredByUserId: ctx.user.id,
    })
    .returning();

  await callBotBridge(`/internal/raid/${created!.id}`, "POST");
  await emitRealtimeEvent({ topic: "raid", id: created!.id });
  return NextResponse.json({ ok: true, alert: created });
}

export async function PATCH(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  const alertId = Number(body.id);
  if (!Number.isInteger(alertId) || alertId <= 0 || alertId > MAX_PG_INT4) {
    return NextResponse.json({ error: "Valid alert id required" }, { status: 400 });
  }

  const db = getDb();
  const [updated] = await db
    .update(raidAlerts)
    .set({ status: "resolved", resolvedByUserId: ctx.user.id, resolvedAt: new Date() })
    .where(
      and(
        eq(raidAlerts.id, alertId),
        eq(raidAlerts.seasonId, ctx.activeSeason.id),
        eq(raidAlerts.status, "active")
      )
    )
    .returning();

  if (!updated) {
    const [exists] = await db
      .select({ id: raidAlerts.id })
      .from(raidAlerts)
      .where(eq(raidAlerts.id, alertId))
      .limit(1);
    if (!exists) return NextResponse.json({ error: "Raid alert not found" }, { status: 404 });
    return NextResponse.json(
      { error: "Raid alert already resolved or belongs to another season" },
      { status: 409 }
    );
  }

  await callBotBridge(`/internal/raid/${updated.id}`, "POST");
  await emitRealtimeEvent({ topic: "raid", id: updated.id });
  return NextResponse.json({ ok: true, alert: updated });
}
