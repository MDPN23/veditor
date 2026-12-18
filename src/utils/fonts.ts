import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadCaveat } from "@remotion/google-fonts/Caveat";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as loadMontserrat } from "@remotion/google-fonts/Montserrat";
import { loadFont as loadPlayfairDisplay } from "@remotion/google-fonts/PlayfairDisplay";
import type { SubtitleFontStyle, SubtitleWordSize } from "../types/editPlan";

const montserrat = loadMontserrat("normal", {
  weights: ["800", "900"],
  subsets: ["latin"],
});

const anton = loadAnton("normal", {
  weights: ["400"],
  subsets: ["latin"],
});

const playfairDisplay = loadPlayfairDisplay("italic", {
  weights: ["700", "900"],
  subsets: ["latin"],
});

const jetBrainsMono = loadJetBrainsMono("normal", {
  weights: ["700", "800"],
  subsets: ["latin"],
});

const caveat = loadCaveat("normal", {
  weights: ["700"],
  subsets: ["latin"],
});

export interface SubtitleFontPreset {
  fontFamily: string;
  fontWeight: number;
  fontStyle: "normal" | "italic";
  textTransform: "uppercase" | "none";
  letterSpacing: string;
  opticalScale: number;
}

export const SUBTITLE_FONT_PRESETS: Record<
  SubtitleFontStyle,
  SubtitleFontPreset
> = {
  clean: {
    fontFamily: montserrat.fontFamily,
    fontWeight: 900,
    fontStyle: "normal",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    opticalScale: 1.0,
  },
  impact: {
    fontFamily: anton.fontFamily,
    fontWeight: 400,
    fontStyle: "normal",
    textTransform: "uppercase",
    letterSpacing: "0.03em",
    opticalScale: 1.12,
  },
  editorial: {
    fontFamily: playfairDisplay.fontFamily,
    fontWeight: 900,
    fontStyle: "italic",
    textTransform: "none",
    letterSpacing: "0.01em",
    opticalScale: 1.06,
  },
  tech: {
    fontFamily: jetBrainsMono.fontFamily,
    fontWeight: 800,
    fontStyle: "normal",
    textTransform: "none",
    letterSpacing: "-0.02em",
    opticalScale: 0.92,
  },
  handwritten: {
    fontFamily: caveat.fontFamily,
    fontWeight: 700,
    fontStyle: "normal",
    textTransform: "none",
    letterSpacing: "0.02em",
    opticalScale: 1.22,
  },
};

export const WORD_SIZE_MULTIPLIER: Record<SubtitleWordSize, number> = {
  sm: 0.78,
  md: 1.0,
  lg: 1.24,
  xl: 1.46,
};
