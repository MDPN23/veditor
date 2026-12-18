import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { EditPlanSchema } from "../src/types/editPlan";
import { cleanWorkspace } from "./clean";

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "video";
}

function getLocalDateStamp(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function resolveUniqueOutputPath(outDir: string, title: string): string {
  const baseName = `${getLocalDateStamp()}_${slugifyTitle(title)}`;
  let candidate = path.join(outDir, `${baseName}.mp4`);
  let counter = 2;
  while (existsSync(candidate)) {
    candidate = path.join(outDir, `${baseName}-${counter}.mp4`);
    counter++;
  }
  return candidate;
}

async function main() {
  const rootDir = process.cwd();
  const planPath =
    getArgValue("--plan") ?? path.join(rootDir, "data", "edit-plan.json");
  const customOut = getArgValue("--out");
  const keepFiles = process.argv.includes("--keep-files");
  const keepRaw = process.argv.includes("--keep-raw");

  if (!existsSync(planPath)) {
    throw new Error(
      `Edit plan not found at ${planPath}. Run 'bun run pipeline' first.`
    );
  }

  const editPlan = EditPlanSchema.parse(
    JSON.parse(readFileSync(planPath, "utf-8"))
  );

  const outDir = path.join(rootDir, "out");
  mkdirSync(outDir, { recursive: true });

  const outputPath = customOut
    ? path.resolve(rootDir, customOut)
    : resolveUniqueOutputPath(outDir, editPlan.title);
  mkdirSync(path.dirname(outputPath), { recursive: true });

  const relOutput = path.relative(rootDir, outputPath);
  const relPlan = path.relative(rootDir, planPath);

  console.log("==================================================");
  console.log("  veditor — Publish-Ready Render");
  console.log("==================================================");
  console.log(`  Plan   : ${relPlan}`);
  console.log(`  Output : ${relOutput}`);
  console.log(
    `  Cleanup: ${
      keepFiles
        ? "disabled (--keep-files)"
        : keepRaw
          ? "auto after success (keeping raw/)"
          : "auto after success (full clean, keeping out/ & .whisper/)"
    }\n`
  );

  const proc = Bun.spawn(
    [
      "bunx",
      "remotion",
      "render",
      "src/index.ts",
      "MainComposition",
      outputPath,
      `--props=${planPath}`,
    ],
    {
      stdout: "inherit",
      stderr: "inherit",
      stdin: "inherit",
    }
  );

  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    console.error(
      `\n[render] Remotion render failed (exit ${exitCode}). No files were deleted.`
    );
    process.exit(exitCode);
  }

  if (!existsSync(outputPath) || statSync(outputPath).size === 0) {
    console.error(
      `\n[render] Expected output file ${relOutput} is missing or empty. No files were deleted.`
    );
    process.exit(1);
  }

  const sizeMb = (statSync(outputPath).size / (1024 * 1024)).toFixed(1);
  console.log(`\n[render] Render verified -> ${relOutput} (${sizeMb} MB)`);

  if (!keepFiles) {
    console.log("\n[render] Cleaning up intermediate & raw working files...");
    cleanWorkspace({ rootDir, keepRaw });
  } else {
    console.log("\n[render] Skipping cleanup (--keep-files).");
  }

  console.log("\n==================================================");
  console.log(`  Publish-ready video: ${relOutput} (${sizeMb} MB)`);
  console.log("==================================================");
}

main().catch((err) => {
  console.error(
    `[render] Error: ${err instanceof Error ? err.message : String(err)}`
  );
  process.exit(1);
});
