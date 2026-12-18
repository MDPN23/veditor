import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { EditPlanSchema } from "../src/types/editPlan";

const ROOT_DIR = process.cwd();
const RAW_DIR = path.join(ROOT_DIR, "raw");
const DATA_DIR = path.join(ROOT_DIR, "data");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const ASSETS_DIR = path.join(PUBLIC_DIR, "assets");
const OUT_DIR = path.join(ROOT_DIR, "out");
const ENV_PATH = path.join(ROOT_DIR, ".env");
const PLAN_PATH = path.join(DATA_DIR, "edit-plan.json");
const UI_HTML_PATH = path.join(ROOT_DIR, "scripts", "ui", "index.html");

const PORT = Number(process.env.UI_PORT || 3333);
const HOSTNAME = "127.0.0.1";

const VIDEO_EXTS = new Set([".mp4", ".mov", ".mkv", ".webm", ".m4v"]);
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);

interface LogEntry {
  ts: string;
  stream: "stdout" | "stderr" | "system";
  text: string;
}

interface ActiveJob {
  id: string;
  name: "pipeline" | "render" | "visualize";
  command: string;
  startedAt: number;
  proc: ReturnType<typeof Bun.spawn>;
}

let activeJob: ActiveJob | null = null;
const logBuffer: LogEntry[] = [];
const MAX_LOGS = 500;
const sseClients = new Set<ReadableStreamDefaultController<Uint8Array>>();
const encoder = new TextEncoder();

