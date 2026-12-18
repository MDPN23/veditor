import { GoogleGenAI } from "@google/genai";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  EditPlanSchema,
  type MotionGraphicCue,
} from "../src/types/editPlan";

export interface VisualizeOptions {
  planPath?: string;
  id?: string;
  force?: boolean;
  dryRun?: boolean;
  model?: string;
}

export interface VisualizeResult {
  total: number;
  generated: string[];
  skipped: string[];
  commands: Array<{ id: string; kind: string; title: string; command: string }>;
}

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function extractValidSvg(rawText: string): string | null {
  const cleaned = rawText
    .replace(/^```(?:svg|xml)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const match = cleaned.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) return null;
  const svg = match[0].trim();
  if (/<script[\s>]/i.test(svg) || /<foreignObject[\s>]/i.test(svg)) {
    return null;
  }
  if (!/viewBox\s*=/i.test(svg)) {
    return null;
  }
  return svg;
}

async function generateSvgIllustration(
  ai: GoogleGenAI,
  model: string,
  cue: MotionGraphicCue
): Promise<string> {
  const spec = cue.visualSpec!;
  const accent = cue.accentColor || "#38BDF8";
  const prompt = `You are an expert motion-graphics vector illustrator for high-retention dark-mode vertical videos.
Generate ONE standalone, crisp, publication-grade SVG infographic illustration (viewBox="0 0 920 500" width="920" height="500").

Context:
- Card Title: ${cue.title}
${cue.subtitle ? `- Subtitle / Context: ${cue.subtitle}` : ""}
${cue.tag ? `- Category Tag: ${cue.tag}` : ""}
- Primary Accent Color: ${accent}
- Visual Brief: ${spec.prompt || cue.title}
${spec.styleNotes ? `- Style Notes: ${spec.styleNotes}` : ""}

Design Requirements:
1. Dark-mode background using linearGradient (#09090b to #14121d) + subtle radialGradient glows using ${accent} (opacity 0.22-0.34).
2. Clean, bold layout (e.g., 2-panel cause/effect, left-to-right analogy with bold arrow, or focal diagram with top status pill).
3. Use crisp geometric vector icons (shapes, paths, circles, rounded rects) — NEVER use <image>, external URLs, <script>, or <foreignObject>.
4. All text MUST use font-family="system-ui, sans-serif", high contrast (#FFFFFF, #E4E4E7, ${accent}), generous padding, and stay strictly inside the 920x500 canvas with NO text overlap or clipping.
5. Keep all labels concise and in the EXACT same language as the Card Title & Visual Brief.
6. Output ONLY the raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 500" width="920" height="500">...</svg> markup with no markdown fences or commentary.`;

  let lastError = "Invalid SVG response";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: attempt === 1 ? 0.5 : 0.25,
        maxOutputTokens: 8192,
      },
    });
    const text = response.text ?? "";
    const svg = extractValidSvg(text);
    if (svg) {
      return svg;
    }
    lastError = `Attempt ${attempt}/3 returned invalid or unsafe SVG (len=${text.length})`;
    console.warn(`[visualize] [${cue.id}] ${lastError}`);
  }

  throw new Error(`[${cue.id}] Failed to generate valid SVG: ${lastError}`);
}

async function renderMermaidDiagram(
  cue: MotionGraphicCue,
  diagramsDir: string,
  outputPath: string
): Promise<void> {
  const mermaidCode = cue.visualSpec?.mermaidCode?.trim();
  if (!mermaidCode) {
    throw new Error(
      `[${cue.id}] visualSpec.kind is 'mermaid-diagram' but mermaidCode is empty.`
    );
  }

  mkdirSync(diagramsDir, { recursive: true });
  const mmdPath = path.join(diagramsDir, `${cue.id}.mmd`);
  writeFileSync(mmdPath, `${mermaidCode}\n`, "utf-8");

  const encoded = Buffer.from(mermaidCode, "utf-8").toString("base64url");
  const url = `https://mermaid.ink/img/${encoded}?type=png&theme=dark&bgColor=!09090b&width=1200`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `[${cue.id}] mermaid.ink failed: HTTP ${res.status} ${res.statusText} ${body.slice(0, 200)}`
    );
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) {
    throw new Error(`[${cue.id}] mermaid.ink returned an empty PNG.`);
  }
  writeFileSync(outputPath, buf);
}

