import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Series,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { DynamicSubtitle } from "./components/DynamicSubtitle";
import { MotionOverlay } from "./components/MotionOverlay";
import { PopupGraphic } from "./components/PopupGraphic";
import { ResilientVideo } from "./components/ResilientVideo";
import type { EditPlan } from "./types/editPlan";
import {
  outputFrameToSourceMs,
  resolveTimelineSegments,
} from "./utils/timeline";

export const MainComposition: React.FC<EditPlan> = ({
  videoSrc,
  fps: planFps,
  durationInFrames: sourceDurationInFrames,
  segments,
  cuts,
  theme,
  subtitles,
  popups,
  motions,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const effectiveFps = fps || planFps || 30;

  const resolvedSrc = videoSrc
    ? videoSrc.startsWith("http://") || videoSrc.startsWith("https://")
      ? videoSrc
      : staticFile(videoSrc)
    : "";

  const resolvedSegments = useMemo(
    () =>
      resolveTimelineSegments(
        sourceDurationInFrames,
        effectiveFps,
        segments,
        cuts
      ),
    [sourceDurationInFrames, effectiveFps, segments, cuts]
  );

  const currentMs = outputFrameToSourceMs(frame, effectiveFps, resolvedSegments);

  return (
    <AbsoluteFill className="bg-black overflow-hidden">
      {/* Layer 1: Processed 9:16 Video (with optional trim/cut segments & crop/zoom) */}
      {resolvedSrc ? (
        resolvedSegments.length > 0 ? (
          <Series>
            {resolvedSegments.map((seg) => (
              <Series.Sequence
                key={seg.id}
                durationInFrames={seg.durationInFrames}
              >
                <AbsoluteFill className="overflow-hidden">
                  <ResilientVideo
                    src={resolvedSrc}
                    startFrom={seg.sourceStartFrame}
                    endAt={seg.sourceEndFrame}
                    className="h-full w-full object-cover"
                    style={{
                      transform: `scale(${seg.zoom}) translate(${seg.offsetX}%, ${seg.offsetY}%)`,
                      transformOrigin: "center center",
                    }}
                  />
                </AbsoluteFill>
              </Series.Sequence>
            ))}
          </Series>
        ) : (
          <ResilientVideo
            src={resolvedSrc}
            className="h-full w-full object-cover"
          />
        )
      ) : (
        <AbsoluteFill className="items-center justify-center bg-gradient-to-b from-zinc-900 via-zinc-950 to-black">
          <div className="rounded-3xl border border-white/10 bg-white/5 px-10 py-8 text-center backdrop-blur-md">
            <p className="text-3xl font-bold text-zinc-200">
              No processed video loaded
            </p>
            <p className="mt-2 text-xl text-zinc-400">
              Drop clips in raw/ and run bun run pipeline
            </p>
          </div>
        </AbsoluteFill>
      )}

      {/* Subtle top & bottom readability vignettes */}
      <AbsoluteFill
        className="pointer-events-none"
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 24%, rgba(0,0,0,0) 58%, rgba(0,0,0,0.6) 100%)",
        }}
      />

      {/* Layer 2: Animated Motion Graphics Overlays (B-Roll / Diagrams / News / Terminal) */}
      <MotionOverlay motions={motions ?? []} currentMs={currentMs} />

      {/* Layer 3: AI-Directed Popup Graphics */}
      <PopupGraphic popups={popups} currentMs={currentMs} />

      {/* Layer 4: Dynamic Word-Level Subtitles */}
      <DynamicSubtitle subtitles={subtitles} theme={theme} currentMs={currentMs} />
    </AbsoluteFill>
  );
};
