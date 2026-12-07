import { NextRequest, NextResponse } from "next/server";
import {
  and,
  applyReputationDelta,
  desc,
  emitRealtimeEvent,
  eq,
  getDb,
  gte,
  isNull,
  ledgerEntries,
  reputationLogs,
  settlementOwnership,
  sql,
  stashItems,
  stashRequests,
  users,
} from "@robrun/db";
import {
  canManageTreasury,
  computeTreasuryContributionRep,
  LedgerCreateSchema,
  MAX_PG_INT4,
  REPUTATION_DELTAS,
  USER_LEDGER_CATEGORIES,
} from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import { callBotBridge } from "@/lib/bridge";

const DEFAULT_STASH_KEYS = [
  { itemKey: "decoder_green", nameRu: "Зелёный декодер", nameEn: "Green Decoder", category: "decoder", minThreshold: 6 },
  { itemKey: "decoder_purple", nameRu: "Фиолетовый декодер", nameEn: "Purple Decoder", category: "decoder", minThreshold: 4 },
  { itemKey: "decoder_gold", nameRu: "Золотой декодер", nameEn: "Gold Decoder", category: "decoder", minThreshold: 2 },
  { itemKey: "fuse_regular", nameRu: "Обычный фьюз (защита базы)", nameEn: "Regular Fuse (Base Defense)", category: "fuse", minThreshold: 10 },
  { itemKey: "fuse_gold", nameRu: "Золотой фьюз (защита базы)", nameEn: "Gold Fuse (Base Defense)", category: "fuse", minThreshold: 4 },
  { itemKey: "fuse_red", nameRu: "Красный фьюз (+20 защиты)", nameEn: "Red Fuse (+20 Defense)", category: "fuse", minThreshold: 2 },
  { itemKey: "drill", nameRu: "Бур (для банка)", nameEn: "Drill", category: "tool", minThreshold: 2 },
  { itemKey: "id_card", nameRu: "ID-карта", nameEn: "ID Card", category: "tool", minThreshold: 3 },
  { itemKey: "war_kit", nameRu: "Готовый боекомплект (Бизвар)", nameEn: "Bizwar Combat Kit", category: "kit", minThreshold: 12 },
];