export async function visualize(
  options: VisualizeOptions = {}
): Promise<VisualizeResult> {
  const rootDir = process.cwd();
  const planPath = options.planPath ?? path.join(rootDir, "data", "edit-plan.json");
  const publicDir = path.join(rootDir, "public");
  const assetsDir = path.join(publicDir, "assets");
  const diagramsDir = path.join(rootDir, "data", "diagrams");
  const model = options.model ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
  const force = options.force ?? false;
  const dryRun = options.dryRun ?? false;

  if (!existsSync(planPath)) {
    throw new Error(
      `Edit plan not found at ${planPath}. Run 'bun run direct' first.`
    );
  }

  const editPlan = EditPlanSchema.parse(
    JSON.parse(readFileSync(planPath, "utf-8"))
  );

  let targetCues = editPlan.motions.filter((m) => Boolean(m.visualSpec));
  if (options.id) {
    targetCues = targetCues.filter((m) => m.id === options.id);
    if (targetCues.length === 0) {
      const available = editPlan.motions
        .filter((m) => Boolean(m.visualSpec))
        .map((m) => m.id);
      throw new Error(
        `No visualSpec motion found with id "${options.id}". Available: ${
          available.length > 0 ? available.join(", ") : "(none)"
        }`
      );
    }
  }

  const commands = targetCues.map((cue) => ({
    id: cue.id,
    kind: cue.visualSpec!.kind,
    title: cue.title,
    command: cue.visualSpec!.command || `bun run visualize --id ${cue.id} --force`,
  }));

  if (targetCues.length === 0) {
    console.log("[visualize] No motions with visualSpec found in edit-plan.json.");
    return { total: 0, generated: [], skipped: [], commands: [] };
  }

  if (dryRun) {
    console.log(
      `[visualize] Dry run — ${targetCues.length} visual cue(s) in ${path.relative(rootDir, planPath)}:`
    );
    for (const cue of targetCues) {
      const spec = cue.visualSpec!;
      const relAsset =
        cue.imageSrc ||
        (spec.kind === "mermaid-diagram"
          ? `assets/diagram-${cue.id}.png`
          : `assets/illus-${cue.id}.svg`);
      const outPath = path.join(publicDir, relAsset);
      const status = existsSync(outPath)
        ? force
          ? "would overwrite"
          : "exists (skip unless --force)"
        : "would generate";
      console.log(`  - [${cue.id}] (${spec.kind}) -> public/${relAsset} [${status}]`);
      console.log(`      Command: ${spec.command || `bun run visualize --id ${cue.id} --force`}`);
    }
    return {
      total: targetCues.length,
      generated: [],
      skipped: targetCues.map((c) => c.id),
      commands,
    };
  }

  mkdirSync(assetsDir, { recursive: true });

  const needsGemini = targetCues.some(
    (c) => c.visualSpec?.kind === "svg-illustration"
  );
  let ai: GoogleGenAI | null = null;
  if (needsGemini) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "your_gemini_api_key_here") {
      throw new Error(
        "GEMINI_API_KEY is required to generate SVG illustrations. Check your .env file."
      );
    }
    ai = new GoogleGenAI({ apiKey });
  }

  const generated: string[] = [];
  const skipped: string[] = [];
  let planMutated = false;

  for (const cue of targetCues) {
    const spec = cue.visualSpec!;
    const expectedImageSrc =
      cue.imageSrc ||
      (spec.kind === "mermaid-diagram"
        ? `assets/diagram-${cue.id}.png`
        : `assets/illus-${cue.id}.svg`);
    const expectedCommand =
      spec.command || `bun run visualize --id ${cue.id} --force`;

    if (cue.imageSrc !== expectedImageSrc) {
      cue.imageSrc = expectedImageSrc;
      planMutated = true;
    }
    if (spec.command !== expectedCommand) {
      spec.command = expectedCommand;
      planMutated = true;
    }

    const outPath = path.join(publicDir, expectedImageSrc);
    mkdirSync(path.dirname(outPath), { recursive: true });

    if (existsSync(outPath) && !force) {
      console.log(
        `[visualize] Skip [${cue.id}] (already exists -> public/${expectedImageSrc}; use --force to regenerate)`
      );
      skipped.push(cue.id);
      continue;
    }

    if (spec.kind === "mermaid-diagram") {
      console.log(`[visualize] Rendering Mermaid diagram [${cue.id}]...`);
      await renderMermaidDiagram(cue, diagramsDir, outPath);
      console.log(`[visualize] Done [${cue.id}] -> public/${expectedImageSrc}`);
      generated.push(cue.id);
    } else {
      console.log(
        `[visualize] Generating SVG illustration [${cue.id}] via Gemini (${model})...`
      );
      const svg = await generateSvgIllustration(ai!, model, cue);
      writeFileSync(outPath, `${svg}\n`, "utf-8");
      console.log(
        `[visualize] Done [${cue.id}] -> public/${expectedImageSrc} (${svg.length} bytes)`
      );
      generated.push(cue.id);
    }
  }

  if (planMutated) {
    writeFileSync(planPath, JSON.stringify(editPlan, null, 2), "utf-8");
  }

  console.log(
    `[visualize] Complete: ${generated.length} generated, ${skipped.length} skipped.`
  );
  return { total: targetCues.length, generated, skipped, commands };
}

if (import.meta.main) {
  const id = getArgValue("--id");
  const planPath = getArgValue("--plan");
  const model = getArgValue("--model");
  const force = process.argv.includes("--force");
  const dryRun = process.argv.includes("--dry-run");

  visualize({ id, planPath, model, force, dryRun }).catch((err) => {
    console.error(
      `[visualize] Error: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  });
}
