import { drizzle } from "drizzle-orm/node-postgres";
import { eq, desc } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema.js";

let poolSingleton: Pool | null = null;

export function getPool(): Pool {
  if (!poolSingleton) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is required");
    }
    poolSingleton = new Pool({ connectionString });
  }
  return poolSingleton;
}

export function getDb() {
  return drizzle({ client: getPool(), schema });
}

export type DbClient = ReturnType<typeof getDb>;

export async function ensureActiveSeasonAndSettings(guildId: string, db = getDb()) {
  const existingSettings = await db
    .select()
    .from(schema.clanSettings)
    .where(eq(schema.clanSettings.guildId, guildId))
    .limit(1);

  let settings = existingSettings[0];
  if (!settings) {
    const inserted = await db
      .insert(schema.clanSettings)
      .values({ guildId })
      .onConflictDoNothing()
      .returning();
    settings =
      inserted[0] ??
      (
        await db
          .select()
          .from(schema.clanSettings)
          .where(eq(schema.clanSettings.guildId, guildId))
          .limit(1)
      )[0]!;
  }

  const existingSeason = await db
    .select()
    .from(schema.seasons)
    .where(eq(schema.seasons.status, "active"))
    .orderBy(desc(schema.seasons.seasonNumber))
    .limit(1);

  let activeSeason = existingSeason[0];
  if (!activeSeason) {
    const wipeAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const insertedSeason = await db
      .insert(schema.seasons)
      .values({
        seasonNumber: 1,
        serverName: "EU #1",
        wipeAt,
        status: "active",
      })
      .returning();
    activeSeason = insertedSeason[0]!;
  }

  return { settings, activeSeason };
}

export * from "./schema.js";
export * from "./realtime.js";
export * from "./reputationService.js";
export {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  isNotNull,
  lt,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