const DAILY_TREASURY_REP_CAP = 80;
const DAILY_STASH_REP_CAP = 20;

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  let stash = await db
    .select()
    .from(stashItems)
    .where(eq(stashItems.seasonId, ctx.activeSeason.id));

  if (stash.length === 0) {
    await db
      .insert(stashItems)
      .values(
        DEFAULT_STASH_KEYS.map((item) => ({
          seasonId: ctx.activeSeason.id,
          ...item,
          quantity: 0,
        }))
      )
      .onConflictDoNothing();
    stash = await db
      .select()
      .from(stashItems)
      .where(eq(stashItems.seasonId, ctx.activeSeason.id));
  }

  const [walletSums, entries, requests, hexes] = await Promise.all([
    db
      .select({
        wallet: ledgerEntries.wallet,
        balance: sql<string>`coalesce(sum(case when ${ledgerEntries.direction} = 'in' then ${ledgerEntries.amount} else -${ledgerEntries.amount} end), 0)::bigint`,
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.seasonId, ctx.activeSeason.id))
      .groupBy(ledgerEntries.wallet),
    db
      .select({
        id: ledgerEntries.id,
        wallet: ledgerEntries.wallet,
        direction: ledgerEntries.direction,
        category: ledgerEntries.category,
        amount: ledgerEntries.amount,
        launderFeePct: ledgerEntries.launderFeePct,
        note: ledgerEntries.note,
        userId: ledgerEntries.userId,
        memberName: users.displayName,
        createdAt: ledgerEntries.createdAt,
      })
      .from(ledgerEntries)
      .leftJoin(users, eq(ledgerEntries.userId, users.id))
      .where(eq(ledgerEntries.seasonId, ctx.activeSeason.id))
      .orderBy(desc(ledgerEntries.createdAt))
      .limit(100),
    db
      .select({
        id: stashRequests.id,
        requesterUserId: stashRequests.requesterUserId,
        itemKey: stashRequests.itemKey,
        itemName: stashRequests.itemName,
        qtyNeeded: stashRequests.qtyNeeded,
        qtyFulfilled: stashRequests.qtyFulfilled,
        status: stashRequests.status,
        note: stashRequests.note,
        requesterName: users.displayName,
        createdAt: stashRequests.createdAt,
      })
      .from(stashRequests)
      .leftJoin(users, eq(stashRequests.requesterUserId, users.id))
      .where(eq(stashRequests.seasonId, ctx.activeSeason.id))
      .orderBy(desc(stashRequests.createdAt))
      .limit(30),
    db
      .select()
      .from(settlementOwnership)
      .where(eq(settlementOwnership.seasonId, ctx.activeSeason.id)),
  ]);

  let cleanBalance = 0;
  let dirtyBalance = 0;
  for (const row of walletSums) {
    const val = Number(row.balance || 0);
    if (row.wallet === "clean") cleanBalance = val;
    else if (row.wallet === "dirty") dirtyBalance = val;
  }

  const clanOwnedHexes = hexes.filter((h) => h.ownerType === "clan");
  const controlledDistricts = new Set(clanOwnedHexes.map((h) => h.districtId));

  return NextResponse.json({
    cleanBalance,
    dirtyBalance,
    entries,
    stash,
    requests,
    currentUserId: ctx.user.id,
    powerPyramid: {
      clanHexCount: clanOwnedHexes.length,
      districtCount: controlledDistricts.size,
      controlsHighlands: controlledDistricts.has("district-9") || controlledDistricts.has("highlands"),
    },
  });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const db = getDb();

  // 1. Laundering batch (dirty out -> clean in with configurable fee)
  if (body.mode === "launder") {
    if (!canManageTreasury(ctx.user.rank)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const dirtyAmount = Number(body.amount);
    const feePct = body.feePct === undefined ? 0 : Number(body.feePct);
    if (
      !Number.isInteger(dirtyAmount) ||
      dirtyAmount < 1 ||
      dirtyAmount > MAX_PG_INT4 ||
      !Number.isInteger(feePct) ||
      feePct < 0 ||
      feePct > 100
    ) {
      return NextResponse.json({ error: "Invalid laundering amount or feePct" }, { status: 400 });
    }

    const noteStr =
      typeof body.note === "string" && body.note.trim()
        ? body.note.trim().slice(0, 300)
        : null;
    const cleanReceived = Math.max(0, Math.round(dirtyAmount * (1 - feePct / 100)));

    const rows: Array<typeof ledgerEntries.$inferInsert> = [
      {
        seasonId: ctx.activeSeason.id,
        wallet: "dirty",
        direction: "out",
        category: "launder_out",
        amount: dirtyAmount,
        launderFeePct: feePct,
        note: noteStr ?? `Laundering (${feePct}% fee)`,
        actorUserId: ctx.user.id,
      },
    ];
    if (cleanReceived > 0) {
      rows.push({
        seasonId: ctx.activeSeason.id,
        wallet: "clean",
        direction: "in",
        category: "launder_in",
        amount: cleanReceived,
        launderFeePct: feePct,
        note: noteStr ?? `Laundered clean (${feePct}% fee)`,
        actorUserId: ctx.user.id,
      });
    }

    await db.insert(ledgerEntries).values(rows);
    await emitRealtimeEvent({ topic: "treasury" });
    return NextResponse.json({ ok: true, cleanReceived });
  }

  // 2. Stash item quantity adjustment
  if (body.mode === "stash_adjust") {
    const itemKey = typeof body.itemKey === "string" ? body.itemKey.trim() : "";
    const delta = Number(body.delta);
    if (!itemKey || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100) {
      return NextResponse.json({ error: "Invalid itemKey or delta (-100..100, non-zero)" }, { status: 400 });
    }
    if (delta < 0 && !canManageTreasury(ctx.user.rank)) {
      return NextResponse.json({ error: "Only Officer/Leader can take from stash" }, { status: 403 });
    }

    const [updated] = await db
      .update(stashItems)
      .set({
        quantity: sql`GREATEST(0, ${stashItems.quantity} + ${delta})`,
        updatedAt: new Date(),
      })
      .where(and(eq(stashItems.seasonId, ctx.activeSeason.id), eq(stashItems.itemKey, itemKey)))
      .returning();

    if (!updated) return NextResponse.json({ error: "Stash item not found" }, { status: 404 });

    let grantedRep = 0;
    if (delta > 0) {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [sumRow] = await db
        .select({
          total: sql<string>`coalesce(sum(${reputationLogs.delta}), 0)::bigint`,
        })
        .from(reputationLogs)
        .where(
          and(
            eq(reputationLogs.seasonId, ctx.activeSeason.id),
            eq(reputationLogs.userId, ctx.user.id),
            eq(reputationLogs.reasonCode, "stash_fulfilled"),
            eq(reputationLogs.refType, "stash_item"),
            gte(reputationLogs.createdAt, since)
          )
        );
      const used24h = Number(sumRow?.total || 0);
      const remaining = Math.max(0, DAILY_STASH_REP_CAP - used24h);
      grantedRep = Math.min(remaining, delta * 2);

      if (grantedRep > 0) {
        await applyReputationDelta({
          seasonId: ctx.activeSeason.id,
          userId: ctx.user.id,
          delta: grantedRep,
          reasonCode: "stash_fulfilled",
          refType: "stash_item",
          refId: updated.id,
          note: `+${delta} ${updated.nameEn}`,
          actorUserId: ctx.user.id,
        });
      }
    }

    await emitRealtimeEvent({ topic: "treasury" });
    if (grantedRep > 0) {
      await emitRealtimeEvent({ topic: "roster" });
    }
    return NextResponse.json({ ok: true, quantity: updated.quantity, grantedRep });
  }

  // 3. Standard ledger entry (members can log deposits; Officer+ can log expenses & system entries)
  const parsed = LedgerCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  if (!canManageTreasury(ctx.user.rank)) {
    if (parsed.data.direction === "out") {
      return NextResponse.json({ error: "Only Officer/Leader can record expenses" }, { status: 403 });
    }
    if (
      !(USER_LEDGER_CATEGORIES as readonly string[]).includes(parsed.data.category)
    ) {
      return NextResponse.json({ error: "System ledger categories require Officer+" }, { status: 403 });
    }
    if (parsed.data.targetUserId && parsed.data.targetUserId !== ctx.user.id) {
      return NextResponse.json({ error: "Cannot assign ledger entry to another user" }, { status: 403 });
    }
  }

  const contributorId = parsed.data.targetUserId ?? ctx.user.id;
  if (parsed.data.targetUserId) {
    const [targetUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, parsed.data.targetUserId), isNull(users.kickedAt)))
      .limit(1);
    if (!targetUser) {
      return NextResponse.json({ error: "Target user not found" }, { status: 404 });
    }
  }

  const [entry] = await db
    .insert(ledgerEntries)
    .values({
      seasonId: ctx.activeSeason.id,
      wallet: parsed.data.wallet,
      direction: parsed.data.direction,
      category: parsed.data.category,
      amount: parsed.data.amount,
      launderFeePct: parsed.data.launderFeePct,
      note: parsed.data.note,
      operationId: parsed.data.operationId,
      userId: contributorId,
      actorUserId: ctx.user.id,
    })
    .returning();

  let rosterTouched = false;
  if (
    parsed.data.direction === "in" &&
    (parsed.data.category === "loot_split" || parsed.data.category === "other")
  ) {
    const rawRep = computeTreasuryContributionRep(parsed.data.amount);
    let grantedRep = 0;
    if (rawRep > 0) {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [sumRow] = await db
        .select({
          total: sql<string>`coalesce(sum(${reputationLogs.delta}), 0)::bigint`,
        })
        .from(reputationLogs)
        .where(
          and(
            eq(reputationLogs.seasonId, ctx.activeSeason.id),
            eq(reputationLogs.userId, contributorId),
            eq(reputationLogs.reasonCode, "treasury_deposit"),
            gte(reputationLogs.createdAt, since)
          )
        );
      const used24h = Number(sumRow?.total || 0);
      const remaining = Math.max(0, DAILY_TREASURY_REP_CAP - used24h);
      grantedRep = Math.min(remaining, rawRep);
    }

    await applyReputationDelta({
      seasonId: ctx.activeSeason.id,
      userId: contributorId,
      delta: grantedRep,
      reasonCode: "treasury_deposit",
      refType: "ledger",
      refId: entry!.id,
      note: parsed.data.note,
      actorUserId: ctx.user.id,
      treasuryInc: parsed.data.amount,
    });
    rosterTouched = true;
  }

  await emitRealtimeEvent({ topic: "treasury" });
  if (rosterTouched) {
    await emitRealtimeEvent({ topic: "roster" });
  }
  return NextResponse.json({ ok: true, entry });
}

