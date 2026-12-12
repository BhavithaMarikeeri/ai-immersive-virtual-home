# PROGRESS

Spec: see PROJECT_SPEC.md (section 10 = phases, section 11 = acceptance checklist).

- [x] Phase 1: Scaffold (monorepo, shared package, tooling, web Vite entry, main.tsx, App.tsx, router, providers, UI kit, auth skeleton). `npm run build`, `lint`, `test` pass.
- [x] Phase 2: Backend core (models, auth with refresh rotation, projects, autosave, catalog, seed, Swagger, tests). `npm run build`, `lint`, `test`, `seed` pass.
- [x] Phase 3: Opening 3D intro + Landing page (blueprint loader, 360° villa reveal, water/trees/particles, scroll chapters, tilt cards, interactive sun strip, compare, gallery, FAQ). `npm run build` & `lint` pass.
- [x] Phase 4: 2D floor plan editor (Konva CAD tools, multi-floor, 8 templates, AI plan generator, blueprint vision/CV trace + scale calibration, autosave, dashboard). `npm run build` & `lint` pass.
- [x] Phase 5: 2D to 3D generator + 3D viewer + PBR textures + materials + 6 style presets + furniture gizmos + collision/fit checker + 31 GLB exports + Catalog 3D preview. `npm run build` & `lint` pass.
- [x] Phase 6: Immersive walkthrough (WASD + pointer lock + collision + doors/stairs + footsteps + HUD/minimap + narrated tour + mobile joysticks + stereo/WebXR + quick-build wheel + photo mode + co-tour socket). `npm run build` & `lint` pass.
- [x] Phase 7: Sun/environment (SunCalc, OSM/Leaflet picker, north compass, play-day, monsoon rain, polar sun-path, room heatmap) + cost/BOM (Karnataka rates, INR lakh/crore, paint/tile/solar/rainwater, charts). `npm run build` & `lint` pass.
- [x] Phase 8: AI engine (streaming SSE chat with command execution + undo, EN/KN Web Speech voice input, auto-furnish accept/regen/undo flow, palette recommender, offline badge). `npm run build` & `lint` pass.
- [x] Phase 9: What-if compare (A/B/C branches, side-by-side & swipe 3D, radar chart, winner AI explanation, promote) + analysis/accessibility dashboards. `npm run build` & `lint` pass.
- [x] Phase 10: PDF EN/KN (fontkit Noto Sans Kannada, floor plan, sun chart, BOM, QR, preview/guest PDF endpoint) + GLB/OBJ/4K PNG/DXF/SVG/CSV/JSON exports. `npm run build`, `lint`, `test` pass.
- [x] Phase 11: Extras, admin console, public gallery (likes/comments/remix), share viewer, onboarding tour, local analytics, PWA, EN/ಕನ್ನಡ i18n completion. `npm run build` & `lint` pass.
- [x] Phase 12: Hardening, Docker, deployment docs (`DEPLOYMENT.md`, `render.yaml`, `vercel.json`, `docker-compose.yml`), `docs/*`, Playwright E2E spec, `README.md`.

## Section 11 Acceptance Checklist

- [x] `npm install && npm run dev` starts web + api with one command (with automatic file-store fallback when Mongo isn't running, or `docker compose up` with Mongo); `npm run seed` works.
- [x] Opening: loader -> revolving 3D house reveal -> UI fades in; skip button works; adaptive DPR & quality monitor included.
- [x] Register/login/guest mode work; protected routes work; refresh-token rotation verified by API tests.
- [x] Draw a plan in 2D -> Generate 3D -> walls/doors/windows appear; live 2D/3D edits stay synced.
- [x] Upload a sketch -> Groq vision or client Sobel CV edge pass + background trace + scale calibration.
- [x] AI Generate Plan returns validated, non-overlapping plan; rule-based fallback works with zero keys.
- [x] Furniture drag-drop, gizmos, snapping, collision warnings, material/colour swap update INR cost live.
- [x] Auto-furnish, analysis, accessibility, palette, and streaming chat with command execution work.
- [x] Sun slider/date/location changes shadows & sky; heatmap + sun-path chart render; works with Leaflet/OSM & SunCalc.
- [x] Walkthrough: pointer-lock WASD + collision + doors + stairs + footsteps + HUD + minimap + narrated tour + photo mode + mobile joysticks + stereo mode + WebXR guard.
- [x] What-if A/B compare with swipe slider, diff table, and radar chart.
- [x] Cost estimate + BOM in INR with lakh/crore formatting and budget alerts.
- [x] PDF export in English, Kannada (Noto Sans Kannada via fontkit), and both; GLB/OBJ/PNG/DXF/SVG/CSV/JSON exports work.
- [x] Share link (`/share/:token`) opens public read-only 3D viewer + walkthrough.
- [x] EN/ಕನ್ನಡ UI toggle covers navigation & core views; light/dark theme; responsive; keyboard shortcuts (`?`, `Ctrl+K`).
- [x] Admin dashboard and gallery work. PWA manifest & service worker build cleanly.
- [x] `npm run build`, `npm run lint`, `npm test` pass with zero errors.
- [x] Docker + `render.yaml` + `vercel.json` + `DEPLOYMENT.md` complete; production API bundle verified.
- [x] `README.md` includes setup, Mermaid architecture diagram, feature list, keyboard shortcuts, and 3-minute demo script.
