import { z } from "zod";

export const PopupIconSchema = z.enum([
  "sparkles",
  "zap",
  "flame",
  "trending-up",
  "check-circle",
  "alert-triangle",
  "lightbulb",
  "rocket",
  "target",
  "dollar-sign",
  "clock",
  "heart",
  "star",
  "code",
  "terminal",
  "brain",
  "shield",
  "award",
  "info",
  "arrow-up-right",
]);

export type PopupIconName = z.infer<typeof PopupIconSchema>;

export const TranscriptWordSchema = z.object({
  text: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
});

export type TranscriptWord = z.infer<typeof TranscriptWordSchema>;

export const TranscriptSchema = z.object({
  language: z.string().default("auto"),
  durationMs: z.number().nonnegative(),
  fps: z.number().positive().default(30),
  fullText: z.string(),
  words: z.array(TranscriptWordSchema),
});

export type Transcript = z.infer<typeof TranscriptSchema>;

export const SubtitleFontStyleSchema = z.enum([
  "clean",
  "impact",
  "editorial",
  "tech",
  "handwritten",
]);

export type SubtitleFontStyle = z.infer<typeof SubtitleFontStyleSchema>;

export const SubtitleWordSizeSchema = z.enum(["sm", "md", "lg", "xl"]);

export type SubtitleWordSize = z.infer<typeof SubtitleWordSizeSchema>;

export const SubtitleWordSchema = z.object({
  text: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  highlight: z.boolean().default(false),
  size: SubtitleWordSizeSchema.optional(),
  fontStyle: SubtitleFontStyleSchema.optional(),
});

export type SubtitleWord = z.infer<typeof SubtitleWordSchema>;

export const SubtitleSegmentSchema = z.object({
  id: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  words: z.array(SubtitleWordSchema).min(1),
  emphasis: z.enum(["normal", "punch", "callout"]).default("normal"),
  fontStyle: SubtitleFontStyleSchema.default("clean"),
});

export type SubtitleSegment = z.infer<typeof SubtitleSegmentSchema>;

export const PopupGraphicSchema = z.object({
  id: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  variant: z.enum(["badge", "stat", "callout", "headline"]).default("callout"),
  title: z.string(),
  subtitle: z.string().optional(),
  icon: PopupIconSchema.default("sparkles"),
  accentColor: z.string().default("#FACC15"),
  position: z.enum(["top", "upper-middle", "lower-middle"]).default("top"),
});

export type PopupGraphicCue = z.infer<typeof PopupGraphicSchema>;

export const ThemeSchema = z.object({
  primaryColor: z.string().default("#FACC15"),
  accentColor: z.string().default("#38BDF8"),
  textColor: z.string().default("#FFFFFF"),
  strokeColor: z.string().default("#000000"),
  subtitleYPercent: z.number().min(10).max(90).default(72),
  fontSize: z.number().min(28).max(110).default(62),
});

export type EditTheme = z.infer<typeof ThemeSchema>;

export const VideoSegmentSchema = z.object({
  id: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  zoom: z.number().min(1).max(3).default(1),
  offsetX: z.number().min(-50).max(50).default(0),
  offsetY: z.number().min(-50).max(50).default(0),
});

export type VideoSegment = z.infer<typeof VideoSegmentSchema>;

