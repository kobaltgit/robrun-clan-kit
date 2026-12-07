import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const DATA_DIR = path.join(process.cwd(), "data");

async function readJson(relPath: string) {
  const full = path.join(DATA_DIR, relPath);
  return JSON.parse(await fs.readFile(full, "utf8")) as unknown;
}

async function main() {
  const items = z.array(z.object({ id: z.string(), name_ru: z.string(), name_en: z.string() })).parse(
    await readJson("items.json")
  );
  const weapons = z
    .array(z.object({ id: z.string(), damage: z.number(), rounds_per_minute: z.number().positive() }))
    .parse(await readJson("weapons.json"));
  const shipments = z
    .array(z.object({ id: z.string(), name_en: z.string(), unlock_cost_usd: z.number() }))
    .parse(await readJson("shipments.json"));
  const heists = z
    .array(z.object({ id: z.string(), name_en: z.string(), x: z.number(), y: z.number() }))
    .parse(await readJson("heists.json"));
  const businesses = z
    .array(z.object({ id: z.string(), format: z.enum(["3v3", "6v6", "12v12"]), min_bet_usd: z.number() }))
    .parse(await readJson("businesses.json"));
  const barters = z.array(z.object({ id: z.string(), output_name_ru: z.string() })).parse(
    await readJson("barters.json")
  );
  const lootyBay = z
    .object({ width: z.number(), height: z.number(), points: z.array(z.object({ id: z.string(), x: z.number(), y: z.number() })) })
    .parse(await readJson("maps/looty-bay.json"));
  const settlements = z
    .object({
      regions: z.array(z.object({ id: z.string(), title: z.string(), path: z.string() })),
      hexes: z.array(z.object({ id: z.string(), type: z.string(), path: z.string() })),
    })
    .parse(await readJson("maps/settlements.json"));
  const salesCenter = z
    .object({ width: z.number(), height: z.number(), points: z.array(z.object({ id: z.string() })) })
    .parse(await readJson("maps/sales-center.json"));
  const lennysMotel = z
    .object({ width: z.number(), height: z.number(), points: z.array(z.object({ id: z.string() })) })
    .parse(await readJson("maps/lennys-motel.json"));
  const prison = z
    .object({ width: z.number(), height: z.number(), points: z.array(z.object({ id: z.string() })) })
    .parse(await readJson("maps/prison.json"));

  console.log(
    `[validate-data] OK: items=${items.length}, weapons=${weapons.length}, shipments=${shipments.length}, heists=${heists.length}, businesses=${businesses.length}, barters=${barters.length}, lootyBayPoints=${lootyBay.points.length}, regions=${settlements.regions.length}, hexes=${settlements.hexes.length}, salesCenter=${salesCenter.points.length}, lennysMotel=${lennysMotel.points.length}, prison=${prison.points.length}`
  );
}

main().catch((err) => {
  console.error("[validate-data] Validation failed:", err);
  process.exit(1);
});
