import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "dist-release");
const ARCHIVE_NAME = "robrun-assets-pack.tar.gz";
const SHA_NAME = `${ARCHIVE_NAME}.sha256`;
const MANIFEST_NAME = "assets-manifest.json";

const REQUIRED_GROUPS = ["icons", "maps", "tiles"] as const;

function countFiles(dir: string): { files: number; bytes: number } {
  if (!fs.existsSync(dir)) return { files: 0, bytes: 0 };
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countFiles(full);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += fs.statSync(full).size;
    }
  }
  return { files, bytes };
}

function main() {
  const args = process.argv.slice(2);
  const uploadIdx = args.indexOf("--upload");
  const uploadTag = uploadIdx >= 0 ? args[uploadIdx + 1] : undefined;

  const publicDir = path.join(ROOT, "apps/web/public");
  const stats: Record<string, { files: number; bytes: number }> = {};

  for (const group of REQUIRED_GROUPS) {
    const dir = path.join(publicDir, group);
    const groupStats = countFiles(dir);
    if (groupStats.files === 0) {
      throw new Error(
        `Missing or empty "${dir}". Run "pnpm data:icons" and "pnpm data:tiles" first.`
      );
    }
    stats[group] = groupStats;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const archivePath = path.join(OUT_DIR, ARCHIVE_NAME);
  const shaPath = path.join(OUT_DIR, SHA_NAME);
  const manifestPath = path.join(OUT_DIR, MANIFEST_NAME);

  execFileSync(
    "tar",
    [
      "-czf",
      archivePath,
      "apps/web/public/icons",
      "apps/web/public/maps",
      "apps/web/public/tiles",
    ],
    { cwd: ROOT, stdio: "inherit" }
  );

  const hash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(archivePath))
    .digest("hex");
  const archiveSize = fs.statSync(archivePath).size;

  fs.writeFileSync(shaPath, `${hash}  ${ARCHIVE_NAME}\n`, "utf8");
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        archive: ARCHIVE_NAME,
        archiveBytes: archiveSize,
        sha256: hash,
        groups: stats,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  console.log(`[pack-assets] Created ${archivePath} (${(archiveSize / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`[pack-assets] SHA-256: ${hash}`);
  console.log(
    `[pack-assets] Contents: icons=${stats.icons!.files}, maps=${stats.maps!.files}, tiles=${stats.tiles!.files}`
  );

  if (uploadTag) {
    console.log(`[pack-assets] Uploading to GitHub Release ${uploadTag} via gh CLI...`);
    execFileSync(
      "gh",
      ["release", "upload", uploadTag, archivePath, shaPath, manifestPath, "--clobber"],
      { cwd: ROOT, stdio: "inherit" }
    );
    console.log(`[pack-assets] Uploaded assets to release ${uploadTag}.`);
  }
}

main();
