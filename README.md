# Cosmic Love · Moon & Galaxy of 117 Languages

**Live Site:** [https://cosmic-love-navy.vercel.app](https://cosmic-love-navy.vercel.app)

An interactive 3D WebGL experience built with **Three.js**, **custom GLSL shaders**, and **Vite**. It weaves **"I love you"** in **117 world languages** into **23,400** individually oriented 3D text quads forming a luminous crescent moon floating in front of a spinning, multi-colored four-arm spiral galaxy.

---

## Table of Contents

- [Features](#features)
- [What It Contains (Project Structure)](#what-it-contains-project-structure)
- [How It Is Made (Architecture & Workflow)](#how-it-is-made-architecture--workflow)
- [Cinematic Timeline & Interactive Modes](#cinematic-timeline--interactive-modes)
- [How to Use It](#how-to-use-it)
- [Scripts & Video/Still Rendering](#scripts--videostill-rendering)
- [URL Modes](#url-modes)
- [Customization](#customization)
- [Deployment](#deployment)
- [License](#license)

---

## Features

- **23,400 Instanced 3D Phrases:** Every single word in both the crescent moon (`5,400` instances) and the spiral galaxy (`18,000` instances) is an independently oriented 3D quad sampled from a dynamically packed `4096×4096` glyph atlas.
- **117 Authentic Languages & Scripts:** Includes Latin, Cyrillic, Devanagari, Bengali, Tamil, Telugu, Malayalam, Kannada, Odia, Gurmukhi, Gujarati, Sinhala, CJK (Simplified, Traditional, Cantonese, Japanese, Korean), Thai, Khmer, Lao, Burmese, Georgian, Armenian, Ethiopic, Greek, and right-to-left (RTL) scripts (Arabic, Urdu, Persian, Hebrew, Pashto, Sindhi, Uyghur, Sorani Kurdish, Yiddish).
- **Custom GPU Shaders & Post-Processing:** Vertex and fragment shaders handle quaternion slerp interpolation, swirling stardust gather, lunar breathing pulses, galaxy arm wave motion, Fresnel rim glow, and `UnrealBloomPass` with ACES Filmic tone mapping.
- **35-Second Choreographed Intro + Free Explore Mode:** Smooth Catmull-Rom camera fly-through followed by full 3D orbit/pan/zoom exploration, live language search, and 3D ray-picked phrase spotlighting.
- **Headless Reel & Still Exporter:** Built-in Puppeteer + FFmpeg pipeline (`render.mjs`) for exporting `1080×1920` MP4 reels and PNG still frames.

---

## What It Contains (Project Structure)

```text
Cosmic Love/
├── index.html                           # App shell, Google Fonts (Noto scripts), HUD, search bar, controls, log terminal
├── package.json                         # Dependencies (three, @fontsource/space-grotesk, vite, puppeteer-core) & npm scripts
├── tsconfig.json                        # TypeScript compiler configuration (ES2022 / Bundler / strict)
├── vercel.json                          # Vercel deployment config (Vite build -> dist/, SPA rewrite)
├── render.mjs                           # Headless Chrome/Edge + FFmpeg renderer for MP4 video & PNG stills
├── LICENSE                              # MIT License (Copyright (c) 2026 arupb4531)
├── .gitignore                           # Ignores node_modules/, dist/, out/, .vercel/, .claude/
└── src/
    ├── main.js                          # Three.js scene, EffectComposer bloom, camera/explore loop, ray picking, search & shortcuts
    ├── ui.js                            # HUD updater (phrase/language counters, phase chips, progress bar, spotlight card, build log)
    ├── style.css                        # Dark cosmic glassmorphic styling, responsive layout, render/reel modes
    └── cosmic/
        ├── data/
        │   └── languages.ts             # 117 LanguageEntry items (id, name, phrase, fontFamily, rtl)
        └── graphics/
            ├── textAtlas.ts             # Preloads fonts and packs all 117 phrases into a 4096×4096 CanvasTexture atlas
            ├── cosmicGeometry.ts        # Procedural 3D crescent moon & 4-arm spiral galaxy instanced attribute generator
            ├── cosmicShaders.ts         # GLSL vertex & fragment shaders (quaternions, gather/unfold, glow, double-sided UV)
            └── timeline.ts              # 24s cosmic curve & Catmull-Rom camera keyframes + timeline snapshot evaluator
```

### Instance Breakdown (`23,400` Total)

| Cosmic Structure | Sub-region | Instances | Details |
| :--- | :--- | ---: | :--- |
| **Crescent Moon** (`5,400`) | Outer & inner rim | `720` | Defines crisp outer sunlit limb and concave crescent edge |
| | Front hemisphere | `3,480` | Area-uniform CDF distribution across the crescent face |
| | Back hemisphere | `1,200` | Cooler twilight moonlight on the reverse side |
| **Spiral Galaxy** (`18,000`) | Galactic core bulge | `3,400` | Warm white/gold/coral central core behind the moon |
| | 4 Logarithmic spiral arms | `12,200` | Multi-color palette (gold, coral, magenta, violet, cyan, sapphire, teal, lavender) + bright knots |
| | Outer halo & stars | `2,400` | Wide spherical stardust & constellation surround |

---

## How It Is Made (Architecture & Workflow)

```mermaid
flowchart TD
    A["1. Load Fonts & Languages (117 entries)"] --> B["2. Pack 4096x4096 Glyph Atlas (textAtlas.ts)"]
    B --> C["3. Build Instanced Geometry Buffers (cosmicGeometry.ts)"]
    C --> D["4. Upload 23,400 Instances to GPU (InstancedBufferGeometry)"]
    D --> E["5. Custom GLSL Vertex & Fragment Shaders (cosmicShaders.ts)"]
    E --> F["6. Post-Processing: RenderPass -> UnrealBloomPass -> OutputPass"]
    F --> G{"7. Runtime Mode"}
    G -- "Intro (0 - 35s)" --> H["Timeline Curve + 5 Spotlight Languages (timeline.ts / main.js)"]
    G -- "Explore (35s+ or Skip)" --> I["OrbitControls + 3D Ray Picking + Language Search"]
    G -- "?render (render.mjs)" --> J["Deterministic window.renderAt(t) -> FFmpeg MP4 / PNG Stills"]
```

### Step-by-Step Technical Pipeline

1. **Font Loading & Atlas Packing (`src/cosmic/graphics/textAtlas.ts`)**
   - `ensureFontsLoaded()` requests each script's font via `document.fonts.load` (with a `4500 ms` fallback timeout) for Google Fonts Noto script families plus `Cormorant Garamond`, `JetBrains Mono`, and `@fontsource/space-grotesk`.
   - `createLanguageTextAtlas()` measures every phrase, draws all 117 phrases onto a single `4096×4096` (clamped by `renderer.capabilities.maxTextureSize`) HTML5 2D canvas, handles `rtl` text direction, and computes normalized `uvRect` bounds and physical `aspect` ratios for each quad.

2. **Procedural 3D Geometry (`src/cosmic/graphics/cosmicGeometry.ts`)**
   - Uses a deterministic PRNG (`createRng(20261217)`) so every run produces the exact same universe.
   - **Crescent Moon:** Defined analytically by intersecting a sphere of radius `1.66` with an offset cut (`MOON_CUT_OFFSET = 1.46`, `MOON_CUT_RADIUS = 1.54`). An area-proportional cumulative distribution function (`yCdf`) ensures even phrase density from cusp to cusp, with tangent/normal frames keeping words cleanly readable along the curved dome.
   - **Galaxy:** Combines an exponential-height core bulge, four logarithmic spiral arms (`wind = 2.45 * log(1 + r * 0.78)`), and a wide stardust halo.
   - Each instance stores 3 animation states: deep-space `scatterPos`, compact `stage1Pos`/`stage1Rot`, and `finalPos`/`finalRot`, plus `gatherDelay` and `unfoldDelay`.

3. **GPU Shader Animation (`src/cosmic/graphics/cosmicShaders.ts`)**
   - **Vertex Shader:** Computes per-instance quintic gather/unfold easing (`uMoonGather`, `uGalaxyGather`, `uGalaxyUnfold`), rotates scattered particles in a cosmic swirl, performs quaternion `slerpQuat()` for orientation, adds subtle lunar breathing (`isMoon`) and spiral arm wave oscillations, and scales each unit quad by its phrase `aspect`.
   - **Fragment Shader:** Mirrors UVs on back-facing quads (`gl_FrontFacing ? vUv : vUvFlip`) so phrases stay readable from behind, applies lunar limb shine + Fresnel edge glow, boosts brightness during close-up flybys (`uMacroDim`), and discards low-alpha fragments cleanly.

4. **Scene & Post-Processing (`src/main.js`)**
   - Sets up a `PerspectiveCamera` (`42°` base FOV with automatic aspect-ratio compensation on narrow/portrait viewports) and `ACESFilmicToneMapping`.
   - Runs `EffectComposer` with `RenderPass`, `UnrealBloomPass` (strength `0.28`, radius `0.5`, threshold `0.68`), and `OutputPass`.
   - Animates continuous living motion (`updateCosmicMotion`): the moon gently levitates and sways in front (`z ≈ 2.35`) while the tilted galaxy disk continuously rotates behind it (`z ≈ -4.6`).

5. **3D Ray Picking & Moving-Target Tracking (`src/main.js`)**
   - Clicking or tapping anywhere on the canvas runs `pickCosmicWord()`, transforming the camera ray into the local space of `moonGroup` and `galaxySpinGroup` across all `23,400` instances (culling back-facing moon words).
   - Selecting a word or searching a language creates/activates a crisp high-resolution `phraseTexture` spotlight overlay (`createSpotForInstance`) and locks the camera onto the moving instance using frame-to-frame `focusDelta`.

---

## Cinematic Timeline & Interactive Modes

The intro spans **`35.0` seconds** (`DURATION = 35.0` in `src/main.js`), after which it transitions automatically into **Explore Mode**:

| Time | Phase Chip | What Happens |
| :--- | :--- | :--- |
| `0.0s – 3.4s` | `moon` | Stardust gathers into the glowing 3D crescent moon (`5,400` words). |
| `3.4s – 6.0s` | `core` | Galactic core ignites behind the moon (`evaluateTimeline`). |
| `6.0s – 20.0s` | `galaxy` | Four multi-colored spiral arms unfurl as the camera sweeps past the moon's horn into the galaxy and back to hero framing. |
| `20.2s – 29.7s` | `read` | Spotlight camera visits 5 featured phrases (`Tamil`, `Hindi`, `Korean`, `Arabic`, `French`) across the moon and galaxy arms. |
| `29.7s – 35.0s` | `love` | Hero reveal with the spinning galaxy, shining crescent moon, and closing quote. |
| `35.0s+` | Explore | Interactive `OrbitControls`, clickable 3D phrases, and live 117-language search. |

---

## How to Use It

### Prerequisites

- **Node.js** (v18+ recommended) and **npm**
- *(Optional, only for video/still export)* **Google Chrome** or **Microsoft Edge**, plus **FFmpeg** available on your `PATH`

### 1. Install Dependencies

```bash
npm install
```

### 2. Start Development Server

```bash
npm run dev
```

Open the local URL shown in the terminal (default: `http://localhost:5173`).

### 3. Interactive Controls

#### On-Screen Controls
- **`skip intro ⏭`** — Jump straight from the cinematic intro into interactive Explore Mode.
- **`overview`** — Reset camera back to the iconic hero framing showing both moon and galaxy.
- **`↺ replay`** — Restart the 35-second cosmic intro from `00:00`.
- **`⤢ fullscreen`** — Toggle fullscreen mode (automatically hidden if fullscreen is unsupported).

#### Mouse & Touch
- **Click / Tap any phrase** in the moon or galaxy to fly up close, highlight it, and view its language name and native script.
- **Drag** to orbit around the moon and galaxy.
- **Scroll / Pinch** to zoom in and out (scrolling closely past the moon automatically advances the orbit target deep into the galaxy core and arms).
- **Right-drag / Two-finger drag** to pan across space.

#### Search Bar & Keyboard Shortcuts
- **Search box:** Type any language name (e.g. `tamil`, `french`, `korean`) or native phrase (e.g. `사랑해`)—accent-insensitive matching via Unicode NFD folding. Use `↑` / `↓` and `Enter` to fly to a match, or `✕` / `Esc` to clear.
- **`Space`** — Replay the intro animation.
- **`F`** — Toggle fullscreen.
- **`Esc`** — Clear active spotlight and return to overview.
- **`/`** *(or any letter key while in Explore Mode)* — Focus the language search box.

---

## Scripts & Video/Still Rendering

Defined in [package.json](package.json):

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts Vite dev server on port `5173`. |
| `npm run build` | Builds the optimized production bundle into `dist/`. |
| `npm run preview` | Serves the production `dist/` build locally. |
| `npm run render` | Runs `node render.mjs` to render a `1080×1920` (720×1280 @ `1.5×` DPR), `30 fps` H.264 MP4 (`out/cosmic-love-117-languages.mp4`). |
| `npm run stills` | Runs `node render.mjs --stills 2,7,14,22,28,34` to export PNG snapshots at those timestamps into `out/`. |

---

## URL Modes

You can append query parameters when opening the app:

- `http://localhost:5173/` — Full-screen responsive web experience (`body.full`).
- `http://localhost:5173/?reel` — Scaled `720×1280` vertical reel preview framing.
- `http://localhost:5173/?render` — Headless deterministic render mode (`body.render`, exposes `window.renderAt(t)` and `window.DURATION`).

---

## Customization

- **Title & Dedication Subtitle:** Edit `.brand-title` and `.brand-sub` in [index.html](index.html).
- **Languages & Phrases:** Add, edit, or reorder entries in `LANGUAGES` inside [src/cosmic/data/languages.ts](src/cosmic/data/languages.ts) (include `rtl: true` for right-to-left scripts and matching Google Fonts links in [index.html](index.html)).
- **Spotlight Languages:** Update `SPOT_LANGS` at the top of [src/main.js](src/main.js).
- **Colors, Instance Counts & Geometry:** Adjust palette constants (`C_MOON_*`, `C_GAL_*`), instance counts (`MOON_INSTANCES`, `CORE_INSTANCES`, `ARM_INSTANCES`, `HALO_INSTANCES`), or moon dimensions in [src/cosmic/graphics/cosmicGeometry.ts](src/cosmic/graphics/cosmicGeometry.ts).
- **Camera Path:** Modify `CAMERA_KEYFRAMES` in [src/cosmic/graphics/timeline.ts](src/cosmic/graphics/timeline.ts).

---

## Deployment

This project includes [vercel.json](vercel.json) configured for **Vercel**:
- **Framework:** `vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Rewrites:** Routes all paths to `/index.html`

You can also deploy `dist/` to any static host (GitHub Pages, Netlify, Cloudflare Pages) after running `npm run build`.

---

## License

This project is licensed under the **MIT License** — see [LICENSE](LICENSE) for details.