export async function PATCH(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    action?: "create_request" | "fulfill_request";
    requestId?: number;
    itemKey?: string;
    itemName?: string;
    qtyNeeded?: number;
    qtyDelivered?: number;
    note?: string;
  };
  const db = getDb();

  if (body.action === "create_request") {
    const itemName = typeof body.itemName === "string" ? body.itemName.trim() : "";
    if (!itemName || itemName.length > 120) {
      return NextResponse.json({ error: "itemName must be 1..120 chars" }, { status: 400 });
    }
    const itemKey =
      typeof body.itemKey === "string" && body.itemKey.trim()
        ? body.itemKey.trim().slice(0, 64)
        : "custom";
    const qtyNeeded = body.qtyNeeded === undefined ? 1 : Number(body.qtyNeeded);
    if (!Number.isInteger(qtyNeeded) || qtyNeeded < 1 || qtyNeeded > 50) {
      return NextResponse.json({ error: "qtyNeeded must be an integer 1..50" }, { status: 400 });
    }
    const note =
      typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : null;

    const [created] = await db
      .insert(stashRequests)
      .values({
        seasonId: ctx.activeSeason.id,
        requesterUserId: ctx.user.id,
        itemKey,
        itemName,
        qtyNeeded,
        note,
      })
      .returning();

    await callBotBridge(`/internal/stash-requests/${created!.id}/sync`, "POST");
    await emitRealtimeEvent({ topic: "treasury" });
    return NextResponse.json({ ok: true, request: created });
  }

  if (body.action === "fulfill_request") {
    const requestId = Number(body.requestId);
    const delivered = body.qtyDelivered === undefined ? 1 : Number(body.qtyDelivered);
    if (
      !Number.isInteger(requestId) ||
      requestId <= 0 ||
      requestId > MAX_PG_INT4 ||
      !Number.isInteger(delivered) ||
      delivered < 1 ||
      delivered > 50
    ) {
      return NextResponse.json({ error: "Invalid requestId or qtyDelivered (1..50)" }, { status: 400 });
    }

    const [updated] = await db
      .update(stashRequests)
      .set({
        qtyFulfilled: sql`LEAST(${stashRequests.qtyNeeded}, ${stashRequests.qtyFulfilled} + ${delivered})`,
        status: sql`CASE WHEN LEAST(${stashRequests.qtyNeeded}, ${stashRequests.qtyFulfilled} + ${delivered}) >= ${stashRequests.qtyNeeded} THEN 'fulfilled' ELSE 'open' END`,
      })
      .where(
        and(
          eq(stashRequests.id, requestId),
          eq(stashRequests.seasonId, ctx.activeSeason.id),
          eq(stashRequests.status, "open")
        )
      )
      .returning();

    if (!updated) {
      const [exists] = await db
        .select({ id: stashRequests.id })
        .from(stashRequests)
        .where(eq(stashRequests.id, requestId))
        .limit(1);
      if (!exists) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      return NextResponse.json({ error: "Request already closed or belongs to another season" }, { status: 409 });
    }

    const grantedRep = updated.requesterUserId !== ctx.user.id;
    if (grantedRep) {
      await applyReputationDelta({
        seasonId: ctx.activeSeason.id,
        userId: ctx.user.id,
        delta: REPUTATION_DELTAS.stash_fulfilled,
        reasonCode: "stash_fulfilled",
        refType: "stash_request",
        refId: updated.id,
        note: updated.itemName,
        actorUserId: ctx.user.id,
      });
    }

    await callBotBridge(`/internal/stash-requests/${updated.id}/sync`, "POST", {
      fulfilledByUserId: ctx.user.id,
    });
    await emitRealtimeEvent({ topic: "treasury" });
    if (grantedRep) {
      await emitRealtimeEvent({ topic: "roster" });
    }
    return NextResponse.json({ ok: true, status: updated.status, grantedRep });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
