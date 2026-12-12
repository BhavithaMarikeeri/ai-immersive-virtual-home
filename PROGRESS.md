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
- [x] Phase 10: PDF EN/KN (fontkit Noto Sans Kannada, floor plan, sun chart, BOM, QR) + GLB/OBJ/4K PNG/DXF/SVG/CSV/JSON exports. `npm run build`, `lint`, `test` pass.
- [x] Phase 11: Extras, admin console, public gallery (likes/comments/remix), share viewer, onboarding tour, local analytics, PWA, EN/ಕನ್ನಡ i18n completion. `npm run build` & `lint` pass.
- [~] Phase 12: Hardening, Docker, deployment docs, Playwright E2E, README & acceptance checklist

## Current state notes
- apps/web/src currently has only i18n/, lib/, styles/, three/.
- Known build errors earlier: packages/shared (commands.ts assemblePlan missing `name` arg; planBuild.ts unused CATALOG import).
