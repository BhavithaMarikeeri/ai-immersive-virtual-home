# AI FUTURE HOME — Complete Project Specification

## 0. ROLE AND WORKING RULES

1. Do not ask questions. Make sensible decisions and note them in `DECISIONS.md`.
2. Work in the phases below, in order. Finish each phase completely (no TODOs, no placeholder functions, no mock data presented as real features) before moving on.
3. Write complete files. Never leave a feature half-wired.
4. After each phase run `npm run build` (and `npm run lint` / type-check). Fix every error before continuing.
5. Do not rewrite working files unnecessarily. Edit surgically.
6. Everything must work **with zero paid keys** (graceful fallbacks, see section 9) and become *better* when keys are provided.
7. Keep a running `PROGRESS.md` with a checkbox list of phases so work can resume if interrupted.

---

## 1. PRODUCT SUMMARY

**AI FUTURE HOME: AI-Powered Immersive Virtual Home Design and Simulation System.**
A web platform where a user draws or uploads a 2D floor plan, it is converted to an editable 3D house, furnished with AI recommendations, analysed for sunlight/space/accessibility/cost, compared in what-if simulations, explored in a **first-person immersive walkthrough (no VR headset needed)**, and exported as an English/Kannada PDF design package.

Existing tools we beat (mention in an About/Compare page): AutoCAD (needs training), Planner 5D/Homestyler (manual drafting, simplistic lighting), SketchUp/3ds Max (heavy, slow), Interior AI/RoomGPT (static 2D, distorted geometry), Revit (compliance-focused, not consumer-friendly).

---

## 2. TECH STACK

**Frontend:** React 18 + TypeScript + Vite, React Router, Zustand, TanStack Query, Tailwind CSS, Framer Motion, GSAP (+ScrollTrigger), `three`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, custom capsule-vs-wall collision, `react-hot-toast`, `recharts`, `lucide-react`, `howler`, `konva` + `react-konva`, `jspdf` / server-side `pdfkit`, `suncalc`, optional `@react-google-maps/api` with Leaflet/OSM fallback.

**Backend:** Node.js + Express + TypeScript, MongoDB + Mongoose (with local JSON/in-memory store fallback when Mongo URI is absent), JWT auth (access + refresh in httpOnly cookies), bcrypt, zod validation, helmet, cors, express-rate-limit, compression, morgan, multer, `groq-sdk`, `pdfkit` + `fontkit`, `sharp`, `swagger-ui-express`.

**AI:** Groq API (`llama-3.3-70b-versatile`; vision for sketch/blueprint parsing). Always request JSON-mode structured output validated by zod, with retries and a deterministic rule-based fallback if the API fails or no key exists.

**3D assets:** GLB models (glTF 2.0) + procedural furniture library in code built from Three.js primitives with PBR materials, supporting optional `.glb` from `/public/models/` + `scripts/generate-glb.ts` using `GLTFExporter`.

**Deployment targets:** Frontend -> Vercel. Backend -> Render (or Railway). DB -> MongoDB Atlas. Dockerfiles, `vercel.json`, `render.yaml`, `.env.example` files, and `DEPLOYMENT.md`.

---

## 3. REPO STRUCTURE (monorepo)

- `apps/web` — Vite React app
- `apps/api` — Express API
- `packages/shared` — shared TS types + zod schemas + geometry/cost/sun/command utils
- `docs/` — `ARCHITECTURE.md`, `API.md`, `DB_SCHEMA.md`
- `docker-compose.yml`, `render.yaml`, `vercel.json`, `README.md`, `DEPLOYMENT.md`, `DECISIONS.md`, `PROGRESS.md`

---

## 4. EXPERIENCE DESIGN

Dark glassmorphism + warm gold/amber accent (`#E8B86D`) + electric-teal secondary (`#2EE6D6`). Deep navy/charcoal base (`#070B14`), glass panels, subtle film grain, smooth 60fps animations. Fonts: Space Grotesk, Inter, Noto Sans Kannada. Full light/dark theme. Custom cursor on landing page, Lenis smooth scroll, togglable sound design (muted by default).

### 4.1 OPENING SEQUENCE
1. Fullscreen black -> animated cinematic loader (progress bar tied to real asset loading via drei `useProgress`), blueprint-line drawing of a house, rotating tips.
2. 3D HOME REVEALS AND REVOLVES: modern two-storey villa on floating circular terrain island in drifting clouds/skybox, golden-hour lighting, camera orbits 360° while dollying in (~8-10 s), windows glow warm, soft bloom, dust motes/fireflies, swaying trees, pond with water shader, day->dusk shift.
3. Continuously revolves behind hero UI (logo, headline "Design Your Dream Home. Walk Into It.", CTAs [Start Designing] and [Take a Virtual Tour], Skip intro remembered via sessionStorage).
4. Mouse parallax + scroll-driven camera chapters (GSAP ScrollTrigger + R3F).
5. 60 FPS target: `<AdaptiveDpr>`, `<PerformanceMonitor>`, lazy chunks, DPR cap, Reduce motion / Low graphics toggle, `prefers-reduced-motion`.

