import React from "react";
import {
  Check,
  ChevronRight,
  Radio,
  Sparkles,
  Terminal as TerminalIcon,
} from "lucide-react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { MotionGraphicCue } from "../types/editPlan";

interface MotionOverlayProps {
  motions: MotionGraphicCue[];
  currentMs?: number;
}

const POSITION_CLASS: Record<MotionGraphicCue["position"], string> = {
  top: "top-[9%]",
  upper: "top-[16%]",
  center: "top-[28%]",
};

interface CueRenderProps {
  cue: MotionGraphicCue;
  elapsed: number;
  totalFrames: number;
  fps: number;
}

const NewsCardMotion: React.FC<CueRenderProps> = ({
  cue,
  elapsed,
  totalFrames,
  fps,
}) => {
  const accent = cue.accentColor || "#EF4444";
  const pulse = 0.55 + 0.45 * Math.sin((elapsed / fps) * Math.PI * 3.5);
  const progress = interpolate(elapsed, [0, Math.max(1, totalFrames)], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      className="w-full max-w-[920px] overflow-hidden rounded-3xl border bg-zinc-950/92 shadow-2xl backdrop-blur-xl"
      style={{
        borderColor: `${accent}70`,
        boxShadow: `0 25px 60px -15px ${accent}45`,
      }}
    >
      {/* Top Breaking / Review Header */}
      <div
        className="flex items-center justify-between px-7 py-3.5"
        style={{ backgroundColor: `${accent}22` }}
      >
        <div className="flex items-center gap-3">
          <span
            className="inline-flex h-3.5 w-3.5 rounded-full"
            style={{ backgroundColor: accent, opacity: pulse }}
          />
          <Radio className="h-5 w-5" style={{ color: accent }} />
          <span
            className="text-xl font-black uppercase tracking-widest"
            style={{ color: accent }}
          >
            {cue.tag || "TECH NEWS"}
          </span>
        </div>
        {cue.subtitle && (
          <span className="rounded-full border border-white/15 bg-black/40 px-4 py-1 text-lg font-semibold text-zinc-200">
            {cue.subtitle}
          </span>
        )}
      </div>

      {/* Main Headline & Key Points */}
      <div className="px-8 py-6">
        <h2 className="text-4xl font-black leading-tight tracking-tight text-white">
          {cue.title}
        </h2>

        {cue.items.length > 0 && (
          <div className="mt-5 flex flex-col gap-3">
            {cue.items.map((item, idx) => {
              const itemSpring = spring({
                frame: Math.max(0, elapsed - 6 - idx * 7),
                fps,
                config: { damping: 16, stiffness: 200, mass: 0.7 },
              });
              return (
                <div
                  key={`${cue.id}-news-${idx}`}
                  className="flex items-start gap-3 text-2xl font-semibold text-zinc-200"
                  style={{
                    opacity: itemSpring,
                    transform: `translateX(${interpolate(itemSpring, [0, 1], [-18, 0])}px)`,
                  }}
                >
                  <ChevronRight
                    className="mt-1 h-6 w-6 shrink-0"
                    style={{ color: accent }}
                    strokeWidth={3}
                  />
                  <span>
                    {item.label}
                    {item.value ? (
                      <span className="ml-2 font-black" style={{ color: accent }}>
                        {item.value}
                      </span>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Animated Bottom Reading Bar */}
      <div className="h-2 w-full bg-white/10">
        <div
          className="h-full"
          style={{ width: `${progress}%`, backgroundColor: accent }}
        />
      </div>
    </div>
  );
};

const TerminalMotion: React.FC<CueRenderProps> = ({ cue, elapsed, fps }) => {
  const accent = cue.accentColor || "#4ADE80";
  const commandText = cue.subtitle || cue.title;
  const charsPerFrame = 0.85;
  const typedCount = Math.min(
    commandText.length,
    Math.floor(Math.max(0, elapsed - 4) * charsPerFrame)
  );
  const typedCommand = commandText.slice(0, typedCount);
  const cursorVisible = Math.floor(elapsed / 8) % 2 === 0;
  const commandDoneFrame = Math.ceil(commandText.length / charsPerFrame) + 6;

  return (
    <div
      className="w-full max-w-[920px] overflow-hidden rounded-3xl border border-white/15 bg-[#0B0F17]/95 font-mono shadow-2xl backdrop-blur-xl"
      style={{ boxShadow: `0 25px 60px -15px ${accent}35` }}
    >
      {/* macOS Titlebar */}
      <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-6 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="h-3.5 w-3.5 rounded-full bg-[#FF5F56]" />
          <span className="h-3.5 w-3.5 rounded-full bg-[#FFBD2E]" />
          <span className="h-3.5 w-3.5 rounded-full bg-[#27C93F]" />
        </div>
        <div className="flex items-center gap-2 text-lg font-semibold text-zinc-400">
          <TerminalIcon className="h-5 w-5" style={{ color: accent }} />
          <span>{cue.tag || cue.title}</span>
        </div>
        <div className="w-12" />
      </div>

      {/* Terminal Body */}
      <div className="flex flex-col gap-3 px-7 py-6 text-2xl leading-relaxed">
        <div className="flex items-center gap-3">
          <span className="font-bold" style={{ color: accent }}>
            $
          </span>
          <span className="font-bold text-white">
            {typedCommand}
            <span
              className="ml-0.5 inline-block h-6 w-3 align-middle"
              style={{
                backgroundColor: accent,
                opacity: cursorVisible ? 1 : 0,
              }}
            />
          </span>
        </div>

        {cue.items.map((line, idx) => {
          const lineSpring = spring({
            frame: Math.max(0, elapsed - commandDoneFrame - idx * 8),
            fps,
            config: { damping: 18, stiffness: 220, mass: 0.6 },
          });
          if (elapsed < commandDoneFrame + idx * 8) return null;

          return (
            <div
              key={`${cue.id}-term-${idx}`}
              className="flex items-center justify-between gap-4 rounded-xl px-3 py-1.5"
              style={{
                opacity: lineSpring,
                transform: `translateY(${interpolate(lineSpring, [0, 1], [10, 0])}px)`,
                backgroundColor: line.highlight ? `${accent}18` : "transparent",
              }}
            >
              <span
                className={
                  line.highlight
                    ? "font-bold text-white"
                    : "font-medium text-zinc-300"
                }
              >
                {line.label}
              </span>
              {line.value && (
                <span className="font-bold" style={{ color: accent }}>
                  {line.value}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const ChecklistMotion: React.FC<CueRenderProps> = ({
  cue,
  elapsed,
  totalFrames,
  fps,
}) => {
  const accent = cue.accentColor || "#38BDF8";
  const count = Math.max(1, cue.items.length);
  const stagger = Math.min(18, Math.max(8, Math.floor((totalFrames * 0.55) / count)));

  return (
    <div
      className="w-full max-w-[900px] rounded-3xl border border-white/15 bg-zinc-950/90 p-7 shadow-2xl backdrop-blur-xl"
      style={{ boxShadow: `0 25px 60px -15px ${accent}35` }}
    >
      <div className="mb-5 flex items-center justify-between">
        <div>
          {cue.tag && (
            <span
              className="mb-1 inline-block text-lg font-extrabold uppercase tracking-widest"
              style={{ color: accent }}
            >
              {cue.tag}
            </span>
          )}
          <h2 className="text-4xl font-black tracking-tight text-white">
            {cue.title}
          </h2>
        </div>
        <Sparkles className="h-8 w-8 shrink-0" style={{ color: accent }} />
      </div>

      <div className="flex flex-col gap-3.5">
        {cue.items.map((item, idx) => {
          const startAt = 5 + idx * stagger;
          const itemSpring = spring({
            frame: Math.max(0, elapsed - startAt),
            fps,
            config: { damping: 14, stiffness: 220, mass: 0.65 },
          });

          return (
            <div
              key={`${cue.id}-chk-${idx}`}
              className="flex items-center gap-4 rounded-2xl border px-5 py-3.5"
              style={{
                opacity: itemSpring,
                transform: `translateX(${interpolate(itemSpring, [0, 1], [-28, 0])}px) scale(${interpolate(itemSpring, [0, 1], [0.95, 1])})`,
                borderColor: item.highlight ? `${accent}90` : "rgba(255,255,255,0.1)",
                backgroundColor: item.highlight
                  ? `${accent}1F`
                  : "rgba(255,255,255,0.04)",
              }}
            >
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-black text-zinc-950"
                style={{ backgroundColor: accent }}
              >
                <Check className="h-7 w-7" strokeWidth={3.2} />
              </div>
              <div className="flex flex-1 items-center justify-between gap-3">
                <span className="text-2xl font-bold text-white">
                  {item.label}
                </span>
                {item.value && (
                  <span
                    className="rounded-lg px-3 py-1 text-xl font-extrabold"
                    style={{ backgroundColor: `${accent}26`, color: accent }}
                  >
                    {item.value}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const ComparisonMotion: React.FC<CueRenderProps> = ({ cue, elapsed, fps }) => {
  const accent = cue.accentColor || "#38BDF8";
  const leftSpring = spring({
    frame: Math.max(0, elapsed - 3),
    fps,
    config: { damping: 15, stiffness: 200, mass: 0.7 },
  });
  const rightSpring = spring({
    frame: Math.max(0, elapsed - 10),
    fps,
    config: { damping: 15, stiffness: 200, mass: 0.7 },
  });
  const vsSpring = spring({
    frame: Math.max(0, elapsed - 8),
    fps,
    config: { damping: 12, stiffness: 260, mass: 0.5 },
  });

  return (
    <div className="w-full max-w-[940px] rounded-3xl border border-white/15 bg-zinc-950/90 p-6 shadow-2xl backdrop-blur-xl">
      <div className="mb-5 text-center">
        {cue.tag && (
          <span
            className="text-lg font-extrabold uppercase tracking-widest"
            style={{ color: accent }}
          >
            {cue.tag}
          </span>
        )}
        <h2 className="text-4xl font-black tracking-tight text-white">
          {cue.title}
        </h2>
      </div>

      <div className="relative grid grid-cols-2 gap-4">
        {/* Left Column */}
        <div
          className="rounded-2xl border border-white/10 bg-white/5 p-5"
          style={{
            opacity: leftSpring,
            transform: `translateX(${interpolate(leftSpring, [0, 1], [-24, 0])}px)`,
          }}
        >
          <h3 className="mb-3 border-b border-white/10 pb-2 text-2xl font-black text-zinc-300">
            {cue.leftTitle || "Before"}
          </h3>
          <div className="flex flex-col gap-2.5">
            {cue.items.map((item, idx) => (
              <div
                key={`${cue.id}-l-${idx}`}
                className="text-xl font-semibold text-zinc-300"
              >
                • {item.label}
                {item.value ? ` (${item.value})` : ""}
              </div>
            ))}
          </div>
        </div>

        {/* Center VS Badge */}
        <div
          className="absolute left-1/2 top-1/2 z-10 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-zinc-950 text-xl font-black text-zinc-950 shadow-xl"
          style={{
            backgroundColor: accent,
            transform: `translate(-50%, -50%) scale(${vsSpring})`,
          }}
        >
          VS
        </div>

        {/* Right Column */}
        <div
          className="rounded-2xl border p-5"
          style={{
            opacity: rightSpring,
            transform: `translateX(${interpolate(rightSpring, [0, 1], [24, 0])}px)`,
            borderColor: `${accent}88`,
            backgroundColor: `${accent}18`,
          }}
        >
          <h3
            className="mb-3 border-b pb-2 text-2xl font-black"
            style={{ color: accent, borderColor: `${accent}44` }}
          >
            {cue.rightTitle || "After"}
          </h3>
          <div className="flex flex-col gap-2.5">
            {cue.rightItems.map((item, idx) => (
              <div
                key={`${cue.id}-r-${idx}`}
                className="text-xl font-bold text-white"
              >
                ✓ {item.label}
                {item.value ? ` (${item.value})` : ""}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const ChartMotion: React.FC<CueRenderProps> = ({ cue, elapsed, fps }) => {
  const accent = cue.accentColor || "#FACC15";
  const maxVal = Math.max(
    1,
    ...cue.items.map((item) =>
      typeof item.numericValue === "number" ? item.numericValue : 100
    )
  );

  return (
    <div className="w-full max-w-[920px] rounded-3xl border border-white/15 bg-zinc-950/90 p-7 shadow-2xl backdrop-blur-xl">
      <div className="mb-5">
        {cue.tag && (
          <span
            className="text-lg font-extrabold uppercase tracking-widest"
            style={{ color: accent }}
          >
            {cue.tag}
          </span>
        )}
        <h2 className="text-4xl font-black tracking-tight text-white">
          {cue.title}
        </h2>
        {cue.subtitle && (
          <p className="mt-1 text-xl font-medium text-zinc-400">
            {cue.subtitle}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-4">
        {cue.items.map((item, idx) => {
          const target =
            typeof item.numericValue === "number" ? item.numericValue : 75;
          const barSpring = spring({
            frame: Math.max(0, elapsed - 5 - idx * 6),
            fps,
            config: { damping: 16, stiffness: 140, mass: 0.8 },
          });
          const widthPercent = Math.max(
            4,
            Math.min(100, (target / maxVal) * 100 * barSpring)
          );
          const animatedNum = Math.round(target * barSpring);
          const barColor = item.highlight ? accent : "#94A3B8";

          return (
            <div key={`${cue.id}-bar-${idx}`} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between text-2xl">
                <span
                  className={
                    item.highlight
                      ? "font-black text-white"
                      : "font-semibold text-zinc-300"
                  }
                >
                  {item.label}
                </span>
                <span className="font-black" style={{ color: barColor }}>
                  {item.value ?? animatedNum}
                </span>
              </div>
              <div className="h-6 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${widthPercent}%`,
                    backgroundColor: barColor,
                    boxShadow: item.highlight
                      ? `0 0 24px ${accent}80`
                      : undefined,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const FlowMotion: React.FC<CueRenderProps> = ({ cue, elapsed, fps }) => {
  const accent = cue.accentColor || "#38BDF8";

  return (
    <div className="w-full max-w-[880px] rounded-3xl border border-white/15 bg-zinc-950/90 p-7 shadow-2xl backdrop-blur-xl">
      <div className="mb-5 text-center">
        {cue.tag && (
          <span
            className="text-lg font-extrabold uppercase tracking-widest"
            style={{ color: accent }}
          >
            {cue.tag}
          </span>
        )}
        <h2 className="text-4xl font-black tracking-tight text-white">
          {cue.title}
        </h2>
      </div>

      <div className="flex flex-col items-center">
        {cue.items.map((node, idx) => {
          const nodeSpring = spring({
            frame: Math.max(0, elapsed - 4 - idx * 10),
            fps,
            config: { damping: 14, stiffness: 210, mass: 0.65 },
          });
          const arrowProgress = interpolate(
            elapsed,
            [8 + idx * 10, 16 + idx * 10],
            [0, 1],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
          );

          return (
            <React.Fragment key={`${cue.id}-flow-${idx}`}>
              <div
                className="flex w-full items-center gap-4 rounded-2xl border px-6 py-4"
                style={{
                  opacity: nodeSpring,
                  transform: `scale(${interpolate(nodeSpring, [0, 1], [0.9, 1])})`,
                  borderColor: node.highlight
                    ? accent
                    : "rgba(255,255,255,0.14)",
                  backgroundColor: node.highlight
                    ? `${accent}22`
                    : "rgba(255,255,255,0.05)",
                }}
              >
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl font-black text-zinc-950"
                  style={{ backgroundColor: accent }}
                >
                  {idx + 1}
                </div>
                <div className="flex flex-1 flex-col">
                  <span className="text-2xl font-extrabold text-white">
                    {node.label}
                  </span>
                  {node.value && (
                    <span className="text-xl font-medium text-zinc-300">
                      {node.value}
                    </span>
                  )}
                </div>
              </div>

              {idx < cue.items.length - 1 && (
                <svg
                  width="36"
                  height="34"
                  viewBox="0 0 36 34"
                  className="my-1 overflow-visible"
                >
                  <line
                    x1="18"
                    y1="2"
                    x2="18"
                    y2="26"
                    stroke={accent}
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray="24"
                    strokeDashoffset={24 * (1 - arrowProgress)}
                  />
                  <polyline
                    points="10,19 18,28 26,19"
                    fill="none"
                    stroke={accent}
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={arrowProgress}
                  />
                </svg>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

const MediaCardMotion: React.FC<CueRenderProps> = ({
  cue,
  elapsed,
  totalFrames,
}) => {
  const accent = cue.accentColor || "#38BDF8";
  const isDiagram = cue.type === "diagram";
  const resolvedSrc = cue.imageSrc
    ? cue.imageSrc.startsWith("http://") || cue.imageSrc.startsWith("https://")
      ? cue.imageSrc
      : staticFile(cue.imageSrc)
    : "";

  // Subtle Ken Burns zoom for illustrations; steady crisp view for diagrams
  const imgScale = isDiagram
    ? 1
    : interpolate(elapsed, [0, Math.max(1, totalFrames)], [1.02, 1.09], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });

  const progress = interpolate(elapsed, [0, Math.max(1, totalFrames)], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      className="w-full max-w-[920px] overflow-hidden rounded-3xl border bg-zinc-950/94 shadow-2xl backdrop-blur-xl"
      style={{
        borderColor: `${accent}70`,
        boxShadow: `0 25px 60px -15px ${accent}45`,
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-4 border-b border-white/10 px-7 py-4"
        style={{ backgroundColor: `${accent}1A` }}
      >
        <div className="flex flex-col">
          {cue.tag && (
            <span
              className="text-base font-black uppercase tracking-widest"
              style={{ color: accent }}
            >
              {cue.tag}
            </span>
          )}
          <h2 className="text-3xl font-black leading-tight tracking-tight text-white">
            {cue.title}
          </h2>
        </div>
        {cue.subtitle && (
          <span className="shrink-0 rounded-full border border-white/15 bg-black/50 px-4 py-1.5 text-base font-bold text-zinc-200">
            {cue.subtitle}
          </span>
        )}
      </div>

      {/* Image / Diagram Body */}
      {resolvedSrc && (
        <div
          className={`relative w-full overflow-hidden ${
            isDiagram
              ? "flex max-h-[680px] items-center justify-center bg-[#09090b] p-6"
              : "h-[500px] bg-black"
          }`}
        >
          <Img
            src={resolvedSrc}
            className={
              isDiagram
                ? "max-h-[620px] w-full object-contain"
                : "h-full w-full object-cover"
            }
            style={{
              transform: `scale(${imgScale})`,
              transformOrigin: "center center",
            }}
          />
        </div>
      )}

      {/* Progress bar */}
      <div className="h-1.5 w-full bg-white/10">
        <div
          className="h-full"
          style={{ width: `${progress}%`, backgroundColor: accent }}
        />
      </div>
    </div>
  );
};

export const MotionOverlay: React.FC<MotionOverlayProps> = ({
  motions,
  currentMs: currentMsOverride,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = currentMsOverride ?? (frame / fps) * 1000;

  const activeCue = motions.find(
    (cue) => currentMs >= cue.startMs && currentMs <= cue.endMs
  );

  if (!activeCue) {
    return null;
  }

  const totalFrames = Math.max(
    1,
    Math.round(((activeCue.endMs - activeCue.startMs) / 1000) * fps)
  );
  const elapsed = Math.max(
    0,
    Math.round(((currentMs - activeCue.startMs) / 1000) * fps)
  );
  const remaining = Math.max(
    0,
    Math.round(((activeCue.endMs - currentMs) / 1000) * fps)
  );

  const enter = spring({
    frame: elapsed,
    fps,
    config: { damping: 16, stiffness: 200, mass: 0.75 },
  });
  const exit = interpolate(remaining, [0, 7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const opacity = Math.min(enter, exit);
  const translateY =
    interpolate(enter, [0, 1], [32, 0]) + interpolate(exit, [0, 1], [-18, 0]);
  const scale = interpolate(enter, [0, 1], [0.92, 1]);

  return (
    <AbsoluteFill className="pointer-events-none">
      {/* Optional Backdrop Over Video */}
      {activeCue.backdrop !== "none" && (
        <AbsoluteFill
          style={{
            opacity,
            backgroundColor:
              activeCue.backdrop === "blur"
                ? "rgba(0, 0, 0, 0.58)"
                : "rgba(0, 0, 0, 0.48)",
            backdropFilter:
              activeCue.backdrop === "blur" ? "blur(14px)" : undefined,
          }}
        />
      )}

      {/* Motion Graphic Card */}
      <div
        className={`absolute inset-x-0 flex justify-center px-8 ${POSITION_CLASS[activeCue.position]}`}
        style={{
          opacity,
          transform: `translateY(${translateY}px) scale(${scale})`,
        }}
      >
        {activeCue.type === "news-card" && (
          <NewsCardMotion
            cue={activeCue}
            elapsed={elapsed}
            totalFrames={totalFrames}
            fps={fps}
          />
        )}
        {activeCue.type === "terminal" && (
          <TerminalMotion
            cue={activeCue}
            elapsed={elapsed}
            totalFrames={totalFrames}
            fps={fps}
          />
        )}
        {activeCue.type === "checklist" && (
          <ChecklistMotion
            cue={activeCue}
            elapsed={elapsed}
            totalFrames={totalFrames}
            fps={fps}
          />
        )}
        {activeCue.type === "comparison" && (
          <ComparisonMotion
            cue={activeCue}
            elapsed={elapsed}
            totalFrames={totalFrames}
            fps={fps}
          />
        )}
        {activeCue.type === "chart" && (
          <ChartMotion
            cue={activeCue}
            elapsed={elapsed}
            totalFrames={totalFrames}
            fps={fps}
          />
        )}
        {activeCue.type === "flow" && (
          <FlowMotion
            cue={activeCue}
            elapsed={elapsed}
            totalFrames={totalFrames}
            fps={fps}
          />
        )}
        {(activeCue.type === "image" || activeCue.type === "diagram") && (
          <MediaCardMotion
            cue={activeCue}
            elapsed={elapsed}
            totalFrames={totalFrames}
            fps={fps}
          />
        )}
      </div>
    </AbsoluteFill>
  );
};
