import { existsSync, mkdirSync, readdirSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".mkv", ".webm", ".m4v"]);

export interface PreprocessOptions {
  rawDir?: string;
  outputPath?: string;
  margin?: string;
  skipAutoEditor?: boolean;
}

export async function runCommand(
  cmd: string[],
  label: string
): Promise<{ stdout: string; stderr: string }> {
  const proc = Bun.spawn(cmd, {
    stdout: "pipe",
    stderr: "pipe",
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  if (exitCode !== 0) {
    throw new Error(
      `${label} failed (exit ${exitCode}):\n${stderr || stdout}`.trim()
    );
  }

  return { stdout, stderr };
}

export async function probeVideoDurationMs(videoPath: string): Promise<number> {
  // Prefer the video stream duration so AAC audio padding never causes Remotion
  // to seek past the last video frame (which triggers Chromium FFmpegDemuxer seek errors).
  const { stdout: videoOut } = await runCommand(
    [
      "ffprobe",
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      videoPath,
    ],
    "ffprobe video stream"
  );
  const videoSeconds = parseFloat(videoOut.trim());
  if (Number.isFinite(videoSeconds) && videoSeconds > 0) {
    return Math.floor(videoSeconds * 1000);
  }

  const { stdout } = await runCommand(
    [
      "ffprobe",
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      videoPath,
    ],
    "ffprobe"
  );
  const seconds = parseFloat(stdout.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error(`Could not determine duration for ${videoPath}`);
  }
  return Math.floor(seconds * 1000);
}

export async function preprocess(options: PreprocessOptions = {}): Promise<string> {
  const rootDir = process.cwd();
  const rawDir = options.rawDir ?? path.join(rootDir, "raw");
  const publicDir = path.join(rootDir, "public");
  const outputPath = options.outputPath ?? path.join(publicDir, "processed.mp4");
  const concatPath = path.join(publicDir, ".concat.mp4");
  const margin = options.margin ?? process.env.AUTO_EDITOR_MARGIN ?? "0.15sec";
  const skipAutoEditor = options.skipAutoEditor ?? false;

  if (!Bun.which("ffmpeg")) {
    throw new Error("ffmpeg is not installed or not in PATH. Install it via your package manager.");
  }

  if (!existsSync(rawDir)) {
    mkdirSync(rawDir, { recursive: true });
  }
  if (!existsSync(publicDir)) {
    mkdirSync(publicDir, { recursive: true });
  }

  const clips = readdirSync(rawDir)
    .filter((file) => VIDEO_EXTENSIONS.has(path.extname(file).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((file) => path.join(rawDir, file));

  if (clips.length === 0) {
    throw new Error(
      `No video clips found in ${rawDir}.\nDrop one or more .mp4/.mov files into raw/ and re-run.`
    );
  }

  console.log(`[preprocess] Found ${clips.length} clip(s):`);
  for (const clip of clips) {
    console.log(`  - ${path.basename(clip)}`);
  }

  // Step 1: Normalize to 1080x1920 (9:16) 30fps & concatenate with FFmpeg
  console.log("[preprocess] Normalizing & concatenating clips to 1080x1920 @ 30fps...");
  const ffmpegArgs: string[] = ["-y"];
  for (const clip of clips) {
    ffmpegArgs.push("-i", clip);
  }

  const filterParts: string[] = [];
  const concatInputs: string[] = [];

  for (let i = 0; i < clips.length; i++) {
    filterParts.push(
      `[${i}:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p[v${i}]`
    );
    filterParts.push(
      `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`
    );
    concatInputs.push(`[v${i}][a${i}]`);
  }

  if (clips.length === 1) {
    ffmpegArgs.push(
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[v0]",
      "-map",
      "[a0]"
    );
  } else {
    filterParts.push(
      `${concatInputs.join("")}concat=n=${clips.length}:v=1:a=1[vout][aout]`
    );
    ffmpegArgs.push(
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[vout]",
      "-map",
      "[aout]"
    );
  }

  ffmpegArgs.push(
    "-c:v",
    "libx264",
    "-profile:v",
    "main",
    "-level",
    "4.1",
    "-pix_fmt",
    "yuv420p",
    "-g",
    "15",
    "-keyint_min",
    "15",
    "-sc_threshold",
    "0",
    "-bf",
    "0",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-shortest",
    "-avoid_negative_ts",
    "make_zero",
    "-movflags",
    "+faststart",
    concatPath
  );

  await runCommand(["ffmpeg", ...ffmpegArgs], "ffmpeg concat");

  // Step 2: Remove dead air using auto-editor
  if (skipAutoEditor) {
    console.log("[preprocess] Skipping auto-editor (--skip-auto-editor).");
    renameSync(concatPath, outputPath);
  } else {
    const autoEditorBin = Bun.which("auto-editor");
    if (!autoEditorBin) {
      if (existsSync(concatPath)) unlinkSync(concatPath);
      throw new Error(
        [
          "auto-editor is not installed or not in PATH.",
          "Install it with: pipx install auto-editor  (or: pip install auto-editor)",
          "Or re-run with --skip-auto-editor to keep silence intact.",
        ].join("\n")
      );
    }

    const autoEditedPath = path.join(publicDir, ".auto-edited.mp4");
    console.log(`[preprocess] Removing dead air with auto-editor (margin=${margin})...`);
    await runCommand(
      [
        autoEditorBin,
        concatPath,
        "--margin",
        margin,
        "--video-codec",
        "libx264",
        "-profile:v",
        "main",
        "--audio-codec",
        "aac",
        "--faststart",
        "--no-open",
        "-o",
        autoEditedPath,
      ],
      "auto-editor"
    );

    if (existsSync(concatPath)) {
      unlinkSync(concatPath);
    }

    // Step 3: Normalize auto-editor output for browser/Chromium decoding
    // (Main profile L4.1, yuv420p, no B-frames, 0.5s keyframes, clean PTS, -shortest, +faststart)
    console.log("[preprocess] Optimizing MP4 for browser playback...");
    await runCommand(
      [
        "ffmpeg",
        "-y",
        "-fflags",
        "+genpts",
        "-i",
        autoEditedPath,
        "-c:v",
        "libx264",
        "-profile:v",
        "main",
        "-level",
        "4.1",
        "-pix_fmt",
        "yuv420p",
        "-g",
        "15",
        "-keyint_min",
        "15",
        "-sc_threshold",
        "0",
        "-bf",
        "0",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-avoid_negative_ts",
        "make_zero",
        "-movflags",
        "+faststart",
        outputPath,
      ],
      "ffmpeg browser-safe normalize"
    );

    if (existsSync(autoEditedPath)) {
      unlinkSync(autoEditedPath);
    }
  }

  const durationMs = await probeVideoDurationMs(outputPath);
  console.log(
    `[preprocess] Done -> ${path.relative(rootDir, outputPath)} (${(durationMs / 1000).toFixed(2)}s)`
  );
  return outputPath;
}

if (import.meta.main) {
  const skipAutoEditor = process.argv.includes("--skip-auto-editor");
  preprocess({ skipAutoEditor }).catch((err) => {
    console.error(`[preprocess] Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
