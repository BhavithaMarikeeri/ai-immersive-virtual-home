# Architectural & Implementation Decisions

1. **Persistence Fallback (`apps/api/src/db.ts`)**: Keep the dual-mode `Store` supporting Mongoose/MongoDB when `MONGODB_URI` is provided and local file-backed / in-memory JSON store (`apps/api/data/`) when `MONGODB_URI` is absent, so `npm run dev` and tests work out of the box without requiring Docker or external DB setup, while Docker Compose + Atlas MongoDB work seamlessly in production.
2. **Walkthrough Collision**: Use deterministic custom capsule/circle-vs-wall & furniture AABB/OBB collision + stair elevation interpolation in TypeScript rather than `@react-three/rapier` WASM runtime overhead, avoiding WASM bundle issues and keeping 60 FPS reliable.
3. **Maps & Location Picker**: Use Leaflet + OpenStreetMap tiles (plus manual lat/lng inputs and rotatable north-orientation compass) by default when `VITE_GOOGLE_MAPS_KEY` is absent; sun calculations run locally via `suncalc`.
4. **AI Fallback**: Use Groq (`llama-3.3-70b-versatile`) when `GROQ_API_KEY` is configured and fall back seamlessly to deterministic rule-based generators/analyzers with an `"Offline AI mode"` indicator when no key is set.
5. **State & Data**: Use Zustand for editor/scene/auth/UI preferences state (`apps/web/src/store/`) paired with TanStack Query for API caching and mutations.
6. **3D Furniture & Procedural Assets**: Render procedural Three.js PBR furniture meshes (`apps/web/src/three/furniture.ts`) with optional `glbUrl` override from `/public/models/`, backed by `scripts/generate-glb.ts` to export GLB files.
