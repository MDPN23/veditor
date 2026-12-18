import {
  downloadWhisperModel,
  installWhisperCpp,
  toCaptions,
  transcribe,
  type Language,
} from "@remotion/install-whisper-cpp";
import { existsSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  TranscriptSchema,
  type Transcript,
  type TranscriptWord,
} from "../src/types/editPlan";
import { probeVideoDurationMs, runCommand } from "./preprocess";

// Whisper.cpp 1.5.5 builds with standard make + g++ on Linux (no cmake required)
const WHISPER_CPP_VERSION = "1.5.5";
const WHISPER_MODEL = "small" as const;

export interface TranscribeOptions {
  videoPath?: string;
  outputPath?: string;
  language?: string;
  keepWav?: boolean;
}

function mergeCaptionsToWords(
  captions: Array<{ text: string; startMs: number; endMs: number }>
): TranscriptWord[] {
  const words: TranscriptWord[] = [];

  for (const cap of captions) {
    const raw = cap.text;
    // Skip empty or Whisper control markers like [_BEG_], [BLANK_AUDIO]
    const trimmed = raw.trim();
    if (!trimmed || /^\[.*\]$/.test(trimmed)) {
      continue;
    }

    const startsWithSpace = /^\s/.test(raw);
    const isLeadingPunctuation = /^[.,!?;:'")\]}%]+$/.test(trimmed);

    if (words.length > 0 && (!startsWithSpace || isLeadingPunctuation)) {
      const prev = words[words.length - 1];
      prev.text = `${prev.text}${trimmed}`;
      prev.endMs = Math.max(prev.endMs, Math.round(cap.endMs));
    } else {
      const startMs = Math.max(0, Math.round(cap.startMs));
      const endMs = Math.max(startMs + 50, Math.round(cap.endMs));
      words.push({
        text: trimmed,
        startMs,
        endMs,
      });
    }
  }

  return words;
}

export async function transcribeAudio(
  options: TranscribeOptions = {}
): Promise<Transcript> {
  const rootDir = process.cwd();
  const publicDir = path.join(rootDir, "public");
  const dataDir = path.join(rootDir, "data");
  const whisperDir = path.join(rootDir, ".whisper");

  const videoPath = options.videoPath ?? path.join(publicDir, "processed.mp4");
  const wavPath = path.join(publicDir, "audio.wav");
  const outputPath = options.outputPath ?? path.join(dataDir, "transcript.json");
  const keepWav = options.keepWav ?? false;
  const rawLang = options.language ?? process.env.WHISPER_LANGUAGE ?? "auto";
  // Pass "auto" explicitly to whisper.cpp (-l auto); omitting -l causes whisper.cpp to default to English (-l en).
  const language = rawLang as Language;

  if (!existsSync(videoPath)) {
    throw new Error(
      `Processed video not found at ${videoPath}. Run 'bun run preprocess' first.`
    );
  }

  if (!Bun.which("ffmpeg")) {
    throw new Error("ffmpeg is required to extract 16kHz WAV audio.");
  }

  // Step 1: Extract 16kHz mono 16-bit PCM WAV required by whisper.cpp
  console.log("[transcribe] Extracting 16kHz mono WAV audio...");
  await runCommand(
    [
      "ffmpeg",
      "-y",
      "-i",
      videoPath,
      "-ar",
      "16000",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      wavPath,
    ],
    "ffmpeg audio extraction"
  );

  // Step 2: Ensure local whisper.cpp binary & small model exist in .whisper/
  // installWhisperCpp expects `to` to either not exist yet or already contain the compiled binary.
  const hasWhisperBinary =
    existsSync(path.join(whisperDir, "main")) ||
    existsSync(path.join(whisperDir, "build", "bin", "whisper-cli"));
  if (existsSync(whisperDir) && !hasWhisperBinary) {
    rmSync(whisperDir, { recursive: true, force: true });
  }

  console.log(
    `[transcribe] Ensuring whisper.cpp v${WHISPER_CPP_VERSION} in .whisper/...`
  );
  const installRes = await installWhisperCpp({
    to: whisperDir,
    version: WHISPER_CPP_VERSION,
    printOutput: true,
  });
  if (installRes.alreadyExisted) {
    console.log("[transcribe] Using cached whisper.cpp binary.");
  }

  console.log(
    `[transcribe] Ensuring multilingual '${WHISPER_MODEL}' model (~466MB) in .whisper/...`
  );
  const modelRes = await downloadWhisperModel({
    model: WHISPER_MODEL,
    folder: whisperDir,
    printOutput: true,
  });
  if (modelRes.alreadyExisted) {
    console.log(`[transcribe] Using cached '${WHISPER_MODEL}' model.`);
  }

  // Step 3: Run local CPU transcription with word/token-level timestamps
  console.log(
    `[transcribe] Running local whisper.cpp transcription (language=${rawLang})...`
  );
  const whisperCppOutput = await transcribe({
    inputPath: wavPath,
    whisperPath: whisperDir,
    whisperCppVersion: WHISPER_CPP_VERSION,
    model: WHISPER_MODEL,
    tokenLevelTimestamps: true,
    language,
    printOutput: false,
    onProgress: (progress) => {
      const pct = Math.round(progress * 100);
      process.stdout.write(`\r[transcribe] Progress: ${pct}%`);
    },
  });
  process.stdout.write("\n");

  const { captions } = toCaptions({ whisperCppOutput });
  const words = mergeCaptionsToWords(captions);
  const durationMs = await probeVideoDurationMs(videoPath);

  const detectedLanguage =
    whisperCppOutput.result?.language || rawLang || "auto";

  const transcript: Transcript = TranscriptSchema.parse({
    language: detectedLanguage,
    durationMs,
    fps: 30,
    fullText: words.map((w) => w.text).join(" "),
    words,
  });

  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }
  writeFileSync(outputPath, JSON.stringify(transcript, null, 2), "utf-8");

  if (!keepWav && existsSync(wavPath)) {
    unlinkSync(wavPath);
  }

  console.log(
    `[transcribe] Done -> ${path.relative(rootDir, outputPath)} (${words.length} words, lang=${detectedLanguage})`
  );
  return transcript;
}

if (import.meta.main) {
  const keepWav = process.argv.includes("--keep-wav");
  const langIdx = process.argv.indexOf("--language");
  const language =
    langIdx !== -1 && langIdx + 1 < process.argv.length
      ? process.argv[langIdx + 1]
      : undefined;

  transcribeAudio({ language, keepWav }).catch((err) => {
    console.error(
      `[transcribe] Error: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  });
}
