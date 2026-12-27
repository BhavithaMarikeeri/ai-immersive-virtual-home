# AI Future Home

**Design your dream home. Walk into it.**

AI Future Home is an AI-powered immersive virtual home design, sunlight simulation, INR cost-estimation, and browser-based first-person walkthrough platform — running completely without paid API keys via deterministic fallbacks and upgrading with Groq AI when configured.

## Key Features
- **Cinematic 3D Opening & Scroll Showcase**: Self-drawing blueprint loader, revolving floating villa island with water shader, swaying trees, golden-hour → dusk lighting, and live interactive sun strip.
- **2D Floor Plan CAD Studio (Konva)**: Snap-to-grid, orthogonal lock, multi-floor tabs, 8 ready templates, AI Plan Generator, blueprint/sketch upload with Groq Vision or client Sobel CV edge tracing + scale calibration, and autosave.
- **2D → 3D House Generation & Materials**: Extruded walls with door/window cut-outs, procedural PBR wood/marble/tile textures, 6 one-click style presets, furniture transform gizmos, collision warnings, fit checker, and 31 procedural GLB models.
- **Immersive Walkthrough ("VR Without a Headset")**: Pointer-lock WASD, run/crouch/hop, wall & furniture collision, interactive doors & room lights, stair climbing, footsteps, minimap, guided EN/ಕನ್ನಡ narrated tour, quick-build wheel (`B`), photo mode (`P`), dual touch joysticks, cardboard stereo mode, WebXR, and Socket.IO co-tour rooms.
- **Sunlight, Cost BOM & What-If Compare**: Local `suncalc` solar study + Leaflet/OSM picker + north compass, Karnataka INR lakh/crore BOM + solar/rainwater estimates, A/B/C scenario compare with swipe slider and radar chart.
- **Bilingual EN / ಕನ್ನಡ & Export Hub**: Full EN/KN UI (`i18next`), `pdfkit` + `fontkit` embedded Noto Sans Kannada PDF design packages with QR share link, 4K PNG, GLB, OBJ, DXF, SVG, CSV, and JSON exports.

## Architecture

```mermaid
flowchart LR
  Web["apps/web (React 18 + R3F + Konva)"] -->|"REST / SSE / Socket.IO"| Api["apps/api (Express + JWT + PDFKit)"]
  Web --> Shared["packages/shared (Geometry + Sun + Cost + Schemas)"]
  Api --> Shared
  Api --> DB["MongoDB / Local JSON Store"]
  Api --> AI["Groq AI / Deterministic Fallback"]
```

## Quick Start (Local Development)

```bash
npm install
npm run seed
npm run dev
```

- Web: `http://localhost:5173`
- API & Swagger: `http://localhost:8000/api/docs`
- Demo credentials: `demo@aifuture.home` / `Demo@12345` · Admin: `admin@aifuture.home` / `Admin@12345` (or click **Continue as guest**).

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `?` | Open Keyboard Shortcuts overlay |
| `Ctrl + K` | Open Command Palette |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo in 2D & 3D |
| `W A S D` / Arrows | Walk in first-person walkthrough |
| `Shift` / `C` / `Space` | Run / Crouch / Hop |
| `E` / `F` / `L` | Open door / Flashlight / Room lights |
| `B` / `P` / `Tab` | Live quick-build wheel / Photo mode / Minimap |

## Screenshots

- **3D Opening & Landing Hero** (`/`)
- **2D Floor Plan Studio** (`/editor`)
- **3D Material & Furniture Studio** (`/viewer`)
- **First-Person Walkthrough HUD** (`/walkthrough`)
- **Sunlight Heatmap & INR BOM** (`/analysis`)

## 3-Minute Viva / Demo Script

1. **0:00–0:35 (Opening & Landing)**: Open `/` to show the self-drawing blueprint loader and revolving 3D villa reveal. Scroll to show the interactive sun strip and toggle EN/ಕನ್ನಡ in the navbar.
2. **0:35–1:15 (2D Plan & AI)**: Click **Start designing** (`/editor`), open **Templates** or **AI Plan**, generate a Vastu 2BHK, draw a room or drop a sofa, and show live autosave.
3. **1:15–1:55 (3D Studio & Materials)**: Click **Generate 3D** (`/viewer`), test the cut-away height slider, swap a 1-click style preset (`Luxury` / `Traditional`), move a sofa with the transform gizmo, and watch the INR BOM ticker update.
4. **1:55–2:35 (Immersive Walkthrough)**: Click **Walk Inside** (`/walkthrough`), walk through doors (`E`), press `B` to change wall paint live from inside the room, toggle **Guided Tour** for EN/KN narration, and show Minimap + Touch/Stereo modes.
5. **2:35–3:00 (Sun, Compare & Kannada PDF)**: Open **Analyse** (`/analysis`) to play the sun slider and inspect INR costs, preview **What-If Compare** (`/compare`), then visit **Reports** (`/reports`) and export the bilingual **EN + ಕನ್ನಡ PDF** + **GLB/DXF**.
deployed link:https://ai-immersive-virtual-home.vercel.app?utm_source=chatgpt.com
deployed link:https://ai-immersive-virtual-home.vercel.app
