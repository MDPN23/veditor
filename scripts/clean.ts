import {
  existsSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";

export interface CleanOptions {
  rootDir?: string;
  dryRun?: boolean;
  keepRaw?: boolean;
}

export interface CleanResult {
  removedPaths: string[];
  bytesFreed: number;
}

function getPathSizeBytes(targetPath: string): number {
  if (!existsSync(targetPath)) return 0;
  const stat = statSync(targetPath);
  if (stat.isFile()) return stat.size;
  if (stat.isDirectory()) {
    let total = 0;
    for (const entry of readdirSync(targetPath)) {
      total += getPathSizeBytes(path.join(targetPath, entry));
    }
    return total;
  }
  return 0;
}

function collectDirectoryChildren(dirPath: string): string[] {
  if (!existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dirPath)) {
    if (entry === ".gitkeep") continue;
    results.push(path.join(dirPath, entry));
  }
  return results;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${bytes} B`;
}

export function cleanWorkspace(options: CleanOptions = {}): CleanResult {
  const rootDir = options.rootDir ?? process.cwd();
  const dryRun = options.dryRun ?? false;
  const keepRaw = options.keepRaw ?? false;

  const dataDir = path.join(rootDir, "data");
  const publicDir = path.join(rootDir, "public");
  const rawDir = path.join(rootDir, "raw");

  const candidates: string[] = [
    path.join(dataDir, "transcript.json"),
    path.join(dataDir, "edit-plan.json"),
    ...collectDirectoryChildren(path.join(dataDir, "diagrams")),
    path.join(publicDir, "processed.mp4"),
    path.join(publicDir, ".concat.mp4"),
    path.join(publicDir, ".auto-edited.mp4"),
    path.join(publicDir, "audio.wav"),
    ...collectDirectoryChildren(path.join(publicDir, "assets")),
    ...(keepRaw ? [] : collectDirectoryChildren(rawDir)),
  ];

  const existingTargets = candidates.filter((p) => existsSync(p));
  if (existingTargets.length === 0) {
    console.log("[clean] Workspace is already clean.");
    return { removedPaths: [], bytesFreed: 0 };
  }

  let bytesFreed = 0;
  const removedPaths: string[] = [];

  for (const target of existingTargets) {
    const size = getPathSizeBytes(target);
    bytesFreed += size;
    const rel = path.relative(rootDir, target);
    removedPaths.push(rel);

    if (dryRun) {
      console.log(`  [dry-run] would remove ${rel} (${formatBytes(size)})`);
    } else {
      rmSync(target, { recursive: true, force: true });
      console.log(`  - removed ${rel} (${formatBytes(size)})`);
    }
  }

  const verb = dryRun ? "Would free" : "Freed";
  console.log(
    `[clean] ${verb} ${formatBytes(bytesFreed)} across ${removedPaths.length} item(s). Preserved out/ and .whisper/.`
  );
  return { removedPaths, bytesFreed };
}

if (import.meta.main) {
  const dryRun = process.argv.includes("--dry-run");
  const keepRaw = process.argv.includes("--keep-raw");
  cleanWorkspace({ dryRun, keepRaw });
}
