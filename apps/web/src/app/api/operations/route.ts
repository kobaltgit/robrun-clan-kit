import { NextRequest, NextResponse } from "next/server";
import {
  and,
  applyReputationDelta,
  asc,
  desc,
  emitRealtimeEvent,
  eq,
  getDb,
  inArray,
  ledgerEntries,
  ne,
  operations,
  operationSignups,
  users,
} from "@robrun/db";
import {
  calculateOperationPayout,
  canManageOperations,
  isEligibleForBizwarInGame,
  MAX_PG_INT4,
  OperationCompleteSchema,
  OperationCreateSchema,
  REPUTATION_DELTAS,
} from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import { callBotBridge } from "@/lib/bridge";
import { getBusinessesData, getHeistsData } from "@/lib/gameData";

export async function GET() {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const [ops, heists, businesses] = await Promise.all([
    db
      .select()
      .from(operations)
      .where(
        and(eq(operations.seasonId, ctx.activeSeason.id), ne(operations.status, "cancelled"))
      )
      .orderBy(desc(operations.scheduledAt)),
    getHeistsData(),
    getBusinessesData(),
  ]);

  const opIds = ops.map((o) => o.id);
  const signups =
    opIds.length > 0
      ? await db
          .select({
            id: operationSignups.id,
            operationId: operationSignups.operationId,
            userId: operationSignups.userId,
            displayName: users.displayName,
            rank: users.rank,
            slotRole: operationSignups.slotRole,
            status: operationSignups.status,
            rankWarning: operationSignups.rankWarning,
          })
          .from(operationSignups)
          .innerJoin(users, eq(operationSignups.userId, users.id))
          .where(inArray(operationSignups.operationId, opIds))
          .orderBy(asc(operationSignups.id))
      : [];

  const signupsByOp = new Map<number, typeof signups>();
  for (const s of signups) {
    const arr = signupsByOp.get(s.operationId) ?? [];
    arr.push(s);
    signupsByOp.set(s.operationId, arr);
  }

  return NextResponse.json({
    operations: ops.map((o) => ({ ...o, signups: signupsByOp.get(o.id) ?? [] })),
    heists,
    businesses,
    guildId: ctx.settings.guildId,
  });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageOperations(ctx.user.rank)) {
    return NextResponse.json({ error: "Only Officer/Leader can create operations" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = OperationCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  const isBizwar = parsed.data.type === "bizwar";
  const betAmount = isBizwar ? parsed.data.betAmount : 0;

  const [created] = await db
    .insert(operations)
    .values({
      seasonId: ctx.activeSeason.id,
      type: parsed.data.type,
      title: parsed.data.title,
      targetId: parsed.data.targetId,
      format: parsed.data.format,
      scheduledAt: new Date(parsed.data.scheduledAt),
      betAmount,
      betStatus: isBizwar && betAmount > 0 ? "pending" : "none",
      notes: parsed.data.notes,
      createdByUserId: ctx.user.id,
    })
    .returning();

  if (isBizwar && betAmount > 0) {
    await db.insert(ledgerEntries).values({
      seasonId: ctx.activeSeason.id,
      wallet: "clean",
      direction: "out",
      category: "bizwar_bet",
      amount: betAmount,
      note: `Bet for ${parsed.data.title}`,
      operationId: created!.id,
      actorUserId: ctx.user.id,
    });
  }

  await callBotBridge(`/internal/operations/${created!.id}/sync`, "POST", {
    createVoiceChannel: parsed.data.createVoiceChannel,
  });
  await emitRealtimeEvent({ topic: "operations", id: created!.id });
  if (isBizwar && betAmount > 0) {
    await emitRealtimeEvent({ topic: "treasury", id: created!.id });
  }
  return NextResponse.json({ ok: true, operation: created });
}

export async function PATCH(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    operationId?: number;
    action?: "join" | "reserve" | "leave" | "complete" | "cancel";
    slotRole?: string;
  };

  const operationId = Number(body.operationId);
  if (
    !Number.isInteger(operationId) ||
    operationId <= 0 ||
    operationId > MAX_PG_INT4 ||
    !body.action
  ) {
    return NextResponse.json({ error: "Valid operationId and action required" }, { status: 400 });
  }

  const db = getDb();
  const [op] = await db
    .select()
    .from(operations)
    .where(eq(operations.id, operationId))
    .limit(1);
  if (!op) return NextResponse.json({ error: "Operation not found" }, { status: 404 });

  if (body.action === "leave" || body.action === "join" || body.action === "reserve") {
    if (op.seasonId !== ctx.activeSeason.id || op.status !== "open") {
      return NextResponse.json(
        { error: "Signups are only allowed on open operations in the active season" },
        { status: 409 }
      );
    }

    if (body.action === "leave") {
      await db
        .delete(operationSignups)
        .where(
          and(
            eq(operationSignups.operationId, op.id),
            eq(operationSignups.userId, ctx.user.id)
          )
        );
      await callBotBridge(`/internal/operations/${op.id}/sync`, "POST");
      await emitRealtimeEvent({ topic: "operations", id: op.id });
      return NextResponse.json({ ok: true });
    }

    const slotRole =
      typeof body.slotRole === "string" && body.slotRole.trim()
        ? body.slotRole.trim().slice(0, 40)
        : undefined;
    const rankWarning =
      op.type === "bizwar" && !isEligibleForBizwarInGame(ctx.user.rank);

    const [existing] = await db
      .select()
      .from(operationSignups)
      .where(
        and(
          eq(operationSignups.operationId, op.id),
          eq(operationSignups.userId, ctx.user.id)
        )
      )
      .limit(1);

    if (existing) {
      await db
        .update(operationSignups)
        .set({
          status: body.action === "reserve" ? "reserve" : "joined",
          slotRole: slotRole || existing.slotRole,
          rankWarning,
          updatedAt: new Date(),
        })
        .where(eq(operationSignups.id, existing.id));
    } else {
      await db.insert(operationSignups).values({
        operationId: op.id,
        userId: ctx.user.id,
        slotRole: slotRole || ctx.user.rank,
        status: body.action === "reserve" ? "reserve" : "joined",
        rankWarning,
      });
    }

    await callBotBridge(`/internal/operations/${op.id}/sync`, "POST");
    await emitRealtimeEvent({ topic: "operations", id: op.id });
    return NextResponse.json({ ok: true, rankWarning });
  }

  if (body.action === "cancel") {
    if (!canManageOperations(ctx.user.rank)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const [claimed] = await db
      .update(operations)
      .set({
        status: "cancelled",
        outcome: "cancelled",
        betStatus: op.betStatus === "pending" ? "refunded" : op.betStatus,
      })
      .where(
        and(
          eq(operations.id, op.id),
          eq(operations.seasonId, ctx.activeSeason.id),
          eq(operations.status, "open")
        )
      )
      .returning();

    if (!claimed) {
      return NextResponse.json(
        { error: "Only open operations in active season can be cancelled" },
        { status: 409 }
      );
    }

    const hadPendingBet = claimed.betAmount > 0 && op.betStatus === "pending";
    if (hadPendingBet) {
      await db
        .delete(ledgerEntries)
        .where(
          and(
            eq(ledgerEntries.operationId, claimed.id),
            eq(ledgerEntries.category, "bizwar_bet")
          )
        );
    }

    if (claimed.discordChannelId && claimed.discordMessageId) {
      await callBotBridge("/internal/operations/delete-message", "POST", {
        channelId: claimed.discordChannelId,
        messageId: claimed.discordMessageId,
      });
    }

    let voiceDeleted = !claimed.discordVoiceChannelId;
    if (claimed.discordVoiceChannelId) {
      const vcRes = await callBotBridge<{ deleted?: boolean }>(
        "/internal/operations/cleanup-voice",
        "POST",
        { channelId: claimed.discordVoiceChannelId }
      );
      voiceDeleted = Boolean(vcRes.ok && vcRes.data?.deleted);
    }

    if (voiceDeleted) {
      await db.delete(operations).where(eq(operations.id, claimed.id));
    } else {
      await db
        .update(operations)
        .set({ discordMessageId: null })
        .where(eq(operations.id, claimed.id));
    }

    await emitRealtimeEvent({ topic: "operations", id: claimed.id });
    if (hadPendingBet) {
      await emitRealtimeEvent({ topic: "treasury", id: claimed.id });
    }
    return NextResponse.json({ ok: true, deleted: voiceDeleted });
  }

  // Officer+ actions: complete
  if (!canManageOperations(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedComplete = OperationCompleteSchema.safeParse({
    ...(body as Record<string, unknown>),
    operationId,
  });
  if (!parsedComplete.success) {
    return NextResponse.json({ error: parsedComplete.error.flatten() }, { status: 400 });
  }
  const completeInput = parsedComplete.data;

  if (op.type === "bizwar" && !completeInput.betOutcome) {
    return NextResponse.json(
      { error: "betOutcome is required when completing a bizwar" },
      { status: 400 }
    );
  }

  const signups = await db
    .select()
    .from(operationSignups)
    .where(eq(operationSignups.operationId, op.id))
    .orderBy(asc(operationSignups.id));

  let attendedCount = 0;
  const decisions: Array<{
    signup: (typeof signups)[number];
    decision: "attended" | "noshow";
  }> = [];

  for (const s of signups) {
    const decision =
      completeInput.attendance?.[String(s.userId)] ??
      (s.status === "joined" ? "attended" : "skip");
    if (!decision || decision === "skip") continue;
    if (decision === "attended") attendedCount += 1;
    decisions.push({ signup: s, decision });
  }

  if (op.type === "bizwar" && completeInput.betOutcome === "won") {
    const payout = (completeInput.rewardAmount ?? 0) + op.betAmount;
    if (payout > MAX_PG_INT4) {
      return NextResponse.json({ error: "Bizwar payout exceeds maximum limit" }, { status: 400 });
    }
  }

  const resolvedOutcome =
    op.type === "bizwar"
      ? completeInput.betOutcome === "won"
        ? "success"
        : completeInput.betOutcome === "burned"
        ? "failed"
        : completeInput.outcome
      : completeInput.outcome;

  const isFailedNonBizwar = op.type !== "bizwar" && resolvedOutcome === "failed";
  const payoutCalc = isFailedNonBizwar
    ? {
        totalLootUsd: 0,
        clanSharePct: completeInput.clanSharePct,
        clanShareUsd: 0,
        perMemberShareUsd: 0,
        attendedCount,
      }
    : calculateOperationPayout({
        totalLootUsd: completeInput.totalLootUsd,
        clanSharePct: completeInput.clanSharePct,
        attendedCount,
        clanDepositOverrideUsd: completeInput.clanDepositDirtyUsd,
      });

  if (payoutCalc.clanShareUsd > MAX_PG_INT4) {
    return NextResponse.json({ error: "Clan share exceeds maximum limit" }, { status: 400 });
  }

  const nextBetStatus =
    op.type === "bizwar" && completeInput.betOutcome
      ? completeInput.betOutcome
      : op.betStatus;

  const [claimedOp] = await db
    .update(operations)
    .set({
      status: "completed",
      outcome: resolvedOutcome,
      betStatus: nextBetStatus,
      totalLootUsd: payoutCalc.totalLootUsd,
      clanSharePct: payoutCalc.clanSharePct,
      clanShareUsd: payoutCalc.clanShareUsd,
      perMemberShareUsd: payoutCalc.perMemberShareUsd,
      payoutWallet: completeInput.payoutWallet,
      summaryNotes: completeInput.summaryNotes || null,
    })
    .where(
      and(
        eq(operations.id, op.id),
        eq(operations.seasonId, ctx.activeSeason.id),
        eq(operations.status, "open")
      )
    )
    .returning();

  if (!claimedOp) {
    return NextResponse.json(
      { error: "Operation already completed, cancelled, or belongs to another season" },
      { status: 409 }
    );
  }

  let rosterTouched = false;
  for (const { signup: s, decision } of decisions) {
    await db
      .update(operationSignups)
      .set({ status: decision, updatedAt: new Date() })
      .where(eq(operationSignups.id, s.id));

    if (decision === "attended") {
      rosterTouched = true;
      const reasonCode =
        op.type === "bizwar"
          ? "op_attended_bizwar"
          : op.type === "convoy"
          ? "op_attended_convoy"
          : "op_attended_heist";
      await applyReputationDelta({
        seasonId: ctx.activeSeason.id,
        userId: s.userId,
        delta: REPUTATION_DELTAS[reasonCode],
        reasonCode,
        refType: "operation",
        refId: op.id,
        note: op.title,
        actorUserId: ctx.user.id,
        opsAttendedInc: 1,
      });
    } else if (decision === "noshow" && s.status === "joined") {
      rosterTouched = true;
      const reasonCode = op.type === "bizwar" ? "op_noshow_bizwar" : "op_noshow_heist";
      await applyReputationDelta({
        seasonId: ctx.activeSeason.id,
        userId: s.userId,
        delta: REPUTATION_DELTAS[reasonCode],
        reasonCode,
        refType: "operation",
        refId: op.id,
        note: op.title,
        actorUserId: ctx.user.id,
        opsMissedInc: 1,
      });
    }
  }

  let ledgerTouched = false;
  if (op.type === "bizwar" && completeInput.betOutcome) {
    if (completeInput.betOutcome === "won") {
      const payout = (completeInput.rewardAmount ?? 0) + op.betAmount;
      if (payout > 0) {
        ledgerTouched = true;
        await db.insert(ledgerEntries).values({
          seasonId: ctx.activeSeason.id,
          wallet: "clean",
          direction: "in",
          category: "bizwar_win",
          amount: payout,
          note: `Bizwar win: ${op.title}`,
          operationId: op.id,
          actorUserId: ctx.user.id,
        });
      }
    } else if (completeInput.betOutcome === "refunded" && op.betAmount > 0) {
      ledgerTouched = true;
      await db.insert(ledgerEntries).values({
        seasonId: ctx.activeSeason.id,
        wallet: "clean",
        direction: "in",
        category: "bizwar_win",
        amount: op.betAmount,
        note: `Bizwar sit-down refunded: ${op.title}`,
        operationId: op.id,
        actorUserId: ctx.user.id,
      });
    }
  }

  if (payoutCalc.clanShareUsd > 0) {
    ledgerTouched = true;
    const noteParts = [`Clan share: ${op.title}`];
    if (payoutCalc.totalLootUsd > 0) {
      noteParts.push(
        `Loot $${payoutCalc.totalLootUsd.toLocaleString("en-US")} (${payoutCalc.clanSharePct}% treasury, $${payoutCalc.perMemberShareUsd.toLocaleString("en-US")}/member x${attendedCount})`
      );
    }
    if (completeInput.summaryNotes) {
      noteParts.push(completeInput.summaryNotes);
    }
    await db.insert(ledgerEntries).values({
      seasonId: ctx.activeSeason.id,
      wallet: completeInput.payoutWallet,
      direction: "in",
      category: "loot_split",
      amount: payoutCalc.clanShareUsd,
      note: noteParts.join(" · "),
      operationId: op.id,
      actorUserId: ctx.user.id,
    });
  }

  if (claimedOp.discordVoiceChannelId) {
    const vcRes = await callBotBridge<{ deleted?: boolean }>(
      "/internal/operations/cleanup-voice",
      "POST",
      { channelId: claimedOp.discordVoiceChannelId }
    );
    if (vcRes.ok && vcRes.data?.deleted) {
      await db
        .update(operations)
        .set({ discordVoiceChannelId: null })
        .where(eq(operations.id, op.id));
    }
  }

  await callBotBridge(`/internal/operations/${op.id}/sync`, "POST");
  await emitRealtimeEvent({ topic: "operations", id: op.id });
  if (rosterTouched) {
    await emitRealtimeEvent({ topic: "roster" });
  }
  if (ledgerTouched) {
    await emitRealtimeEvent({ topic: "treasury", id: op.id });
  }
  return NextResponse.json({ ok: true });
}
