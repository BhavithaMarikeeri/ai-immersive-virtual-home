# AI Future Home — System Architecture

## Monorepo Overview

```mermaid
flowchart LR
  Web["apps/web (React 18 + Three.js + Konva + Zustand)"] -->|"REST / SSE / Socket.IO"| Api["apps/api (Express + JWT + PDFKit + Groq)"]
  Web --> Shared["packages/shared (Schemas, Geometry, SunCalc, Cost, Commands)"]
  Api --> Shared
  Api -->|"MONGODB_URI set"| Mongo["MongoDB / Atlas"]
  Api -->|"MONGODB_URI empty"| JsonStore["apps/api/data/store.json"]
  Api -->|"GROQ_API_KEY set"| Groq["Groq Llama 3.3 / Vision"]
  Api -->|"GROQ_API_KEY empty"| Rules["Deterministic Rule Engine"]
```

## Key Subsystems

- **Shared Domain (`packages/shared`)**: Single source of truth for `PlanDocument`, Zod schemas, BSP/grid room generator with T-junction wall derivation, `suncalc` solar engine, Karnataka INR BOM calculator, DXF/SVG/CSV exporters, and EN/KN command parser.
- **Frontend (`apps/web`)**: Lazy-loaded routes, 2D Konva CAD editor with CV edge trace, R3F 3D house builder with procedural PBR textures & GLB support, first-person walkthrough with wall/door/furniture collision & stereo/WebXR, and bilingual EN/ಕನ್ನಡ UI.
- **Backend (`apps/api`)**: Express REST API (`/api/v1`) with JWT access+refresh rotation, Socket.IO co-tour rooms, Swagger (`/api/docs`), and `pdfkit` + `fontkit` Kannada glyph rendering.