function broadcastEvent(event: string, data: unknown) {
  const payload = encoder.encode(
    `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  );
  for (const ctrl of sseClients) {
    try {
      ctrl.enqueue(payload);
    } catch {
      sseClients.delete(ctrl);
    }
  }
}

function pushLog(stream: LogEntry["stream"], text: string) {
  const clean = text.replace(/\r/g, "");
  if (!clean) return;
  const entry: LogEntry = {
    ts: new Date().toLocaleTimeString("en-GB", { hour12: false }),
    stream,
    text: clean,
  };
  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOGS) {
    logBuffer.splice(0, logBuffer.length - MAX_LOGS);
  }
  broadcastEvent("log", entry);
}

function parseEnvFile(): Record<string, string> {
  const values: Record<string, string> = {};
  if (!existsSync(ENV_PATH)) return values;
  const content = readFileSync(ENV_PATH, "utf-8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    values[key] = val;
  }
  return values;
}

function updateEnvFile(updates: Record<string, string>) {
  const existing = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, "utf-8") : "";
  const lines = existing ? existing.split(/\r?\n/) : [];
  const handled = new Set<string>();

  const nextLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return line;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) return line;
    const key = trimmed.slice(0, eqIdx).trim();
    if (key in updates) {
      handled.add(key);
      return `${key}=${updates[key]}`;
    }
    return line;
  });

  for (const [key, val] of Object.entries(updates)) {
    if (!handled.has(key)) {
      nextLines.push(`${key}=${val}`);
    }
  }

  writeFileSync(ENV_PATH, `${nextLines.join("\n").replace(/\n+$/, "")}\n`, "utf-8");
}

function listDirFiles(dirPath: string, allowedExts?: Set<string>) {
  if (!existsSync(dirPath)) return [];
  return readdirSync(dirPath)
    .filter((name) => {
      if (name === ".gitkeep" || name.startsWith(".")) return false;
      if (allowedExts && !allowedExts.has(path.extname(name).toLowerCase())) {
        return false;
      }
      const full = path.join(dirPath, name);
      return existsSync(full) && statSync(full).isFile();
    })
    .map((name) => {
      const full = path.join(dirPath, name);
      const st = statSync(full);
      return {
        name,
        sizeBytes: st.size,
        modifiedAt: st.mtimeMs,
      };
    })
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
}

function getStatePayload() {
  const env = parseEnvFile();
  let editPlan = null;
  if (existsSync(PLAN_PATH)) {
    try {
      editPlan = EditPlanSchema.parse(JSON.parse(readFileSync(PLAN_PATH, "utf-8")));
    } catch {
      editPlan = null;
    }
  }

  const apiKey = env.GEMINI_API_KEY || "";
  return {
    settings: {
      hasApiKey: Boolean(apiKey && apiKey !== "your_gemini_api_key_here"),
      apiKeyMasked:
        apiKey.length > 10
          ? `${apiKey.slice(0, 6)}...${apiKey.slice(-4)}`
          : apiKey
            ? "••••••"
            : "",
      geminiModel: env.GEMINI_MODEL || "gemini-2.5-flash",
      whisperLanguage: env.WHISPER_LANGUAGE || "auto",
      autoEditorMargin: env.AUTO_EDITOR_MARGIN || "0.15sec",
    },
    rawFiles: listDirFiles(RAW_DIR, VIDEO_EXTS),
    outFiles: listDirFiles(OUT_DIR, VIDEO_EXTS),
    hasProcessedVideo: existsSync(path.join(PUBLIC_DIR, "processed.mp4")),
    editPlan,
    activeJob: activeJob
      ? {
          id: activeJob.id,
          name: activeJob.name,
          command: activeJob.command,
          startedAt: activeJob.startedAt,
        }
      : null,
  };
}

async function streamReadable(
  readable: ReadableStream<Uint8Array> | null,
  streamName: "stdout" | "stderr"
) {
  if (!readable) return;
  const reader = readable.getReader();
  const decoder = new TextDecoder();
  let carry = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      carry += decoder.decode(value, { stream: true });
      const parts = carry.split(/\n/);
      carry = parts.pop() ?? "";
      for (const line of parts) {
        if (line.trim().length > 0) {
          pushLog(streamName, line);
        }
      }
    }
    if (carry.trim().length > 0) {
      pushLog(streamName, carry);
    }
  } catch {
    // Stream closed
  }
}

function startJob(name: ActiveJob["name"], cmd: string[]) {
  if (activeJob) {
    throw new Error(`Job "${activeJob.name}" is already running.`);
  }

  const envUpdates = parseEnvFile();
  const commandStr = cmd.join(" ");
  pushLog("system", `$ ${commandStr}`);

  const proc = Bun.spawn(cmd, {
    cwd: ROOT_DIR,
    env: { ...process.env, ...envUpdates },
    stdout: "pipe",
    stderr: "pipe",
  });

  const job: ActiveJob = {
    id: `${name}-${Date.now()}`,
    name,
    command: commandStr,
    startedAt: Date.now(),
    proc,
  };
  activeJob = job;
  broadcastEvent("status", { activeJob: { id: job.id, name: job.name, command: job.command, startedAt: job.startedAt } });

  Promise.all([
    streamReadable(proc.stdout as ReadableStream<Uint8Array>, "stdout"),
    streamReadable(proc.stderr as ReadableStream<Uint8Array>, "stderr"),
    proc.exited,
  ]).then(([, , exitCode]) => {
    const durationSec = ((Date.now() - job.startedAt) / 1000).toFixed(1);
    pushLog(
      "system",
      exitCode === 0
        ? `✓ ${name} finished successfully in ${durationSec}s.`
        : `✗ ${name} exited with code ${exitCode} after ${durationSec}s.`
    );
    if (activeJob?.id === job.id) {
      activeJob = null;
    }
    broadcastEvent("done", { id: job.id, name: job.name, exitCode });
    broadcastEvent("state", getStatePayload());
  });

  return {
    id: job.id,
    name: job.name,
    command: job.command,
    startedAt: job.startedAt,
  };
}

function serveRangeFile(req: Request, filePath: string, contentType: string): Response {
  if (!existsSync(filePath)) {
    return new Response("Not found", { status: 404 });
  }
  const stat = statSync(filePath);
  const totalSize = stat.size;
  const range = req.headers.get("range");
  const bunFile = Bun.file(filePath);

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = Math.min(Number(match[1]), totalSize - 1);
      const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;
      const chunkSize = end - start + 1;
      return new Response(bunFile.slice(start, end + 1), {
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${end}/${totalSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(chunkSize),
          "Content-Type": contentType,
          "Cache-Control": "no-cache",
        },
      });
    }
  }

  return new Response(bunFile, {
    headers: {
      "Content-Length": String(totalSize),
      "Accept-Ranges": "bytes",
      "Content-Type": contentType,
      "Cache-Control": "no-cache",
    },
  });
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

mkdirSync(RAW_DIR, { recursive: true });
mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(ASSETS_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

const server = Bun.serve({
  hostname: HOSTNAME,
  port: PORT,
  idleTimeout: 255,
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = url.pathname;

    try {
      // Serve main UI
      if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        return new Response(Bun.file(UI_HTML_PATH), {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }

      // SSE live log & status stream
      if (req.method === "GET" && pathname === "/api/logs") {
        let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controllerRef = controller;
            sseClients.add(controller);
            controller.enqueue(
              encoder.encode(`event: init\ndata: ${JSON.stringify({ logs: logBuffer })}\n\n`)
            );
          },
          cancel() {
            if (controllerRef) sseClients.delete(controllerRef);
          },
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
          },
        });
      }

      // State snapshot
      if (req.method === "GET" && pathname === "/api/state") {
        return jsonResponse(getStatePayload());
      }

      // Update .env settings
      if (req.method === "POST" && pathname === "/api/settings") {
        const body = (await req.json()) as {
          apiKey?: string;
          geminiModel?: string;
          whisperLanguage?: string;
          autoEditorMargin?: string;
        };
        const updates: Record<string, string> = {};
        if (typeof body.apiKey === "string" && body.apiKey.trim()) {
          updates.GEMINI_API_KEY = body.apiKey.trim();
        }
        if (typeof body.geminiModel === "string" && body.geminiModel.trim()) {
          updates.GEMINI_MODEL = body.geminiModel.trim();
        }
        if (typeof body.whisperLanguage === "string" && body.whisperLanguage.trim()) {
          updates.WHISPER_LANGUAGE = body.whisperLanguage.trim();
        }
        if (typeof body.autoEditorMargin === "string" && body.autoEditorMargin.trim()) {
          updates.AUTO_EDITOR_MARGIN = body.autoEditorMargin.trim();
        }
        updateEnvFile(updates);
        pushLog("system", "Updated .env settings.");
        return jsonResponse({ ok: true, state: getStatePayload() });
      }

      // Upload raw video clip(s)
      if (req.method === "POST" && pathname === "/api/upload-raw") {
        const formData = await req.formData();
        const files = formData.getAll("files");
        const uploaded: string[] = [];

        for (const item of files) {
          if (!(item instanceof File)) continue;
          const safeName = path.basename(item.name).replace(/[^\w.\-() ]+/g, "_");
          const ext = path.extname(safeName).toLowerCase();
          if (!VIDEO_EXTS.has(ext)) {
            return jsonResponse(
              { error: `Unsupported video extension: ${ext} (${safeName})` },
              400
            );
          }
          const dest = path.join(RAW_DIR, safeName);
          await Bun.write(dest, item);
          uploaded.push(safeName);
        }

        if (uploaded.length === 0) {
          return jsonResponse({ error: "No valid video files uploaded." }, 400);
        }
        pushLog("system", `Uploaded ${uploaded.length} raw clip(s): ${uploaded.join(", ")}`);
        return jsonResponse({ ok: true, uploaded, state: getStatePayload() });
      }

      // Delete a raw clip
      if (req.method === "DELETE" && pathname.startsWith("/api/raw/")) {
        const fileName = path.basename(decodeURIComponent(pathname.slice("/api/raw/".length)));
        const full = path.join(RAW_DIR, fileName);
        if (existsSync(full)) {
          unlinkSync(full);
          pushLog("system", `Removed raw clip: ${fileName}`);
        }
        return jsonResponse({ ok: true, state: getStatePayload() });
      }

      // Run full pipeline (`bun run pipeline`)
      if (req.method === "POST" && pathname === "/api/pipeline") {
        const body = (await req.json().catch(() => ({}))) as {
          skipPreprocess?: boolean;
          skipTranscribe?: boolean;
          skipDirect?: boolean;
          skipVisualize?: boolean;
          skipAutoEditor?: boolean;
          forceVisualize?: boolean;
          language?: string;
        };
        const cmd = ["bun", "run", "pipeline"];
        if (body.skipPreprocess) cmd.push("--skip-preprocess");
        if (body.skipTranscribe) cmd.push("--skip-transcribe");
        if (body.skipDirect) cmd.push("--skip-direct");
        if (body.skipVisualize) cmd.push("--skip-visualize");
        if (body.skipAutoEditor) cmd.push("--skip-auto-editor");
        if (body.forceVisualize) cmd.push("--force-visualize");
        if (body.language && body.language !== "auto") {
          cmd.push("--language", body.language);
        }
        const job = startJob("pipeline", cmd);
        return jsonResponse({ ok: true, job });
      }

      // Run render (`bun run render`)
      if (req.method === "POST" && pathname === "/api/render") {
        const body = (await req.json().catch(() => ({}))) as {
          keepFiles?: boolean;
          keepRaw?: boolean;
        };
        const cmd = ["bun", "run", "render"];
        if (body.keepFiles) cmd.push("--keep-files");
        if (body.keepRaw) cmd.push("--keep-raw");
        const job = startJob("render", cmd);
        return jsonResponse({ ok: true, job });
      }

      // Regenerate single visual (`bun run visualize --id <id> --force`)
      if (req.method === "POST" && pathname === "/api/visualize") {
        const body = (await req.json().catch(() => ({}))) as { id?: string; force?: boolean };
        const cmd = ["bun", "run", "visualize"];
        if (body.id) cmd.push("--id", body.id);
        if (body.force !== false) cmd.push("--force");
        const job = startJob("visualize", cmd);
        return jsonResponse({ ok: true, job });
      }

      // Cancel running job
      if (req.method === "POST" && pathname === "/api/cancel") {
        if (activeJob) {
          pushLog("system", `Cancelling ${activeJob.name}...`);
          activeJob.proc.kill();
          return jsonResponse({ ok: true });
        }
        return jsonResponse({ ok: false, error: "No active job." }, 400);
      }

      // Save updated edit-plan.json (from Caption / Visual editor)
      if (req.method === "POST" && pathname === "/api/edit-plan") {
        const body = await req.json();
        const parsed = EditPlanSchema.parse(body);
        mkdirSync(DATA_DIR, { recursive: true });
        writeFileSync(PLAN_PATH, JSON.stringify(parsed, null, 2), "utf-8");
        pushLog("system", "Saved data/edit-plan.json.");
        return jsonResponse({ ok: true, editPlan: parsed });
      }

      // Upload custom image (e.g. from Nano Banana) for a specific motion cue
      if (req.method === "POST" && pathname.startsWith("/api/upload-visual/")) {
        const motionId = decodeURIComponent(pathname.slice("/api/upload-visual/".length));
        if (!existsSync(PLAN_PATH)) {
          return jsonResponse({ error: "data/edit-plan.json not found." }, 404);
        }
        const formData = await req.formData();
        const file = formData.get("file");
        if (!(file instanceof File)) {
          return jsonResponse({ error: "No image file provided." }, 400);
        }
        const ext = path.extname(file.name).toLowerCase();
        if (!IMAGE_EXTS.has(ext)) {
          return jsonResponse({ error: `Unsupported image type: ${ext}` }, 400);
        }
        const safeMotion = motionId.replace(/[^a-zA-Z0-9_-]/g, "_");
        const fileName = `custom-${safeMotion}-${Date.now()}${ext}`;
        const dest = path.join(ASSETS_DIR, fileName);
        await Bun.write(dest, file);

        const plan = EditPlanSchema.parse(JSON.parse(readFileSync(PLAN_PATH, "utf-8")));
        const motion = plan.motions.find((m) => m.id === motionId);
        if (!motion) {
          return jsonResponse({ error: `Motion "${motionId}" not found.` }, 404);
        }
        motion.type = ext === ".svg" ? "diagram" : "image";
        motion.imageSrc = `assets/${fileName}`;
        writeFileSync(PLAN_PATH, JSON.stringify(plan, null, 2), "utf-8");
        pushLog("system", `Updated [${motionId}] visual -> public/assets/${fileName}`);
        return jsonResponse({ ok: true, imageSrc: motion.imageSrc, editPlan: plan });
      }

      // Serve processed.mp4 with Range support
      if (req.method === "GET" && pathname === "/media/processed.mp4") {
        return serveRangeFile(req, path.join(PUBLIC_DIR, "processed.mp4"), "video/mp4");
      }

      // Serve generated assets (SVG/PNG)
      if (req.method === "GET" && pathname.startsWith("/assets/")) {
        const fileName = path.basename(decodeURIComponent(pathname.slice("/assets/".length)));
        const full = path.join(ASSETS_DIR, fileName);
        if (!existsSync(full)) return new Response("Not found", { status: 404 });
        return new Response(Bun.file(full), {
          headers: { "Cache-Control": "no-cache" },
        });
      }

      // Serve published videos from out/
      if (req.method === "GET" && pathname.startsWith("/out/")) {
        const fileName = path.basename(decodeURIComponent(pathname.slice("/out/".length)));
        const full = path.join(OUT_DIR, fileName);
        const download = url.searchParams.get("download") === "1";
        const res = serveRangeFile(req, full, "video/mp4");
        if (download && res.status === 200) {
          res.headers.set("Content-Disposition", `attachment; filename="${fileName}"`);
        }
        return res;
      }

      return new Response("Not found", { status: 404 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return jsonResponse({ error: msg }, 500);
    }
  },
});

console.log("==================================================");
console.log("  veditor — Local Web UI");
console.log("==================================================");
console.log(`  Open in browser: http://${HOSTNAME}:${server.port}`);
console.log("  Press Ctrl+C to stop.\n");