### 4.2 LANDING PAGE SECTIONS
How it works (4 steps) · Feature showcase (6 3D tilt cards) · Interactive demo strip (mini 3D room + sun-time slider) · Compare vs existing tools table · Tech stack marquee · Gallery of sample homes · FAQ · Footer · EN/ಕನ್ನಡ toggle in navbar.

### 4.3 ALL OTHER PAGES
Animated page transitions, skeleton loaders, empty states, toasts, keyboard shortcuts overlay (`?`), responsive (mobile -> 4K), WCAG AA accessible.

---

## 5. FEATURES

### 5.1 Authentication & Accounts
Register/login/logout, JWT access+refresh rotation, password strength meter, forgot/reset (console log if no SMTP), roles (`user`, `designer`, `admin`), protected routes, guest mode (localStorage + migrate on signup), profile + preferences (lang/theme/units).

### 5.2 Projects Dashboard
Grid/list with thumbnails, search, sort, filter, duplicate, rename, delete (with undo), tags, favourite, version history (restore), share link (`/share/:token`), export/import JSON, autosave indicator.

### 5.3 2D Floor Plan Editor (Konva)
Grid canvas, snap-to-grid/angles, pan/zoom, rulers, live dimensions, unlimited undo/redo, multi-select, copy/paste, shortcuts. Tools: Wall, Room, Door, Window, Stairs, Column, Dimension, Text label, Eraser, Furniture drop. Room types with colour coding and auto-computed area. Multi-floor tabs. Blueprint/sketch upload -> AI vision parse or client CV edge/line + background trace + scale calibration. 8+ templates. AI Generate Plan (Groq + rule-based fallback).

### 5.4 2D -> 3D House Generation (< 5 s)
Extruded walls with door/window openings, floor slabs per room with materials, ceilings, skirting, stairs, roof (flat/gable/hip), balcony railings, exterior plot/compound/gate/trees/driveway. Live two-way sync. Cut-away height slider, floor isolation, exploded-floors, top/iso presets, 3D measurement tool.

### 5.5 Furniture & Materials
Catalog (>= 60 items), search/filter/sort, favourites. Drag & drop into 2D or 3D, transform gizmo (move/rotate/scale + snap), wall/floor snapping, collision warnings, delete/duplicate/lock/group. Material swapping (paint swatches, floor textures, procedural PBR textures). Live BOM & cost updates. 6 style presets.

### 5.6 AI Design Engine
1. Auto-furnish (animated placement, Accept/Regenerate/Undo).
2. Palette & style recommender.
3. Design analysis (space %, circulation, clearances, natural light, ventilation, vastu, privacy, Apply fix).
4. Accessibility evaluation (door >= 80cm, turning radius 150cm, ramp/bathroom clearances).
5. AI Design Chat assistant (streaming SSE, tool-call execution, Web Speech API EN/KN voice input).
6. Caching + rule-based fallback + "Offline AI mode" badge.

### 5.7 Sunlight & Environment Simulation
`suncalc` sun position from lat/lng/date/time (default Bengaluru 12.97, 77.59). Leaflet/OSM fallback + manual lat/lng + north-orientation compass. Timeline + date/season slider + play day. Sky/exposure/shadows/auto interior lamps at dusk. Per-room sunlight hours heatmap + summer/winter comparison + sun-path diagram + shading advice. Artificial lights editor + night mode.

### 5.8 Immersive Walkthrough
First-person Pointer Lock WASD/arrows, Shift run, Ctrl/C crouch, Space hop, E interact, F flashlight, Tab minimap, M map, Esc menu, scroll FOV. Mobile dual virtual joysticks + gyroscope option + tap-to-interact. Collision with walls/furniture/closed doors, stair climbing, head-bob, material-based footsteps. Interactive doors, windows, light switches, curtains, TV screens, fans, tap particles, diya/fireplace flicker. Real-time lighting/shadows/AO/bloom/floor reflections/ACES tone-mapping. Live build wheel (`B`) + raycast highlight/cost HUD. Guided narrated AI tour (EN/KN `speechSynthesis`). HUD (compass, minimap, room name+area, time, cost, FPS, crosshair, prompts). Photo mode (`P`) + PNG + 360° panorama export. Fullscreen cinematic, stereoscopic cardboard split-screen, WebXR button when supported. Multiplayer-lite tour room via socket.io.

### 5.9 What-If Simulation / Compare
Scenario branches (A/B/C), side-by-side & swipe-slider 3D comparison, diff of cost/space/light/accessibility in radar chart + table, pick winner with AI explanation, promote scenario to main.

