import { NextRequest, NextResponse } from "next/server";
import {
  and,
  applyReputationDelta,
  desc,
  emitRealtimeEvent,
  eq,
  getDb,
  mapMarkers,
  or,
  users,
} from "@robrun/db";
import {
  canApproveMarkers,
  MapMarkerCreateSchema,
  MAX_PG_INT4,
  REPUTATION_DELTAS,
} from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";
import {
  getBusinessesData,
  getHeistsData,
  getLennysMotelMap,
  getLootyBayMap,
  getPrisonMap,
  getSalesCenterMap,
  getSettlementsMap,
} from "@/lib/gameData";

export async function GET(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const mapId = req.nextUrl.searchParams.get("mapId") || "looty_bay";
  const db = getDb();

  const markers = await db
    .select({
      id: mapMarkers.id,
      mapId: mapMarkers.mapId,
      x: mapMarkers.x,
      y: mapMarkers.y,
      category: mapMarkers.category,
      title: mapMarkers.title,
      description: mapMarkers.description,
      persistence: mapMarkers.persistence,
      approvedUseful: mapMarkers.approvedUseful,
      createdByUserId: mapMarkers.createdByUserId,
      authorName: users.displayName,
      createdAt: mapMarkers.createdAt,
    })
    .from(mapMarkers)
    .leftJoin(users, eq(mapMarkers.createdByUserId, users.id))
    .where(
      and(
        eq(mapMarkers.mapId, mapId),
        or(
          eq(mapMarkers.persistence, "permanent"),
          eq(mapMarkers.seasonId, ctx.activeSeason.id)
        )
      )
    )
    .orderBy(desc(mapMarkers.createdAt));

  let baseData: unknown = null;
  if (mapId === "looty_bay") {
    const [looty, heists, businesses] = await Promise.all([
      getLootyBayMap(),
      getHeistsData(),
      getBusinessesData(),
    ]);
    baseData = { ...looty, heists, businesses };
  } else if (mapId === "settlements") {
    baseData = await getSettlementsMap();
  } else if (mapId === "sales_center") {
    baseData = await getSalesCenterMap();
  } else if (mapId === "lennys_motel") {
    baseData = await getLennysMotelMap();
  } else if (mapId === "prison") {
    baseData = await getPrisonMap();
  }

  return NextResponse.json({ mapId, markers, baseData });
}

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = MapMarkerCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  const [created] = await db
    .insert(mapMarkers)
    .values({
      ...parsed.data,
      seasonId: parsed.data.persistence === "seasonal" ? ctx.activeSeason.id : null,
      createdByUserId: ctx.user.id,
    })
    .returning();

  await emitRealtimeEvent({ topic: "maps", id: created!.id });
  return NextResponse.json({ ok: true, marker: created });
}

export async function PATCH(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canApproveMarkers(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  const markerId = Number(body.id);
  if (!Number.isInteger(markerId) || markerId <= 0 || markerId > MAX_PG_INT4) {
    return NextResponse.json({ error: "Valid marker id required" }, { status: 400 });
  }

  const db = getDb();
  const [updated] = await db
    .update(mapMarkers)
    .set({ approvedUseful: true })
    .where(
      and(
        eq(mapMarkers.id, markerId),
        eq(mapMarkers.approvedUseful, false),
        or(
          eq(mapMarkers.persistence, "permanent"),
          eq(mapMarkers.seasonId, ctx.activeSeason.id)
        )
      )
    )
    .returning();

  if (!updated) {
    const [exists] = await db
      .select({ id: mapMarkers.id })
      .from(mapMarkers)
      .where(eq(mapMarkers.id, markerId))
      .limit(1);
    if (!exists) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true, alreadyApproved: true });
  }

  const grantedRep = Boolean(
    updated.createdByUserId && updated.createdByUserId !== ctx.user.id
  );
  if (grantedRep && updated.createdByUserId) {
    await applyReputationDelta({
      seasonId: ctx.activeSeason.id,
      userId: updated.createdByUserId,
      delta: REPUTATION_DELTAS.marker_approved,
      reasonCode: "marker_approved",
      refType: "map_marker",
      refId: updated.id,
      note: updated.title,
      actorUserId: ctx.user.id,
    });
  }

  await emitRealtimeEvent({ topic: "maps", id: updated.id });
  if (grantedRep) {
    await emitRealtimeEvent({ topic: "roster" });
  }
  return NextResponse.json({ ok: true, grantedRep });
}

export async function DELETE(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0 || id > MAX_PG_INT4) {
    return NextResponse.json({ error: "Valid marker id required" }, { status: 400 });
  }

  const db = getDb();
  const [marker] = await db.select().from(mapMarkers).where(eq(mapMarkers.id, id)).limit(1);
  if (!marker) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (marker.createdByUserId !== ctx.user.id && !canApproveMarkers(ctx.user.rank)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await db.delete(mapMarkers).where(eq(mapMarkers.id, id));
  await emitRealtimeEvent({ topic: "maps", id });
  return NextResponse.json({ ok: true });
}