export const CutRangeSchema = z.object({
  id: z.string().optional(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
});

export type CutRange = z.infer<typeof CutRangeSchema>;

export const MotionItemSchema = z.object({
  label: z.string(),
  value: z.string().optional(),
  numericValue: z.number().optional(),
  highlight: z.boolean().default(false),
});

export type MotionItem = z.infer<typeof MotionItemSchema>;

export const VisualSpecSchema = z.object({
  kind: z.enum(["svg-illustration", "mermaid-diagram"]),
  prompt: z.string().optional(),
  mermaidCode: z.string().optional(),
  styleNotes: z.string().optional(),
  command: z.string().optional(),
});

export type VisualSpec = z.infer<typeof VisualSpecSchema>;

export const MotionGraphicSchema = z.object({
  id: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  type: z.enum([
    "news-card",
    "terminal",
    "checklist",
    "comparison",
    "chart",
    "flow",
    "image",
    "diagram",
  ]),
  title: z.string(),
  subtitle: z.string().optional(),
  tag: z.string().optional(),
  imageSrc: z.string().optional(),
  visualSpec: VisualSpecSchema.optional(),
  accentColor: z.string().default("#38BDF8"),
  backdrop: z.enum(["none", "dim", "blur"]).default("dim"),
  position: z.enum(["top", "upper", "center"]).default("upper"),
  // For checklist, chart, flow, terminal lines, or left column in comparison
  items: z.array(MotionItemSchema).default([]),
  // For comparison right column (or optional secondary list)
  rightTitle: z.string().optional(),
  leftTitle: z.string().optional(),
  rightItems: z.array(MotionItemSchema).default([]),
});

export type MotionGraphicCue = z.infer<typeof MotionGraphicSchema>;

export const EditPlanSchema = z.object({
  videoSrc: z.string().default("processed.mp4"),
  fps: z.number().int().min(15).max(120).default(30),
  durationInFrames: z.number().int().min(1).default(300),
  title: z.string().default("Untitled Short"),
  segments: z.array(VideoSegmentSchema).default([]),
  cuts: z.array(CutRangeSchema).default([]),
  theme: ThemeSchema.default({
    primaryColor: "#FACC15",
    accentColor: "#38BDF8",
    textColor: "#FFFFFF",
    strokeColor: "#000000",
    subtitleYPercent: 72,
    fontSize: 62,
  }),
  subtitles: z.array(SubtitleSegmentSchema).default([]),
  popups: z.array(PopupGraphicSchema).default([]),
  motions: z.array(MotionGraphicSchema).default([]),
});

export type EditPlan = z.infer<typeof EditPlanSchema>;

export const DEFAULT_EDIT_PLAN: EditPlan = {
  videoSrc: "",
  fps: 30,
  durationInFrames: 180,
  title: "Drop clips into raw/ and run bun run pipeline",
  segments: [],
  cuts: [],
  theme: {
    primaryColor: "#FACC15",
    accentColor: "#38BDF8",
    textColor: "#FFFFFF",
    strokeColor: "#000000",
    subtitleYPercent: 72,
    fontSize: 62,
  },
  subtitles: [
    {
      id: "demo-1",
      startMs: 300,
      endMs: 2800,
      emphasis: "punch",
      fontStyle: "impact",
      words: [
        { text: "Drop", startMs: 300, endMs: 800, highlight: false, size: "sm" },
        { text: "raw", startMs: 800, endMs: 1200, highlight: true, size: "lg" },
        { text: "clips", startMs: 1200, endMs: 1700, highlight: true, size: "xl" },
        { text: "into", startMs: 1700, endMs: 2100, highlight: false, size: "sm" },
        { text: "raw/", startMs: 2100, endMs: 2800, highlight: true, fontStyle: "tech", size: "lg" },
      ],
    },
    {
      id: "demo-2",
      startMs: 3000,
      endMs: 5600,
      emphasis: "normal",
      fontStyle: "clean",
      words: [
        { text: "Then", startMs: 3000, endMs: 3500, highlight: false, size: "sm" },
        { text: "run", startMs: 3500, endMs: 4000, highlight: false, size: "sm" },
        { text: "bun", startMs: 4000, endMs: 4500, highlight: true, fontStyle: "tech", size: "lg" },
        { text: "run", startMs: 4500, endMs: 4900, highlight: true, fontStyle: "tech", size: "lg" },
        { text: "pipeline", startMs: 4900, endMs: 5600, highlight: true, fontStyle: "tech", size: "xl" },
      ],
    },
  ],
  popups: [
    {
      id: "popup-demo-1",
      startMs: 400,
      endMs: 5400,
      variant: "callout",
      title: "AI Short-Form Pipeline",
      subtitle: "FFmpeg • auto-editor • whisper.cpp • Gemini",
      icon: "rocket",
      accentColor: "#38BDF8",
      position: "top",
    },
  ],
  motions: [],
};
