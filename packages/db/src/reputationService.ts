import { eq, sql } from "drizzle-orm";
import type { ReputationReasonCode } from "@robrun/shared";
import { getDb } from "./index.js";
import { reputationLogs, userSeasonStats, users } from "./schema.js";

export async function applyReputationDelta(params: {
  seasonId: number;
  userId: number;
  delta: number;
  reasonCode: ReputationReasonCode;
  refType?: string;
  refId?: number;
  note?: string;
  actorUserId?: number;
  opsAttendedInc?: number;
  opsMissedInc?: number;
  treasuryInc?: number;
}) {
  const db = getDb();
  if (params.delta !== 0) {
    await db.insert(reputationLogs).values({
      seasonId: params.seasonId,
      userId: params.userId,
      delta: params.delta,
      reasonCode: params.reasonCode,
      refType: params.refType,
      refId: params.refId,
      note: params.note,
      actorUserId: params.actorUserId,
    });

    await db
      .update(users)
      .set({
        allTimeRep: sql`${users.allTimeRep} + ${params.delta}`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, params.userId));
  }

  const opsAttendedInc = params.opsAttendedInc ?? 0;
  const opsMissedInc = params.opsMissedInc ?? 0;
  const treasuryInc = params.treasuryInc ?? 0;

  await db
    .insert(userSeasonStats)
    .values({
      seasonId: params.seasonId,
      userId: params.userId,
      seasonRep: params.delta,
      opsAttended: opsAttendedInc,
      opsMissed: opsMissedInc,
      treasuryContributed: treasuryInc,
    })
    .onConflictDoUpdate({
      target: [userSeasonStats.seasonId, userSeasonStats.userId],
      set: {
        seasonRep: sql`${userSeasonStats.seasonRep} + ${params.delta}`,
        opsAttended: sql`${userSeasonStats.opsAttended} + ${opsAttendedInc}`,
        opsMissed: sql`${userSeasonStats.opsMissed} + ${opsMissedInc}`,
        treasuryContributed: sql`${userSeasonStats.treasuryContributed} + ${treasuryInc}`,
      },
    });
}
