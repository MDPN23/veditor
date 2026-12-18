import React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Brain,
  CheckCircle2,
  Clock,
  Code2,
  DollarSign,
  Flame,
  Heart,
  Info,
  Lightbulb,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Target,
  Terminal,
  TrendingUp,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { PopupGraphicCue, PopupIconName } from "../types/editPlan";

const ICON_MAP: Record<PopupIconName, LucideIcon> = {
  sparkles: Sparkles,
  zap: Zap,
  flame: Flame,
  "trending-up": TrendingUp,
  "check-circle": CheckCircle2,
  "alert-triangle": AlertTriangle,
  lightbulb: Lightbulb,
  rocket: Rocket,
  target: Target,
  "dollar-sign": DollarSign,
  clock: Clock,
  heart: Heart,
  star: Star,
  code: Code2,
  terminal: Terminal,
  brain: Brain,
  shield: Shield,
  award: Award,
  info: Info,
  "arrow-up-right": ArrowUpRight,
};

const POSITION_STYLES: Record<PopupGraphicCue["position"], string> = {
  top: "top-[10%]",
  "upper-middle": "top-[24%]",
  "lower-middle": "top-[52%]",
};

interface PopupCardProps {
  cue: PopupGraphicCue;
  currentMs: number;
}

const PopupCard: React.FC<PopupCardProps> = ({ cue, currentMs }) => {
  const { fps } = useVideoConfig();

  const elapsed = Math.max(
    0,
    Math.round(((currentMs - cue.startMs) / 1000) * fps)
  );
  const remaining = Math.max(
    0,
    Math.round(((cue.endMs - currentMs) / 1000) * fps)
  );

  const enter = spring({
    frame: elapsed,
    fps,
    config: { damping: 15, stiffness: 210, mass: 0.7 },
  });

  const exitProgress = interpolate(remaining, [0, 6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const translateY =
    interpolate(enter, [0, 1], [-36, 0]) +
    interpolate(exitProgress, [0, 1], [-20, 0]);
  const scale = interpolate(enter, [0, 1], [0.88, 1]);
  const opacity = Math.min(enter, exitProgress);

  const Icon = ICON_MAP[cue.icon] ?? Sparkles;
  const accent = cue.accentColor || "#FACC15";

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 flex justify-center px-10 ${POSITION_STYLES[cue.position]}`}
      style={{
        transform: `translateY(${translateY}px) scale(${scale})`,
        opacity,
      }}
    >
      {cue.variant === "badge" && (
        <div
          className="flex items-center gap-3.5 rounded-full border bg-zinc-950/85 px-7 py-3.5 shadow-2xl backdrop-blur-md"
          style={{ borderColor: `${accent}88` }}
        >
          <span
            className="flex h-10 w-10 items-center justify-center rounded-full"
            style={{ backgroundColor: `${accent}26`, color: accent }}
          >
            <Icon className="h-6 w-6" strokeWidth={2.5} />
          </span>
          <span className="text-3xl font-extrabold tracking-tight text-white">
            {cue.title}
          </span>
        </div>
      )}

      {cue.variant === "stat" && (
        <div
          className="flex min-w-[360px] flex-col items-center rounded-3xl border bg-zinc-950/85 px-10 py-6 text-center shadow-2xl backdrop-blur-md"
          style={{
            borderColor: `${accent}88`,
            boxShadow: `0 20px 50px -12px ${accent}40`,
          }}
        >
          <div className="mb-2 flex items-center gap-2.5">
            <Icon className="h-8 w-8" style={{ color: accent }} strokeWidth={2.5} />
            <span
              className="text-6xl font-black tracking-tight"
              style={{ color: accent }}
            >
              {cue.title}
            </span>
          </div>
          {cue.subtitle && (
            <span className="text-2xl font-semibold text-zinc-200">
              {cue.subtitle}
            </span>
          )}
        </div>
      )}

      {cue.variant === "headline" && (
        <div
          className="w-full max-w-[900px] rounded-3xl border-2 bg-zinc-950/90 px-8 py-5 text-center shadow-2xl backdrop-blur-md"
          style={{ borderColor: accent }}
        >
          <div className="flex items-center justify-center gap-3">
            <Icon className="h-8 w-8 shrink-0" style={{ color: accent }} strokeWidth={2.5} />
            <h2 className="text-4xl font-black uppercase tracking-tight text-white">
              {cue.title}
            </h2>
          </div>
          {cue.subtitle && (
            <p className="mt-1.5 text-2xl font-medium text-zinc-300">
              {cue.subtitle}
            </p>
          )}
        </div>
      )}

      {cue.variant === "callout" && (
        <div
          className="flex w-full max-w-[860px] items-center gap-5 overflow-hidden rounded-3xl border border-white/15 bg-zinc-950/85 p-5 shadow-2xl backdrop-blur-md"
          style={{ borderLeftWidth: "8px", borderLeftColor: accent }}
        >
          <div
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl"
            style={{ backgroundColor: `${accent}24`, color: accent }}
          >
            <Icon className="h-9 w-9" strokeWidth={2.5} />
          </div>
          <div className="flex flex-col text-left">
            <span className="text-3xl font-extrabold leading-snug text-white">
              {cue.title}
            </span>
            {cue.subtitle && (
              <span className="mt-0.5 text-2xl font-medium text-zinc-300">
                {cue.subtitle}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface PopupGraphicProps {
  popups: PopupGraphicCue[];
  currentMs?: number;
}

export const PopupGraphic: React.FC<PopupGraphicProps> = ({
  popups,
  currentMs: currentMsOverride,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = currentMsOverride ?? (frame / fps) * 1000;

  const activePopups = popups.filter(
    (cue) => currentMs >= cue.startMs && currentMs <= cue.endMs
  );

  if (activePopups.length === 0) {
    return null;
  }

  return (
    <>
      {activePopups.map((cue) => (
        <PopupCard key={cue.id} cue={cue} currentMs={currentMs} />
      ))}
    </>
  );
};
