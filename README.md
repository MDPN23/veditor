# veditor

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Runtime: Bun](https://img.shields.io/badge/Runtime-Bun-black.svg)](https://bun.sh)
[![Video: Remotion](https://img.shields.io/badge/Video-Remotion_4-blue.svg)](https://www.remotion.dev)

**veditor** is a local, AI-assisted **9:16 short-form video editing pipeline** built for Linux (and Unix-like environments) using **Bun**, **Remotion**, **FFmpeg**, **auto-editor**, **local whisper.cpp**, and the **Google Gemini API**.

Drop raw clips into `raw/`, run a single command (or use the built-in local Web UI), and get a structured, Zod-validated edit plan with silence removal, word-level kinetic subtitles, popup callouts, animated motion graphics, and auto-generated SVG/Mermaid visuals — ready to tweak visually in **Remotion Studio** and render to publish-ready MP4.

---

## Features

- **Automated 4-Stage Pipeline (`bun run pipeline`)**:
  1. **Preprocess (`scripts/preprocess.ts`)** — Normalizes and concatenates all clips in `raw/` to `1080×1920 @ 30fps` via `FFmpeg`, then removes dead air / silence with `auto-editor` into `public/processed.mp4`.
  2. **Local Word-Level Transcription (`scripts/transcribe.ts`)** — Extracts 16kHz mono PCM WAV and runs local CPU-friendly `whisper.cpp` (`small` multilingual model) via `@remotion/install-whisper-cpp`, producing exact word-level timestamps in `data/transcript.json`. Automatically downloads and compiles `whisper.cpp` into `.whisper/` on first run.
  3. **AI Director (`scripts/direct.ts`)** — Sends the indexed word-level transcript to Google Gemini (`@google/genai` with Structured Outputs) to generate `data/edit-plan.json` validated against `EditPlanSchema` (Zod):
     - Dynamic 2–5 word subtitle chunks with keyword highlights, emphasis levels, and per-word typography (`clean`, `impact`, `editorial`, `tech`, `handwritten`).
     - Timed popup graphics (`badge`, `stat`, `callout`, `headline`) with Lucide icons.
     - 8 animated motion graphics overlay types: `news-card`, `terminal`, `checklist`, `comparison`, `chart`, `flow`, `image`, and `diagram`.
  4. **Visual Asset Generator (`scripts/visualize.ts`)** — Automatically generates dark-mode vector SVG illustrations (with strict sanitization) and renders Mermaid diagrams into `public/assets/`.
- **Local Web Control Center (`bun run ui`)** — Lightweight Bun HTTP server with Server-Sent Events (SSE) live logs, drag-and-drop raw clip uploads, `.env` configuration, one-click pipeline/render triggers, and HTTP Range video preview.
- **Non-Destructive Trim/Cut & Per-Segment Zoom/Pan** — Define `cuts` (ranges to remove) and `segments` (ranges to keep with `zoom`, `offsetX`, `offsetY`) in `data/edit-plan.json` or Remotion Studio. Subtitles, popups, and motion overlays stay automatically synced to the audio.
- **Interactive Preview & Tweaking (`bun run studio`)** — Edit text, highlights, theme colors, cuts, popups, and motion overlays live in Remotion Studio before exporting.
- **Publish-Ready Render & Auto-Cleanup (`bun run render`)** — Renders `MainComposition` to a date- and title-slugged `.mp4` inside `out/` and optionally cleans up intermediate files.

---

## Architecture

```mermaid
flowchart TD
    Raw["raw/*.mp4, .mov"] --> S1
    subgraph Pipeline["4-Stage Local Pipeline (Bun)"]
        S1["1. Preprocess<br/>FFmpeg + auto-editor"] --> S2["2. Transcribe<br/>Local whisper.cpp"]
        S2 --> S3["3. AI Director<br/>Gemini Structured Outputs + Zod"]
        S3 --> S4["4. Visualize<br/>SVG Generator + Mermaid"]
    end
    S1 -.-> Vid["public/processed.mp4"]
    S2 -.-> Tr["data/transcript.json"]
    S3 -.-> Plan["data/edit-plan.json"]
    S4 -.-> Assets["public/assets/*"]
    Plan --> Studio["Remotion Studio<br/>(Preview & Tweak)"]
    Vid --> Studio
    Assets --> Studio
    Studio --> Render["Final Render<br/>out/YYYY-MM-DD_title.mp4"]
    UI["Local Web UI (bun run ui)"] -.-> Pipeline
```

---

## Prerequisites

- **[Bun](https://bun.sh)** (`bun --version`)
- **FFmpeg & FFprobe** (`sudo apt install ffmpeg` on Debian/Ubuntu, or `brew install ffmpeg` on macOS)
- **Build tools** (`git`, `make`, `g++`) — required once to compile `whisper.cpp` locally on first run
- **[auto-editor](https://auto-editor.com/)** (`pipx install auto-editor` or `pip install auto-editor`)
- **Google Gemini API Key** — get one from [Google AI Studio](https://aistudio.google.com/apikey)

---

## Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/MDPN23/veditor.git
cd veditor
bun install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` and set your `GEMINI_API_KEY`:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
WHISPER_LANGUAGE=auto
AUTO_EDITOR_MARGIN=0.15sec
UI_PORT=3333
```

### 3. Option A — Use the Local Web UI

```bash
bun run ui
```

Open `http://127.0.0.1:3333` in your browser to upload raw clips, configure settings, run the pipeline with live logs, and trigger renders.

### 3. Option B — Use the CLI

```bash
# Drop one or more raw clips into raw/
cp /path/to/clip1.mp4 /path/to/clip2.mov raw/

# Run the full 4-stage automated pipeline
bun run pipeline

# Preview and fine-tune subtitles, visuals, or cuts in Remotion Studio
bun run studio

# Render the final 9:16 MP4 to out/
bun run render
```

---

## CLI Commands & Flags

### Full Pipeline

```bash
bun run pipeline [options]
```

| Flag | Description |
| :--- | :--- |
| `--skip-preprocess` | Reuse existing `public/processed.mp4` |
| `--skip-auto-editor` | Skip silence removal during preprocessing |
| `--skip-transcribe` | Reuse existing `data/transcript.json` |
| `--skip-direct` | Reuse existing `data/edit-plan.json` |
| `--skip-visualize` | Skip SVG & Mermaid asset generation |
| `--force-visualize` | Force regeneration of existing visual assets |
| `--language <code>` | Force Whisper language (e.g. `en`, `id`, `es`; default: `auto`) |

### Individual Stages & Utilities

```bash
bun run ui          # Launch local Web UI at http://127.0.0.1:3333
bun run preprocess  # Concat raw/ clips + auto-editor -> public/processed.mp4
bun run transcribe  # Extract 16kHz WAV + local whisper.cpp -> data/transcript.json
bun run direct      # Run Gemini AI Director -> data/edit-plan.json
bun run visualize   # Generate SVG illustrations & Mermaid PNGs -> public/assets/
bun run studio      # Open Remotion Studio with data/edit-plan.json
bun run render      # Render to out/ (supports --out, --keep-files, --keep-raw)
bun run clean       # Clean intermediate & raw files (supports --dry-run, --keep-raw)
bun run typecheck   # Run TypeScript type checking
```

---

## Non-Destructive Editing (`data/edit-plan.json`)

Every creative decision lives in `data/edit-plan.json` (and is editable live in Remotion Studio's Props panel):

- **`cuts`**: Remove unwanted time ranges without re-encoding or breaking subtitle sync:
  ```json
  [{ "id": "cut-1", "startMs": 4000, "endMs": 6500 }]
  ```
- **`segments`**: Keep specific ranges with optional per-segment `zoom` (`1`–`3`), `offsetX`, and `offsetY` (`-50` to `50`). Leave empty (`[]`) to use the full video.
- **`subtitles`**: Word-level timed segments with `emphasis` (`normal`, `punch`, `callout`), `fontStyle`, `size`, and `highlight` toggles.
- **`popups`**: Timed floating cards (`badge`, `stat`, `callout`, `headline`).
- **`motions`**: Rich animated overlays (`news-card`, `terminal`, `checklist`, `comparison`, `chart`, `flow`, `image`, `diagram`) with configurable `backdrop` (`none`, `dim`, `blur`) and `position` (`top`, `upper`, `center`).

---

## Project Structure

```text
veditor/
├── scripts/
│   ├── pipeline.ts        # 4-stage pipeline orchestrator
│   ├── preprocess.ts      # FFmpeg 9:16 normalization + auto-editor silence removal
│   ├── transcribe.ts      # Local whisper.cpp word-level transcription
│   ├── direct.ts          # Gemini AI Director (Structured Outputs -> EditPlan)
│   ├── visualize.ts       # SVG illustration & Mermaid diagram generator
│   ├── render.ts          # Publish-ready Remotion render + auto-cleanup
│   ├── clean.ts           # Workspace cleanup utility
│   ├── ui-server.ts       # Local Bun HTTP + SSE Control Center server
│   └── ui/index.html      # Local Web UI frontend
├── src/
│   ├── MainComposition.tsx        # 4-layer Remotion 9:16 composition
│   ├── components/
│   │   ├── DynamicSubtitle.tsx    # Word-level kinetic typography renderer
│   │   ├── MotionOverlay.tsx      # 8 animated motion graphic overlay types
│   │   ├── PopupGraphic.tsx       # Timed popup callout cards
│   │   └── ResilientVideo.tsx     # Preview-resilient OffthreadVideo wrapper
│   ├── types/editPlan.ts          # Zod schemas (EditPlanSchema) & defaults
│   └── utils/
│       ├── timeline.ts            # Non-destructive cut/segment frame mapper
│       └── fonts.ts               # Google Fonts loader for subtitle styles
├── raw/                   # Drop raw input clips here (gitignored)
├── data/                  # Generated transcript.json & edit-plan.json (gitignored)
├── public/                # Processed video & generated visual assets (gitignored)
└── out/                   # Final rendered MP4 exports (gitignored)
```

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for details.
