import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { EditTheme, SubtitleSegment } from "../types/editPlan";
import { SUBTITLE_FONT_PRESETS, WORD_SIZE_MULTIPLIER } from "../utils/fonts";

interface DynamicSubtitleProps {
  subtitles: SubtitleSegment[];
  theme: EditTheme;
  currentMs?: number;
}

export const DynamicSubtitle: React.FC<DynamicSubtitleProps> = ({
  subtitles,
  theme,
  currentMs: currentMsOverride,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = currentMsOverride ?? (frame / fps) * 1000;

  const activeSegment = subtitles.find(
    (seg) => currentMs >= seg.startMs && currentMs <= seg.endMs
  );

  if (!activeSegment) {
    return null;
  }

  const elapsedFrames = Math.max(
    0,
    Math.round(((currentMs - activeSegment.startMs) / 1000) * fps)
  );
  const remainingFrames = Math.max(
    0,
    Math.round(((activeSegment.endMs - currentMs) / 1000) * fps)
  );

  const popIn = spring({
    frame: elapsedFrames,
    fps,
    config: { damping: 14, stiffness: 260, mass: 0.6 },
  });

  const exitOpacity = interpolate(remainingFrames, [0, 3], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const scale = interpolate(popIn, [0, 1], [0.85, 1]);
  const translateY = interpolate(popIn, [0, 1], [18, 0]);

  const isPunch = activeSegment.emphasis === "punch";
  const isCallout = activeSegment.emphasis === "callout";
  const baseFontSize = isPunch ? Math.round(theme.fontSize * 1.12) : theme.fontSize;

  return (
    <div
      className="pointer-events-none absolute inset-x-0 flex justify-center px-10"
      style={{
        top: `${theme.subtitleYPercent}%`,
        transform: `translateY(-50%) translateY(${translateY}px) scale(${scale})`,
        opacity: exitOpacity,
      }}
    >
      <div
        className={`flex max-w-[960px] flex-wrap items-baseline justify-center gap-x-5 gap-y-3 text-center leading-[1.15] ${
          isCallout
            ? "rounded-3xl border border-white/20 bg-black/65 px-8 py-5 shadow-2xl backdrop-blur-md"
            : ""
        }`}
      >
        {activeSegment.words.map((word, idx) => {
          const isActive =
            currentMs >= word.startMs && currentMs <= word.endMs;
          const isSpoken = currentMs > word.endMs;

          const effectiveFontStyle =
            word.fontStyle ?? activeSegment.fontStyle ?? "clean";
          const effectiveSize = word.size ?? "md";
          const preset =
            SUBTITLE_FONT_PRESETS[effectiveFontStyle] ??
            SUBTITLE_FONT_PRESETS.clean;
          const sizeMultiplier = WORD_SIZE_MULTIPLIER[effectiveSize] ?? 1;
          const wordFontSize = Math.round(
            baseFontSize * sizeMultiplier * preset.opticalScale
          );
          const strokePx = Number(
            Math.max(1.5, Math.min(3, wordFontSize / 26)).toFixed(2)
          );

          const wordElapsedFrames = Math.max(
            0,
            Math.round(((currentMs - word.startMs) / 1000) * fps)
          );
          const wordSpring = isActive
            ? spring({
                frame: wordElapsedFrames,
                fps,
                config: { damping: 12, stiffness: 320, mass: 0.5 },
              })
            : 0;

          const wordScale = isActive
            ? interpolate(wordSpring, [0, 1], [1, 1.08])
            : 1;

          let color = theme.textColor;
          if (isActive) {
            color = word.highlight ? theme.accentColor : theme.primaryColor;
          } else if (word.highlight && isSpoken) {
            color = theme.accentColor;
          } else if (word.highlight) {
            color = theme.primaryColor;
          }

          const strokeShadow = [
            `-${strokePx}px -${strokePx}px 0 ${theme.strokeColor}`,
            `${strokePx}px -${strokePx}px 0 ${theme.strokeColor}`,
            `-${strokePx}px ${strokePx}px 0 ${theme.strokeColor}`,
            `${strokePx}px ${strokePx}px 0 ${theme.strokeColor}`,
            `0 6px 18px rgba(0,0,0,0.85)`,
          ].join(", ");

          return (
            <span
              key={`${activeSegment.id}-${idx}`}
              className="inline-block"
              style={{
                fontFamily: preset.fontFamily,
                fontWeight: preset.fontWeight,
                fontStyle: preset.fontStyle,
                textTransform: preset.textTransform,
                fontSize: `${wordFontSize}px`,
                letterSpacing: preset.letterSpacing,
                color,
                transform: `scale(${wordScale})`,
                transformOrigin: "center bottom",
                textShadow: strokeShadow,
                WebkitTextStroke: `${strokePx}px ${theme.strokeColor}`,
                paintOrder: "stroke fill",
                opacity: isSpoken || isActive ? 1 : 0.88,
              }}
            >
              {word.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
