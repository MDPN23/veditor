import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  EditPlanSchema,
  PopupIconSchema,
  SubtitleFontStyleSchema,
  SubtitleWordSizeSchema,
  TranscriptSchema,
  type EditPlan,
  type MotionGraphicCue,
  type PopupGraphicCue,
  type SubtitleFontStyle,
  type SubtitleSegment,
  type SubtitleWordSize,
  type TranscriptWord,
  type VisualSpec,
} from "../src/types/editPlan";

export interface DirectOptions {
  transcriptPath?: string;
  outputPath?: string;
  videoSrc?: string;
  model?: string;
}

interface RawWordStyle {
  idx: number;
  size?: SubtitleWordSize;
  fontStyle?: SubtitleFontStyle;
}

interface RawSubtitleGroup {
  startIdx: number;
  endIdx: number;
  emphasis: "normal" | "punch" | "callout";
  fontStyle?: SubtitleFontStyle;
  highlights?: number[];
  wordStyles?: RawWordStyle[];
}

interface RawVisualsOutput {
  title: string;
  theme: {
    primaryColor: string;
    accentColor: string;
  };
  popups: Array<{
    startMs: number;
    endMs: number;
    variant: "badge" | "stat" | "callout" | "headline";
    title: string;
    subtitle?: string;
    icon: string;
    accentColor: string;
    position: "top" | "upper-middle" | "lower-middle";
  }>;
  motions?: Array<{
    startMs: number;
    endMs: number;
    type:
      | "news-card"
      | "terminal"
      | "checklist"
      | "comparison"
      | "chart"
      | "flow"
      | "diagram"
      | "image";
    title: string;
    subtitle?: string;
    tag?: string;
    accentColor: string;
    backdrop: "none" | "dim" | "blur";
    position: "top" | "upper" | "center";
    leftTitle?: string;
    rightTitle?: string;
    visualSpec?: {
      kind: "svg-illustration" | "mermaid-diagram";
      prompt?: string;
      mermaidCode?: string;
      styleNotes?: string;
    };
    items?: Array<{
      label: string;
      value?: string;
      numericValue?: number;
      highlight?: boolean;
    }>;
    rightItems?: Array<{
      label: string;
      value?: string;
      numericValue?: number;
      highlight?: boolean;
    }>;
  }>;
}

interface RawSubtitlesOutput {
  subtitles: RawSubtitleGroup[];
}

interface RawDirectorOutput extends RawVisualsOutput, RawSubtitlesOutput {}

const MAX_OUTPUT_TOKENS = 8192;
const RETRY_TEMPERATURES = [0.4, 0.2, 0.2] as const;

const SUBTITLES_PROPERTY_SCHEMA: Schema = {
  type: Type.ARRAY,
  description:
    "Ordered subtitle segments covering ALL word indices from 0 to N-1 consecutively without gaps or overlaps, grouped into snappy 2-5 word chunks. Do NOT repeat word text.",
  items: {
    type: Type.OBJECT,
    required: ["startIdx", "endIdx", "emphasis", "fontStyle", "highlights"],
    properties: {
      startIdx: {
        type: Type.INTEGER,
        description: "Inclusive 0-based start word index for this segment.",
      },
      endIdx: {
        type: Type.INTEGER,
        description: "Inclusive 0-based end word index for this segment (endIdx >= startIdx).",
      },
      emphasis: {
        type: Type.STRING,
        enum: ["normal", "punch", "callout"],
      },
      fontStyle: {
        type: Type.STRING,
        enum: SubtitleFontStyleSchema.options,
        description:
          "Segment mood font: 'clean' (default bold sans), 'impact' (heavy display for hooks/reveals), 'editorial' (italic serif for analogies/stories/questions), 'tech' (monospace for tech terms/metrics/code), 'handwritten' (casual remarks/asides).",
      },
      highlights: {
        type: Type.ARRAY,
        description:
          "Word indices within [startIdx, endIdx] that should be highlighted (~15-25% of words overall). Use [] if none.",
        items: {
          type: Type.INTEGER,
        },
      },
      wordStyles: {
        type: Type.ARRAY,
        description:
          "Optional per-word size/font overrides within [startIdx, endIdx]. Only include words that should shrink ('sm' for fillers/connectors), grow ('lg'/'xl' for key punch words), or switch fontStyle (e.g. 'tech' for an acronym or number inside a 'clean' segment).",
        items: {
          type: Type.OBJECT,
          required: ["idx"],
          properties: {
            idx: { type: Type.INTEGER },
            size: {
              type: Type.STRING,
              enum: SubtitleWordSizeSchema.options,
            },
            fontStyle: {
              type: Type.STRING,
              enum: SubtitleFontStyleSchema.options,
            },
          },
        },
      },
    },
  },
};

