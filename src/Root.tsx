import React from "react";
import { Composition } from "remotion";
import { MainComposition } from "./MainComposition";
import { DEFAULT_EDIT_PLAN, EditPlanSchema } from "./types/editPlan";
import { getTotalOutputFrames, resolveTimelineSegments } from "./utils/timeline";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="MainComposition"
        component={MainComposition}
        width={1080}
        height={1920}
        fps={DEFAULT_EDIT_PLAN.fps}
        durationInFrames={DEFAULT_EDIT_PLAN.durationInFrames}
        schema={EditPlanSchema}
        defaultProps={DEFAULT_EDIT_PLAN}
        calculateMetadata={({ props }) => {
          const fps = props.fps || 30;
          const sourceDurationInFrames = Math.max(1, props.durationInFrames || 300);
          const resolved = resolveTimelineSegments(
            sourceDurationInFrames,
            fps,
            props.segments,
            props.cuts
          );
          return {
            fps,
            durationInFrames: getTotalOutputFrames(resolved, sourceDurationInFrames),
          };
        }}
      />
    </>
  );
};
