import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const RAW_MAPS = path.join(ROOT, "raw", "maps");
const PUBLIC_MAPS = path.join(ROOT, "apps", "web", "public", "maps");
const PUBLIC_TILES = path.join(ROOT, "apps", "web", "public", "tiles");

const TILE_SIZE = 256;
const MAX_ZOOM = 4; // 2^4 * 256 = 4096

async function buildTilePyramid(sourcePng: string, targetDir: string) {
  try {
    await fs.access(sourcePng);
  } catch {
    console.warn(`[tile-maps] Missing ${sourcePng}, skipping.`);
    return;
  }

  console.log(`[tile-maps] Slicing ${path.basename(sourcePng)} -> ${targetDir}`);
  await fs.rm(targetDir, { recursive: true, force: true });

  const baseBuffer = await sharp(sourcePng).resize(4096, 4096).png().toBuffer();

  for (let z = 0; z <= MAX_ZOOM; z++) {
    const grid = 2 ** z;
    const size = grid * TILE_SIZE;
    const resized =
      size === 4096 ? baseBuffer : await sharp(baseBuffer).resize(size, size).png().toBuffer();

    const jobs: Array<Promise<void>> = [];
    for (let x = 0; x < grid; x++) {
      const colDir = path.join(targetDir, String(z), String(x));
      await fs.mkdir(colDir, { recursive: true });
      for (let y = 0; y < grid; y++) {
        const outPath = path.join(colDir, `${y}.webp`);
        jobs.push(
          sharp(resized)
            .extract({ left: x * TILE_SIZE, top: y * TILE_SIZE, width: TILE_SIZE, height: TILE_SIZE })
            .webp({ quality: 82 })
            .toFile(outPath)
            .then(() => undefined)
        );
      }
    }
    await Promise.all(jobs);
    console.log(`  z=${z}: ${grid}x${grid} tiles`);
  }
}

const WIKI_SVG_SOURCES: Array<{ rawName: string; publicName: string; url: string }> = [
  {
    rawName: "sales-center.svg",
    publicName: "sales-center.svg",
    url: "https://robrunwiki.com/map/game/sectorcenter.306343fd0e.svg",
  },
  {
    rawName: "lennys-motel.svg",
    publicName: "lennys-motel.svg",
    url: "https://robrunwiki.com/map/game/hub.d02c880ab2.svg",
  },
  {
    rawName: "prison.svg",
    publicName: "prison.svg",
    url: "https://robrunwiki.com/map/game/prison.cf4cbfd4da.svg",
  },
  {
    rawName: "settlement-layout-1.svg",
    publicName: "settlement-layout-1.svg",
    url: "https://robrunwiki.com/map/game/settlement.702ac3ba4e.svg",
  },
  {
    rawName: "settlement-layout-2.svg",
    publicName: "settlement-layout-2.svg",
    url: "https://robrunwiki.com/map/game/settlement2.d1706a7809.svg",
  },
];

async function syncSvgAsset(rawName: string, publicName: string, url: string) {
  const rawPath = path.join(RAW_MAPS, rawName);
  const pubPath = path.join(PUBLIC_MAPS, publicName);

  try {
    await fs.access(rawPath);
    await fs.copyFile(rawPath, pubPath);
    console.log(`[tile-maps] Copied cached ${rawName} -> apps/web/public/maps/${publicName}`);
    return;
  } catch {
    // Download into raw/maps/ and copy to public/maps/
  }

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "RobRun-Clan-Kit-TileMaps/0.1" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const svg = await res.text();
    if (!svg.includes("<svg")) throw new Error("Response is not valid SVG");
    await fs.writeFile(rawPath, svg, "utf8");
    await fs.writeFile(pubPath, svg, "utf8");
    console.log(`[tile-maps] Fetched ${url} -> ${publicName} (${svg.length} bytes)`);
  } catch (err) {
    console.warn(`[tile-maps] WARN failed ${url}: ${(err as Error).message}`);
  }
}

async function main() {
  await fs.mkdir(RAW_MAPS, { recursive: true });
  await fs.mkdir(PUBLIC_MAPS, { recursive: true });
  await fs.mkdir(PUBLIC_TILES, { recursive: true });

  // 1. Copy mandatory vector Looty Bay SVG
  const svgSrc = path.join(RAW_MAPS, "looty-bay-game.svg");
  await fs.copyFile(svgSrc, path.join(PUBLIC_MAPS, "looty-bay-game.svg"));
  console.log("[tile-maps] Copied looty-bay-game.svg -> apps/web/public/maps/");

  // 2. Sync real vector schematic SVGs for Sales Center, Lenny's Motel, Prison & Settlement Layouts
  for (const item of WIKI_SVG_SOURCES) {
    await syncSvgAsset(item.rawName, item.publicName, item.url);
  }

  // 3. Slice 4096x4096 satellite & settlements maps into WebP tiles if raw PNGs exist
  const skipTilesIfPresent = process.argv.includes("--svg-only");
  if (!skipTilesIfPresent) {
    await buildTilePyramid(
      path.join(RAW_MAPS, "looty-bay-satellite.png"),
      path.join(PUBLIC_TILES, "looty-bay-satellite")
    );
    await buildTilePyramid(
      path.join(RAW_MAPS, "settlements.png"),
      path.join(PUBLIC_TILES, "settlements")
    );
  }

  console.log("[tile-maps] Complete.");
}

main().catch((err) => {
  console.error("[tile-maps] Fatal:", err);
  process.exit(1);
});