const VISUALS_PROPERTIES: Record<string, Schema> = {
  title: {
    type: Type.STRING,
    description: "Short punchy title describing the video hook.",
  },
  theme: {
    type: Type.OBJECT,
    required: ["primaryColor", "accentColor"],
    properties: {
      primaryColor: {
        type: Type.STRING,
        description: "High-contrast hex color for active spoken word (e.g. #FACC15).",
      },
      accentColor: {
        type: Type.STRING,
        description: "High-contrast hex color for emphasized keywords & popups (e.g. #38BDF8).",
      },
    },
  },
  popups: {
    type: Type.ARRAY,
    description:
      "2 to 6 well-spaced popup graphic cues timed to key hooks, stats, tips, or transitions. Never overlap two popups at the same time.",
    items: {
      type: Type.OBJECT,
      required: [
        "startMs",
        "endMs",
        "variant",
        "title",
        "icon",
        "accentColor",
        "position",
      ],
      properties: {
        startMs: { type: Type.INTEGER },
        endMs: { type: Type.INTEGER },
        variant: {
          type: Type.STRING,
          enum: ["badge", "stat", "callout", "headline"],
        },
        title: {
          type: Type.STRING,
          description: "Concise headline or stat (2-5 words max).",
        },
        subtitle: {
          type: Type.STRING,
          description: "Optional brief supporting line (<= 8 words).",
        },
        icon: {
          type: Type.STRING,
          enum: PopupIconSchema.options,
        },
        accentColor: {
          type: Type.STRING,
          description: "Hex color matching the cue mood (e.g. #FACC15, #38BDF8, #4ADE80, #FB7185).",
        },
        position: {
          type: Type.STRING,
          enum: ["top", "upper-middle", "lower-middle"],
        },
      },
    },
  },
  motions: {
    type: Type.ARRAY,
    description:
      "3 to 6 rich animated motion-graphic overlays. MUST include at least 1 to 2 bespoke visual cues with type='diagram' and a populated visualSpec (svg-illustration or mermaid-diagram), alongside built-in types (news-card, terminal, checklist, comparison, chart, flow). Never overlap two motions or overlap a popup.",
    items: {
      type: Type.OBJECT,
      required: [
        "startMs",
        "endMs",
        "type",
        "title",
        "accentColor",
        "backdrop",
        "position",
      ],
      properties: {
        startMs: { type: Type.INTEGER },
        endMs: { type: Type.INTEGER },
        type: {
          type: Type.STRING,
          enum: [
            "news-card",
            "terminal",
            "checklist",
            "comparison",
            "chart",
            "flow",
            "diagram",
            "image",
          ],
        },
        title: {
          type: Type.STRING,
          description: "Concise card title (2-6 words).",
        },
        subtitle: {
          type: Type.STRING,
          description:
            "For terminal: the CLI command typed after '$'. For news-card: source/date pill. For chart: optional unit/subtitle.",
        },
        tag: {
          type: Type.STRING,
          description:
            "Short uppercase badge label (e.g. 'TECH NEWS', 'BENCHMARK', 'STEP BY STEP', 'REVIEW').",
        },
        accentColor: {
          type: Type.STRING,
          description: "High-contrast hex color (e.g. #38BDF8, #FACC15, #4ADE80, #EF4444).",
        },
        backdrop: {
          type: Type.STRING,
          enum: ["none", "dim", "blur"],
          description:
            "Use 'dim' or 'blur' when showing rich diagrams/charts/comparisons over a talking head.",
        },
        position: {
          type: Type.STRING,
          enum: ["top", "upper", "center"],
        },
        leftTitle: {
          type: Type.STRING,
          description: "Comparison left column header (only for type='comparison').",
        },
        rightTitle: {
          type: Type.STRING,
          description: "Comparison right column header (only for type='comparison').",
        },
        visualSpec: {
          type: Type.OBJECT,
          description:
            "REQUIRED when type='diagram' or type='image'. Specifies how Stage 4 (visualize.ts) generates the custom dark-mode SVG illustration or Mermaid diagram.",
          required: ["kind"],
          properties: {
            kind: {
              type: Type.STRING,
              enum: ["svg-illustration", "mermaid-diagram"],
              description:
                "Use 'svg-illustration' for vivid 2-panel/scene infographic analogies or story visuals; use 'mermaid-diagram' for structured technical flows/architectures.",
            },
            prompt: {
              type: Type.STRING,
              description:
                "For 'svg-illustration': detailed visual scene brief in the transcript language (layout, panels, icons, arrows, short bold labels, mood).",
            },
            mermaidCode: {
              type: Type.STRING,
              description:
                "For 'mermaid-diagram': valid Mermaid diagram code (e.g. 'flowchart TD ...') with concise labels in the transcript language.",
            },
            styleNotes: {
              type: Type.STRING,
              description:
                "Optional visual styling guidance (e.g. 'red alert glow on left, gold vault on right').",
            },
          },
        },
        items: {
          type: Type.ARRAY,
          description:
            "2-4 items: checklist points, chart bars (include numericValue), flow steps, terminal output lines, news bullets, or comparison left column items.",
          items: {
            type: Type.OBJECT,
            required: ["label"],
            properties: {
              label: { type: Type.STRING },
              value: { type: Type.STRING },
              numericValue: { type: Type.NUMBER },
              highlight: { type: Type.BOOLEAN },
            },
          },
        },
        rightItems: {
          type: Type.ARRAY,
          description: "Comparison right column items (only for type='comparison').",
          items: {
            type: Type.OBJECT,
            required: ["label"],
            properties: {
              label: { type: Type.STRING },
              value: { type: Type.STRING },
              highlight: { type: Type.BOOLEAN },
            },
          },
        },
      },
    },
  },
};

