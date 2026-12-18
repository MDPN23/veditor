import type { CutRange, VideoSegment } from "../types/editPlan";

export interface ResolvedSegment {
  id: string;
  sourceStartMs: number;
  sourceEndMs: number;
  sourceStartFrame: number;
  sourceEndFrame: number;
  outputStartFrame: number;
  durationInFrames: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

function mergeCutRanges(cuts: CutRange[]): Array<{ startMs: number; endMs: number }> {
  const valid = cuts
    .filter((c) => Number.isFinite(c.startMs) && Number.isFinite(c.endMs) && c.endMs > c.startMs)
    .map((c) => ({ startMs: Math.max(0, c.startMs), endMs: c.endMs }))
    .sort((a, b) => a.startMs - b.startMs);

  const merged: Array<{ startMs: number; endMs: number }> = [];
  for (const cut of valid) {
    const last = merged[merged.length - 1];
    if (!last || cut.startMs > last.endMs) {
      merged.push({ ...cut });
    } else {
      last.endMs = Math.max(last.endMs, cut.endMs);
    }
  }
  return merged;
}

export function resolveTimelineSegments(
  sourceDurationInFrames: number,
  fps: number,
  segments: VideoSegment[] = [],
  cuts: CutRange[] = []
): ResolvedSegment[] {
  const safeFps = Math.max(1, fps || 30);
  const safeDurationFrames = Math.max(1, Math.round(sourceDurationInFrames || 1));
  const totalSourceMs = Math.round((safeDurationFrames / safeFps) * 1000);

  const validSegments = segments.filter(
    (s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs
  );

  const baseSegments: VideoSegment[] =
    validSegments.length > 0
      ? validSegments
      : [
          {
            id: "full",
            startMs: 0,
            endMs: totalSourceMs,
            zoom: 1,
            offsetX: 0,
            offsetY: 0,
          },
        ];

  const mergedCuts = mergeCutRanges(cuts);
  const afterCuts: Array<VideoSegment> = [];

  for (const seg of baseSegments) {
    const segStart = Math.max(0, Math.min(seg.startMs, totalSourceMs));
    const segEnd = Math.max(0, Math.min(seg.endMs, totalSourceMs));
    if (segEnd <= segStart) continue;

    let cursor = segStart;
    let pieceIndex = 0;

    for (const cut of mergedCuts) {
      if (cut.endMs <= cursor) continue;
      if (cut.startMs >= segEnd) break;

      if (cut.startMs > cursor) {
        pieceIndex += 1;
        afterCuts.push({
          ...seg,
          id: pieceIndex === 1 && cut.endMs >= segEnd ? seg.id : `${seg.id}-p${pieceIndex}`,
          startMs: cursor,
          endMs: Math.min(cut.startMs, segEnd),
        });
      }
      cursor = Math.max(cursor, cut.endMs);
    }

    if (cursor < segEnd) {
      pieceIndex += 1;
      afterCuts.push({
        ...seg,
        id: pieceIndex === 1 && cursor === segStart ? seg.id : `${seg.id}-p${pieceIndex}`,
        startMs: cursor,
        endMs: segEnd,
      });
    }
  }

  const resolved: ResolvedSegment[] = [];
  let outputCursor = 0;

  for (const seg of afterCuts) {
    const sourceStartFrame = Math.max(
      0,
      Math.min(safeDurationFrames - 1, Math.round((seg.startMs / 1000) * safeFps))
    );
    const sourceEndFrame = Math.max(
      sourceStartFrame + 1,
      Math.min(safeDurationFrames, Math.round((seg.endMs / 1000) * safeFps))
    );
    const durationInFrames = sourceEndFrame - sourceStartFrame;
    if (durationInFrames <= 0) continue;

    resolved.push({
      id: seg.id,
      sourceStartMs: seg.startMs,
      sourceEndMs: seg.endMs,
      sourceStartFrame,
      sourceEndFrame,
      outputStartFrame: outputCursor,
      durationInFrames,
      zoom: seg.zoom ?? 1,
      offsetX: seg.offsetX ?? 0,
      offsetY: seg.offsetY ?? 0,
    });

    outputCursor += durationInFrames;
  }

  return resolved;
}

export function getTotalOutputFrames(
  resolved: ResolvedSegment[],
  fallbackFrames: number
): number {
  if (resolved.length === 0) {
    return Math.max(1, fallbackFrames || 1);
  }
  return Math.max(
    1,
    resolved.reduce((sum, seg) => sum + seg.durationInFrames, 0)
  );
}

export function outputFrameToSourceMs(
  outputFrame: number,
  fps: number,
  resolved: ResolvedSegment[]
): number {
  const safeFps = Math.max(1, fps || 30);
  if (resolved.length === 0) {
    return (outputFrame / safeFps) * 1000;
  }

  for (const seg of resolved) {
    const segEndOutputFrame = seg.outputStartFrame + seg.durationInFrames;
    if (outputFrame >= seg.outputStartFrame && outputFrame < segEndOutputFrame) {
      const localFrame = outputFrame - seg.outputStartFrame;
      return ((seg.sourceStartFrame + localFrame) / safeFps) * 1000;
    }
  }

  const last = resolved[resolved.length - 1];
  return (last.sourceEndFrame / safeFps) * 1000;
}
