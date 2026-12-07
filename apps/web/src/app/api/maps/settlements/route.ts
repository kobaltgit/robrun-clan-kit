import { NextRequest, NextResponse } from "next/server";
import { and, emitRealtimeEvent, eq, getDb, settlementOwnership } from "@robrun/db";
import { canManageTerritory, SettlementUpdateSchema } from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const rows = await db
    .select()
    .from(settlementOwnership)
    .where(eq(settlementOwnership.seasonId, ctx.activeSeason.id));

  return NextResponse.json({ ownership: rows });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageTerritory(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = SettlementUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const body = parsed.data;

  const db = getDb();
  if (body.ownerType === "neutral") {
    await db
      .delete(settlementOwnership)
      .where(
        and(
          eq(settlementOwnership.seasonId, ctx.activeSeason.id),
          eq(settlementOwnership.hexId, body.hexId)
        )
      );
    await emitRealtimeEvent({ topic: "maps" });
    await emitRealtimeEvent({ topic: "treasury" });
    return NextResponse.json({ ok: true, ownerType: "neutral" });
  }

  const [existing] = await db
    .select()
    .from(settlementOwnership)
    .where(
      and(
        eq(settlementOwnership.seasonId, ctx.activeSeason.id),
        eq(settlementOwnership.hexId, body.hexId)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(settlementOwnership)
      .set({
        ownerType: body.ownerType ?? existing.ownerType,
        taxRatePct: body.taxRatePct ?? existing.taxRatePct,
        notes: body.notes ?? existing.notes,
        updatedByUserId: ctx.user.id,
        updatedAt: new Date(),
      })
      .where(eq(settlementOwnership.id, existing.id))
      .returning();
    await emitRealtimeEvent({ topic: "maps" });
    await emitRealtimeEvent({ topic: "treasury" });
    return NextResponse.json({ ok: true, hex: updated });
  }

  const [created] = await db
    .insert(settlementOwnership)
    .values({
      seasonId: ctx.activeSeason.id,
      hexId: body.hexId,
      districtId: body.districtId,
      ownerType: body.ownerType ?? "clan",
      taxRatePct: body.taxRatePct ?? 5,
      notes: body.notes ?? null,
      updatedByUserId: ctx.user.id,
    })
    .returning();

  await emitRealtimeEvent({ topic: "maps" });
  await emitRealtimeEvent({ topic: "treasury" });
  return NextResponse.json({ ok: true, hex: created });
}