const DIRECTOR_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["title", "theme", "subtitles", "popups", "motions"],
  properties: {
    ...VISUALS_PROPERTIES,
    subtitles: SUBTITLES_PROPERTY_SCHEMA,
  },
};

const SUBTITLES_ONLY_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["subtitles"],
  properties: {
    subtitles: SUBTITLES_PROPERTY_SCHEMA,
  },
};

const VISUALS_ONLY_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["title", "theme", "popups", "motions"],
  properties: VISUALS_PROPERTIES,
};

class MaxTokensError extends Error {
  readonly finishReason: string;
  readonly rawLength: number;
  readonly tail: string;

  constructor(label: string, finishReason: string, rawText: string) {
    const tail = rawText.slice(-150);
    super(
      `[${label}] Gemini output truncated (finishReason=${finishReason}, length=${rawText.length}, tail=${JSON.stringify(tail)})`
    );
    this.name = "MaxTokensError";
    this.finishReason = finishReason;
    this.rawLength = rawText.length;
    this.tail = tail;
  }
}

async function generateStructuredJson<T>(
  ai: GoogleGenAI,
  params: {
    model: string;
    contents: string;
    schema: Schema;
    label: string;
    abortOnMaxTokens?: boolean;
  }
): Promise<T> {
  const { model, contents, schema, label, abortOnMaxTokens = false } = params;
  const maxAttempts = RETRY_TEMPERATURES.length;
  let lastFinishReason = "UNKNOWN";
  let lastRawText = "";
  let lastErrorMsg = "Unknown error";

  for (let i = 0; i < maxAttempts; i++) {
    const attempt = i + 1;
    const temperature = RETRY_TEMPERATURES[i];

    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        responseMimeType: "application/json",
        responseSchema: schema,
        temperature,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      },
    });

    const finishReason = response.candidates?.[0]?.finishReason ?? "UNKNOWN";
    const rawText = response.text ?? "";
    lastFinishReason = finishReason;
    lastRawText = rawText;

    if (!rawText) {
      lastErrorMsg = "Gemini returned an empty response";
      console.warn(
        `[direct] [${label}] Attempt ${attempt}/${maxAttempts} empty response (finishReason=${finishReason}, temp=${temperature})`
      );
      continue;
    }

    if (finishReason === "MAX_TOKENS") {
      const tail = rawText.slice(-150);
      console.warn(
        `[direct] [${label}] Attempt ${attempt}/${maxAttempts} hit MAX_TOKENS (finishReason=${finishReason}, length=${rawText.length}, temp=${temperature}, tail=${JSON.stringify(tail)})`
      );
      if (abortOnMaxTokens) {
        throw new MaxTokensError(label, finishReason, rawText);
      }
      lastErrorMsg = `Output truncated at MAX_TOKENS`;
      continue;
    }

    try {
      return JSON.parse(rawText) as T;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const tail = rawText.slice(-150);
      lastErrorMsg = errMsg;
      console.warn(
        `[direct] [${label}] Attempt ${attempt}/${maxAttempts} JSON.parse failed: ${errMsg} (finishReason=${finishReason}, length=${rawText.length}, temp=${temperature}, tail=${JSON.stringify(tail)})`
      );
    }
  }

  const tail = lastRawText.slice(-150);
  throw new Error(
    `[${label}] Failed after ${maxAttempts} attempts: ${lastErrorMsg} (finishReason=${lastFinishReason}, length=${lastRawText.length}, tail=${JSON.stringify(tail)})`
  );
}

