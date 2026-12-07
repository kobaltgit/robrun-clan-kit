import { NextRequest, NextResponse } from "next/server";
import {
  and,
  applyReputationDelta,
  emitRealtimeEvent,
  eq,
  getDb,
  inArray,
  isNull,
  reputationLogs,
  shipmentTargets,
  userShipments,
  users,
} from "@robrun/db";
import {
  canManageOperations,
  getShipmentChainIds,
  REPUTATION_DELTAS,
  ShipmentActionSchema,
} from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import { callBotBridge } from "@/lib/bridge";
import { getShipmentsData } from "@/lib/gameData";

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const [nodes, targets, unlocked, activeUsers] = await Promise.all([
    getShipmentsData(),
    db
      .select()
      .from(shipmentTargets)
      .where(eq(shipmentTargets.seasonId, ctx.activeSeason.id)),
    db
      .select({
        shipmentId: userShipments.shipmentId,
        userId: userShipments.userId,
        displayName: users.displayName,
      })
      .from(userShipments)
      .innerJoin(users, eq(userShipments.userId, users.id))
      .where(and(eq(userShipments.seasonId, ctx.activeSeason.id), isNull(users.kickedAt))),
    db
      .select({ id: users.id, displayName: users.displayName, rank: users.rank })
      .from(users)
      .where(isNull(users.kickedAt)),
  ]);

  return NextResponse.json({
    nodes,
    targets,
    unlocked,
    activeUsers,
    currentUserId: ctx.user.id,
  });
}

async function grantShipmentAssistRepOnce(
  seasonId: number,
  userId: number,
  shipmentId: string
): Promise<boolean> {
  const db = getDb();
  const [already] = await db
    .select({ id: reputationLogs.id })
    .from(reputationLogs)
    .where(
      and(
        eq(reputationLogs.seasonId, seasonId),
        eq(reputationLogs.userId, userId),
        eq(reputationLogs.reasonCode, "shipment_assist"),
        eq(reputationLogs.note, shipmentId)
      )
    )
    .limit(1);

  if (already) return false;

  await applyReputationDelta({
    seasonId,
    userId,
    delta: REPUTATION_DELTAS.shipment_assist,
    reasonCode: "shipment_assist",
    note: shipmentId,
    actorUserId: userId,
  });
  return true;
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rawBody = await req.json().catch(() => ({}));
  const parsed = ShipmentActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid shipment action payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const body = parsed.data;
  const nodes = await getShipmentsData();
  const node = nodes.find((n) => n.id === body.shipmentId);
  if (!node) {
    return NextResponse.json({ error: "Shipment node not found" }, { status: 404 });
  }

  const db = getDb();

  if (body.action === "toggle_target") {
    if (!canManageOperations(ctx.user.rank)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const [existing] = await db
      .select()
      .from(shipmentTargets)
      .where(
        and(
          eq(shipmentTargets.seasonId, ctx.activeSeason.id),
          eq(shipmentTargets.shipmentId, body.shipmentId)
        )
      )
      .limit(1);

    if (existing) {
      await db.delete(shipmentTargets).where(eq(shipmentTargets.id, existing.id));
      await emitRealtimeEvent({ topic: "shipments" });
      return NextResponse.json({ ok: true, targeted: false });
    }

    const [inserted] = await db
      .insert(shipmentTargets)
      .values({
        seasonId: ctx.activeSeason.id,
        shipmentId: body.shipmentId,
        priority: body.priority ?? 1,
        createdByUserId: ctx.user.id,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) {
      await callBotBridge("/internal/shipments/target", "POST", {
        shipmentId: node.id,
        nameRu: node.name_ru,
        nameEn: node.name_en,
        category: node.category,
        unlockCostUsd: node.unlock_cost_usd,
        yearsRequired: node.years_required,
        actorName: ctx.user.displayName,
      });
    }

    await emitRealtimeEvent({ topic: "shipments" });
    return NextResponse.json({ ok: true, targeted: true });
  }

  if (body.action === "unlock_chain") {
    const chainIds = getShipmentChainIds(nodes, body.shipmentId);
    if (chainIds.length === 0) {
      return NextResponse.json({ error: "Shipment node not found" }, { status: 404 });
    }

    const inserted = await db
      .insert(userShipments)
      .values(
        chainIds.map((shipmentId) => ({
          seasonId: ctx.activeSeason.id,
          userId: ctx.user.id,
          shipmentId,
        }))
      )
      .onConflictDoNothing()
      .returning({ shipmentId: userShipments.shipmentId });

    const insertedIds = inserted.map((r) => r.shipmentId);
    let repGranted = false;

    if (insertedIds.length > 0) {
      const matchedTargets = await db
        .select({ shipmentId: shipmentTargets.shipmentId })
        .from(shipmentTargets)
        .where(
          and(
            eq(shipmentTargets.seasonId, ctx.activeSeason.id),
            inArray(shipmentTargets.shipmentId, insertedIds)
          )
        );

      for (const target of matchedTargets) {
        if (await grantShipmentAssistRepOnce(ctx.activeSeason.id, ctx.user.id, target.shipmentId)) {
          repGranted = true;
        }
      }

      await emitRealtimeEvent({ topic: "shipments" });
      if (repGranted) {
        await emitRealtimeEvent({ topic: "roster" });
      }
    }

    return NextResponse.json({ ok: true, unlockedIds: insertedIds, chainIds });
  }

  // toggle_user
  const [existingUnlock] = await db
    .select()
    .from(userShipments)
    .where(
      and(
        eq(userShipments.seasonId, ctx.activeSeason.id),
        eq(userShipments.userId, ctx.user.id),
        eq(userShipments.shipmentId, body.shipmentId)
      )
    )
    .limit(1);

  if (existingUnlock) {
    await db.delete(userShipments).where(eq(userShipments.id, existingUnlock.id));
    await emitRealtimeEvent({ topic: "shipments" });
    return NextResponse.json({ ok: true, unlocked: false });
  }

  const [inserted] = await db
    .insert(userShipments)
    .values({
      seasonId: ctx.activeSeason.id,
      userId: ctx.user.id,
      shipmentId: body.shipmentId,
    })
    .onConflictDoNothing()
    .returning();

  let repGranted = false;
  if (inserted) {
    const [isTarget] = await db
      .select()
      .from(shipmentTargets)
      .where(
        and(
          eq(shipmentTargets.seasonId, ctx.activeSeason.id),
          eq(shipmentTargets.shipmentId, body.shipmentId)
        )
      )
      .limit(1);

    if (isTarget) {
      repGranted = await grantShipmentAssistRepOnce(
        ctx.activeSeason.id,
        ctx.user.id,
        body.shipmentId
      );
    }
  }

  await emitRealtimeEvent({ topic: "shipments" });
  if (repGranted) {
    await emitRealtimeEvent({ topic: "roster" });
  }
  return NextResponse.json({ ok: true, unlocked: true });
}