### 5.10 Cost Estimation & Bill of Materials
Construction cost (built-up area x Karnataka/Bengaluru region rate) + itemised breakdown + contingency + GST. Interior BOM (furniture + paint litres + tile counts incl. wastage). Budget tracker + over-budget alerts + AI save tips. Charts + INR lakh/crore formatting.

### 5.11 Reports & Export
PDF in English, Kannada (embedded Noto Sans Kannada via fontkit), and Both: cover, floor plan, 3D views, schedules, BOM, cost, sunlight report + chart, accessibility, AI suggestions, what-if, QR code. Exports: PNG/JPG (up to 4K), GLB/OBJ, DXF/SVG, JSON, CSV BOM. EN/KN UI via i18next.

### 5.12 Extra Pro Features
Vastu checker, solar panel estimator, rainwater harvesting estimate, noise/privacy zoning, build sequence time-lapse, monsoon rain/wet weather, furniture fitting checker, saved camera viewpoints, public gallery with likes/remix, admin dashboard, PWA, onboarding tour, command palette (`Ctrl+K`), local analytics events, error boundary.

---

## 6. DATA MODEL & 7. API & 8. SECURITY & 9. KEYS & FALLBACKS

- Models: User, Project, FloorPlan, Room, Furniture, CatalogItem, Simulation, DesignAnalysis, Recommendation, Comment/Like/Share, AuditLog, RefreshToken.
- REST `/api/v1/*` + Swagger `/api/docs` + `/api/health`.
- Works with empty `.env` (rule-based AI, OSM/Leaflet + suncalc, local JSON store or Mongo, console reset links).

---

## 10. BUILD PHASES

1. **Scaffold**: monorepo, tooling, shared package, design tokens, UI kit, router, auth skeleton, Mongo connection, health route.
2. **Backend core**: models, auth, projects, catalog, seed, Swagger, tests.
3. **Opening 3D intro + Landing page** (section 4.1-4.2).
4. **2D editor** (5.3) with templates and autosave.
5. **2D->3D generator + 3D viewer + materials + furniture** (5.4, 5.5).
6. **Immersive walkthrough** (5.8) incl. mobile controls and tour mode.
7. **Sun/environment** (5.7) and **cost/BOM** (5.10).
8. **AI engine** (5.6) with fallbacks + chat + voice.
9. **What-if compare** (5.9), **analysis/accessibility** dashboards.
10. **PDF EN/KN + exports** (5.11).
11. **Extras** (5.12), admin, gallery, PWA, i18n completion.
12. **Hardening**: perf pass, a11y pass, responsive pass, tests, Docker, deployment files, docs, final README.

---

## 11. ACCEPTANCE CHECKLIST

- [ ] `npm install && npm run dev` starts web + api + (docker) mongo with one command; `npm run seed` works.
- [ ] Opening: loader -> revolving 3D house reveal -> UI fades in; skip button works; runs >= 60 FPS desktop.
- [ ] Register/login/guest mode work; protected routes work; refresh-token rotation works.
- [ ] Draw a plan from scratch in 2D -> click Generate 3D -> correct walls/doors/windows appear in < 5 s; editing in 2D updates 3D.
- [ ] Upload a sketch -> AI/CV parse -> editable plan.
- [ ] AI Generate Plan returns a valid, non-overlapping plan; fallback works with no key.
- [ ] Furniture drag-drop, gizmos, snapping, collision warnings, material/colour swap all work and update cost instantly.
- [ ] Auto-furnish, analysis, accessibility, palette, and chat (incl. command execution) work.
- [ ] Sun slider/date/location changes shadows & sky; heatmap + sun-path chart render; works without Maps key.
- [ ] Walkthrough: pointer-lock WASD + collision + doors + stairs + footsteps + HUD + minimap + guided narrated tour + photo mode + mobile joystick + stereo/cardboard mode + WebXR button (only when supported).
- [ ] What-if A/B compare with diff and radar chart.
- [ ] Cost estimate + BOM in INR with lakh/crore formatting; budget alerts.
- [ ] PDF export in English, Kannada (glyphs correct), and both; GLB/PNG/DXF/CSV/JSON exports work.
- [ ] Share link opens a public read-only viewer + walkthrough.
- [ ] EN/ಕನ್ನಡ UI toggle covers all strings; light/dark theme; responsive; keyboard accessible.
- [ ] Admin dashboard and gallery work. PWA installs.
- [ ] `npm run build`, `lint`, `test` all pass with zero errors; no console errors in browser on any page.
- [ ] Docker + `render.yaml` + `vercel.json` + `DEPLOYMENT.md` complete; production env vars documented; app boots in production mode.
- [ ] README includes setup, architecture diagram (mermaid), feature list, keyboard shortcuts, and a 3-minute demo script.