function buildSubtitleWords(
  transcriptWords: TranscriptWord[],
  startIdx: number,
  endIdx: number,
  highlights: Set<number>,
  wordStyleMap: Map<
    number,
    { size?: SubtitleWordSize; fontStyle?: SubtitleFontStyle }
  >
) {
  const words = [];
  for (let idx = startIdx; idx <= endIdx; idx++) {
    const src = transcriptWords[idx];
    const styleOverride = wordStyleMap.get(idx);
    words.push({
      text: src.text,
      startMs: src.startMs,
      endMs: Math.max(src.endMs, src.startMs + 80),
      highlight: highlights.has(idx),
      ...(styleOverride?.size ? { size: styleOverride.size } : {}),
      ...(styleOverride?.fontStyle ? { fontStyle: styleOverride.fontStyle } : {}),
    });
  }
  return words;
}

function pushFallbackChunks(
  target: SubtitleSegment[],
  transcriptWords: TranscriptWord[],
  fromIdx: number,
  toIdx: number,
  chunkSize = 4
) {
  const emptyHighlights = new Set<number>();
  const emptyStyles = new Map<
    number,
    { size?: SubtitleWordSize; fontStyle?: SubtitleFontStyle }
  >();
  for (let start = fromIdx; start <= toIdx; start += chunkSize) {
    const end = Math.min(toIdx, start + chunkSize - 1);
    const words = buildSubtitleWords(
      transcriptWords,
      start,
      end,
      emptyHighlights,
      emptyStyles
    );
    if (words.length === 0) continue;
    target.push({
      id: `seg-${target.length + 1}`,
      startMs: words[0].startMs,
      endMs: words[words.length - 1].endMs,
      emphasis: "normal",
      fontStyle: "clean",
      words,
    });
  }
}

