import { direct } from "./direct";
import { preprocess } from "./preprocess";
import { transcribeAudio } from "./transcribe";
import { visualize } from "./visualize";

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function main() {
  const startedAt = Date.now();
  const skipPreprocess = process.argv.includes("--skip-preprocess");
  const skipTranscribe = process.argv.includes("--skip-transcribe");
  const skipDirect = process.argv.includes("--skip-direct");
  const skipVisualize = process.argv.includes("--skip-visualize");
  const skipAutoEditor = process.argv.includes("--skip-auto-editor");
  const forceVisualize = process.argv.includes("--force-visualize");
  const language = getArgValue("--language");

  console.log("==================================================");
  console.log("  veditor — Local 9:16 Short-Form Video Pipeline");
  console.log("==================================================\n");

  if (!skipPreprocess) {
    console.log("▶ Stage 1/4: Preprocess (FFmpeg concat + auto-editor)");
    await preprocess({ skipAutoEditor });
    console.log("");
  } else {
    console.log("⏭ Stage 1/4: Preprocess skipped (--skip-preprocess)\n");
  }

  if (!skipTranscribe) {
    console.log("▶ Stage 2/4: Local Transcription (whisper.cpp small)");
    await transcribeAudio({ language });
    console.log("");
  } else {
    console.log("⏭ Stage 2/4: Transcription skipped (--skip-transcribe)\n");
  }

  if (!skipDirect) {
    console.log("▶ Stage 3/4: AI Director (Gemini Structured Outputs)");
    await direct();
    console.log("");
  } else {
    console.log("⏭ Stage 3/4: AI Director skipped (--skip-direct)\n");
  }

  let visualCommands: Array<{ id: string; kind: string; title: string; command: string }> = [];
  if (!skipVisualize) {
    console.log("▶ Stage 4/4: Visual Asset Generator (SVG + Mermaid)");
    const vizRes = await visualize({ force: forceVisualize });
    visualCommands = vizRes.commands;
    console.log("");
  } else {
    console.log("⏭ Stage 4/4: Visual Asset Generator skipped (--skip-visualize)\n");
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log("==================================================");
  console.log(`  Pipeline complete in ${elapsedSec}s!`);
  console.log("==================================================");
  if (visualCommands.length > 0) {
    console.log("Regenerate any visual individually:");
    for (const item of visualCommands) {
      console.log(`  - ${item.title}:`);
      console.log(`      ${item.command}`);
    }
    console.log("");
  }
  console.log("Next steps:");
  console.log("  1. Preview & tweak subtitles/visuals in Remotion Studio:");
  console.log("       bun run studio");
  console.log("  2. Render publish-ready 9:16 MP4 (auto-cleans intermediate & raw files):");
  console.log("       bun run render");
}

main().catch((err) => {
  console.error(`\n[pipeline] Failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