function reconstructSubtitles(
  rawSubtitles: RawSubtitleGroup[] | undefined,
  transcriptWords: TranscriptWord[]
): SubtitleSegment[] {
  const totalWords = transcriptWords.length;
  if (totalWords === 0) return [];
  const maxIdx = totalWords - 1;

  const normalized = (rawSubtitles ?? [])
    .filter(
      (seg) =>
        typeof seg?.startIdx === "number" &&
        typeof seg?.endIdx === "number" &&
        Number.isFinite(seg.startIdx) &&
        Number.isFinite(seg.endIdx)
    )
    .map((seg) => {
      const startIdx = Math.max(0, Math.min(maxIdx, Math.round(seg.startIdx)));
      const endIdx = Math.max(0, Math.min(maxIdx, Math.round(seg.endIdx)));
      const emphasis: "normal" | "punch" | "callout" =
        seg.emphasis === "punch" || seg.emphasis === "callout"
          ? seg.emphasis
          : "normal";
      const parsedFont = SubtitleFontStyleSchema.safeParse(seg.fontStyle);
      const fontStyle: SubtitleFontStyle = parsedFont.success
        ? parsedFont.data
        : "clean";
      const highlights = new Set<number>(
        (seg.highlights ?? [])
          .filter((idx) => typeof idx === "number" && Number.isFinite(idx))
          .map((idx) => Math.round(idx))
          .filter((idx) => idx >= startIdx && idx <= endIdx)
      );
      const wordStyleMap = new Map<
        number,
        { size?: SubtitleWordSize; fontStyle?: SubtitleFontStyle }
      >();
      for (const ws of seg.wordStyles ?? []) {
        if (typeof ws?.idx !== "number" || !Number.isFinite(ws.idx)) continue;
        const idx = Math.round(ws.idx);
        if (idx < startIdx || idx > endIdx) continue;
        const parsedSize = SubtitleWordSizeSchema.safeParse(ws.size);
        const parsedWordFont = SubtitleFontStyleSchema.safeParse(ws.fontStyle);
        if (parsedSize.success || parsedWordFont.success) {
          wordStyleMap.set(idx, {
            ...(parsedSize.success ? { size: parsedSize.data } : {}),
            ...(parsedWordFont.success ? { fontStyle: parsedWordFont.data } : {}),
          });
        }
      }
      return { startIdx, endIdx, emphasis, fontStyle, highlights, wordStyleMap };
    })
    .filter((seg) => seg.endIdx >= seg.startIdx)
    .sort((a, b) => a.startIdx - b.startIdx || a.endIdx - b.endIdx);

  const subtitles: SubtitleSegment[] = [];
  let cursor = 0;

  for (const seg of normalized) {
    if (cursor > maxIdx) break;

    // Fill any gap before this segment so no words are dropped
    if (seg.startIdx > cursor) {
      pushFallbackChunks(subtitles, transcriptWords, cursor, seg.startIdx - 1);
      cursor = seg.startIdx;
    }

    // Trim overlap if previous segment already covered part of this range
    const effectiveStart = Math.max(seg.startIdx, cursor);
    if (effectiveStart > seg.endIdx) {
      continue;
    }

    const words = buildSubtitleWords(
      transcriptWords,
      effectiveStart,
      seg.endIdx,
      seg.highlights,
      seg.wordStyleMap
    );
    if (words.length === 0) continue;

    subtitles.push({
      id: `seg-${subtitles.length + 1}`,
      startMs: words[0].startMs,
      endMs: words[words.length - 1].endMs,
      emphasis: seg.emphasis,
      fontStyle: seg.fontStyle,
      words,
    });

    cursor = seg.endIdx + 1;
  }

  // Cover any trailing words missed at the end of the transcript
  if (cursor <= maxIdx) {
    pushFallbackChunks(subtitles, transcriptWords, cursor, maxIdx);
  }

  return subtitles;
}

export async function direct(options: DirectOptions = {}): Promise<EditPlan> {
  const rootDir = process.cwd();
  const dataDir = path.join(rootDir, "data");
  const transcriptPath = options.transcriptPath ?? path.join(dataDir, "transcript.json");
  const outputPath = options.outputPath ?? path.join(dataDir, "edit-plan.json");
  const videoSrc = options.videoSrc ?? "processed.mp4";
  const model = options.model ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash";

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new Error(
      "GEMINI_API_KEY is not set. Copy .env.example to .env and add your Gemini API key."
    );
  }

  if (!existsSync(transcriptPath)) {
    throw new Error(
      `Transcript not found at ${transcriptPath}. Run 'bun run transcribe' first.`
    );
  }

  const transcript = TranscriptSchema.parse(
    JSON.parse(readFileSync(transcriptPath, "utf-8"))
  );

  if (transcript.words.length === 0) {
    throw new Error("Transcript contains 0 words. Check that your video has audible speech.");
  }

  const lastWordIdx = transcript.words.length - 1;
  const indexedWords = transcript.words
    .map((w, i) => `[${i}] (${w.startMs}-${w.endMs}ms) ${w.text}`)
    .join("\n");

  const subtitleRules = `1. Subtitles (index-only, do NOT repeat word text):
   - Partition ALL word indices consecutively from 0 to ${lastWordIdx} into snappy 2-5 word segments (short lines for 9:16 mobile viewing).
   - Every segment uses inclusive integer indices: startIdx and endIdx (startIdx <= endIdx).
   - Segments MUST be strictly contiguous with NO gaps and NO overlaps: first segment starts at 0, each next segment starts at prev.endIdx + 1, and the last segment ends at ${lastWordIdx}.
   - Put high-impact word indices (~15-25% of words: power words, numbers, tech terms, key verbs) into 'highlights' (each index must be within [startIdx, endIdx]; use [] if none).
   - Use 'emphasis: "punch"' for strong hooks/key reveals, '"callout"' for key takeaways, and '"normal"' otherwise.
   - Contextual Typography (hybrid segment + per-word styling):
     * Choose a segment 'fontStyle' matching the spoken mood:
       - "clean": standard clear narration (Montserrat bold)
       - "impact": strong hooks, shocking reveals, punchlines (Anton condensed)
       - "editorial": analogies, storytelling, rhetorical questions, quotes (Playfair Display italic serif)
       - "tech": technical terms, acronyms, metrics, CLI/code, timestamps (JetBrains Mono)
       - "handwritten": casual asides, humor, relatable remarks (Caveat)
     * Use 'wordStyles' sparingly on meaningful segments to create dynamic size & font contrast:
       - 'size: "sm"' on minor connectors/fillers ("di", "yang", "itu", "nah,")
       - 'size: "lg"' on important keywords, 'size: "xl"' on 1 peak punch word in a hook/reveal
       - Per-word 'fontStyle' override when a single word breaks the segment's mood (e.g. a tech acronym like "TPRM" or "03:00" as "tech", or a shocking verb as "impact").
       - Keep rhythm readable: do NOT override every single word; only include deviations from 'md' / segment fontStyle.`;

  const visualsRules = `0. Language:
   - Keep ALL generated text (title, popup titles/subtitles, motion titles/subtitles/items, and visualSpec prompts/mermaid labels) strictly in the SAME language as the transcript (e.g. Indonesian if the transcript is Indonesian). Never translate into English unless the transcript is already in English.
2. Popup Graphics:
   - Add 1 to 4 quick lightweight popup cues for brief hooks or single stats (2000ms to 3500ms).
   - Popups MUST NOT overlap each other or overlap any motion graphic.
   - Prefer position "top" or "upper-middle" so popups never collide with subtitles at the bottom-third.
   - Keep popup titles ultra-concise (2-5 words).
3. Rich Motion Graphics Overlays & Bespoke Visuals ('motions'):
   - Add 3 to 6 animated motion graphics tailored for tech, education, talking-head, and news/review content.
   - REQUIRED: At least 1 to 2 of your motions MUST be type 'diagram' with a populated 'visualSpec' so Stage 4 (visualize.ts) generates bespoke dark-mode visuals:
     * Use 'visualSpec.kind = "svg-illustration"' with a concrete 'prompt' (describing a 2-panel or scene dark-mode vector infographic, icons, badges, arrows, short labels) whenever the speaker gives a vivid analogy, real-world story, or dramatic scene.
     * Use 'visualSpec.kind = "mermaid-diagram"' with valid 'mermaidCode' (e.g. 'flowchart TD ...') whenever the speaker explains a technical architecture, escalation path, or multi-step flow.
   - Combine those with built-in motion cards:
     * 'news-card': breaking tech news, product release, or review verdict with bullet takeaways.
     * 'terminal': CLI command (in 'subtitle') + animated output lines (in 'items').
     * 'checklist': 2-4 step-by-step points or reasons revealed sequentially.
     * 'comparison': side-by-side VS / Before vs After / Pros vs Cons ('leftTitle'/'items' vs 'rightTitle'/'rightItems').
     * 'chart': 2-4 horizontal animated bars with 'numericValue' for benchmarks, percentages, or scores.
     * 'flow': 2-4 sequential architecture or cause-effect steps connected by animated arrows.
   - Each motion lasts 3000ms to 7000ms within 0..${transcript.durationMs}ms, never overlapping another motion or popup.
   - Prefer position "top" or "upper" so subtitles at the bottom-third remain unobstructed.
   - Only create motions that genuinely match what is being said in the transcript.
4. Theme:
   - Choose vibrant, high-contrast hex colors for dark/video backgrounds.`;

  const transcriptFooter = `Video duration: ${transcript.durationMs}ms
Language: ${transcript.language}
Total words: ${transcript.words.length} (indices 0..${lastWordIdx})

Transcript words:
${indexedWords}`;

  const combinedPrompt = `You are an expert short-form vertical video director (TikTok / Reels / YouTube Shorts).
Given a word-level transcript with exact millisecond timestamps, produce an engaging edit plan.

Rules:
${visualsRules}
${subtitleRules}

${transcriptFooter}`;

  const subtitlesOnlyPrompt = `You are an expert short-form vertical video subtitle director (TikTok / Reels / YouTube Shorts).
Given a word-level transcript with exact indices, group all words into dynamic subtitle segments.

Rules:
${subtitleRules}

${transcriptFooter}`;

  const visualsOnlyPrompt = `You are an expert short-form vertical video director (TikTok / Reels / YouTube Shorts).
Given a word-level transcript with exact millisecond timestamps, produce the title, theme, popup graphics, and motion graphics overlays.

Rules:
${visualsRules}

${transcriptFooter}`;

  console.log(
    `[direct] Calling Gemini (${model}) to direct ${transcript.words.length} words...`
  );

  const ai = new GoogleGenAI({ apiKey });
  let aiOutput: RawDirectorOutput;

  try {
    aiOutput = await generateStructuredJson<RawDirectorOutput>(ai, {
      model,
      contents: combinedPrompt,
      schema: DIRECTOR_RESPONSE_SCHEMA,
      label: "combined",
      abortOnMaxTokens: true,
    });
  } catch (err) {
    if (err instanceof MaxTokensError) {
      console.warn(
        `[direct] Combined pass hit MAX_TOKENS; falling back to parallel split pass (subtitles + visuals)...`
      );
      const [subtitlesRes, visualsRes] = await Promise.all([
        generateStructuredJson<RawSubtitlesOutput>(ai, {
          model,
          contents: subtitlesOnlyPrompt,
          schema: SUBTITLES_ONLY_SCHEMA,
          label: "split-subtitles",
        }),
        generateStructuredJson<RawVisualsOutput>(ai, {
          model,
          contents: visualsOnlyPrompt,
          schema: VISUALS_ONLY_SCHEMA,
          label: "split-visuals",
        }),
      ]);
      aiOutput = {
        ...visualsRes,
        subtitles: subtitlesRes.subtitles,
      };
    } else {
      throw err;
    }
  }

  // Reconstruct subtitles from compressed startIdx..endIdx ranges anchored to whisper.cpp timestamps
  const subtitles: SubtitleSegment[] = reconstructSubtitles(
    aiOutput.subtitles,
    transcript.words
  );

  // Clamp and sanitize popup graphics
  const popups: PopupGraphicCue[] = (aiOutput.popups ?? [])
    .map((p, idx) => {
      const startMs = Math.max(0, Math.min(p.startMs, transcript.durationMs - 500));
      const endMs = Math.max(
        startMs + 1200,
        Math.min(p.endMs, transcript.durationMs)
      );
      const validIcon = PopupIconSchema.safeParse(p.icon);
      return {
        id: `popup-${idx + 1}`,
        startMs: Math.round(startMs),
        endMs: Math.round(endMs),
        variant: p.variant ?? "callout",
        title: p.title,
        subtitle: p.subtitle || undefined,
        icon: validIcon.success ? validIcon.data : "sparkles",
        accentColor: p.accentColor || "#FACC15",
        position: p.position ?? "top",
      };
    })
    .sort((a, b) => a.startMs - b.startMs);

  // Clamp and sanitize rich motion graphics overlays
  const motions: MotionGraphicCue[] = (aiOutput.motions ?? [])
    .map((m, idx) => {
      const id = `motion-${idx + 1}`;
      const startMs = Math.max(0, Math.min(m.startMs, transcript.durationMs - 1000));
      const endMs = Math.max(
        startMs + 2000,
        Math.min(m.endMs, transcript.durationMs)
      );
      const motionType = m.type ?? "checklist";
      let imageSrc: string | undefined;
      let visualSpec: VisualSpec | undefined;

      if (
        (motionType === "diagram" || motionType === "image") &&
        m.visualSpec
      ) {
        const kind =
          m.visualSpec.kind === "mermaid-diagram"
            ? "mermaid-diagram"
            : "svg-illustration";
        imageSrc =
          kind === "mermaid-diagram"
            ? `assets/diagram-${id}.png`
            : `assets/illus-${id}.svg`;
        visualSpec = {
          kind,
          prompt: m.visualSpec.prompt || undefined,
          mermaidCode: m.visualSpec.mermaidCode || undefined,
          styleNotes: m.visualSpec.styleNotes || undefined,
          command: `bun run visualize --id ${id} --force`,
        };
      }

      return {
        id,
        startMs: Math.round(startMs),
        endMs: Math.round(endMs),
        type: motionType,
        title: m.title,
        subtitle: m.subtitle || undefined,
        tag: m.tag || undefined,
        imageSrc,
        visualSpec,
        accentColor: m.accentColor || "#38BDF8",
        backdrop: m.backdrop ?? "dim",
        position: m.position ?? "top",
        leftTitle: m.leftTitle || undefined,
        rightTitle: m.rightTitle || undefined,
        items: (m.items ?? []).map((item) => ({
          label: item.label,
          value: item.value || undefined,
          numericValue:
            typeof item.numericValue === "number" ? item.numericValue : undefined,
          highlight: Boolean(item.highlight),
        })),
        rightItems: (m.rightItems ?? []).map((item) => ({
          label: item.label,
          value: item.value || undefined,
          numericValue:
            typeof item.numericValue === "number" ? item.numericValue : undefined,
          highlight: Boolean(item.highlight),
        })),
      };
    })
    .sort((a, b) => a.startMs - b.startMs);

  const fps = transcript.fps || 30;
  const durationInFrames = Math.max(1, Math.floor((transcript.durationMs / 1000) * fps));

  const editPlan: EditPlan = EditPlanSchema.parse({
    videoSrc,
    fps,
    durationInFrames,
    title: aiOutput.title || "Untitled Short",
    segments: [],
    cuts: [],
    theme: {
      primaryColor: aiOutput.theme?.primaryColor || "#FACC15",
      accentColor: aiOutput.theme?.accentColor || "#38BDF8",
      textColor: "#FFFFFF",
      strokeColor: "#000000",
      subtitleYPercent: 72,
      fontSize: 62,
    },
    subtitles,
    popups,
    motions,
  });

  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }
  writeFileSync(outputPath, JSON.stringify(editPlan, null, 2), "utf-8");

  const visualCues = editPlan.motions.filter((m) => m.visualSpec);
  console.log(
    `[direct] Done -> ${path.relative(rootDir, outputPath)} (${editPlan.subtitles.length} subtitle segments, ${editPlan.popups.length} popups, ${editPlan.motions.length} motions, ${visualCues.length} bespoke visual cues)`
  );
  if (visualCues.length > 0) {
    console.log("[direct] Planned visualization commands:");
    for (const cue of visualCues) {
      console.log(
        `  - [${cue.id}] (${cue.visualSpec!.kind}) ${cue.title}\n      ${cue.visualSpec!.command}`
      );
    }
  }
  return editPlan;
}

if (import.meta.main) {
  direct().catch((err) => {
    console.error(`[direct] Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
