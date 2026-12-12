# API Reference (`/api/v1`)

Interactive Swagger UI is served at `/api/docs` and health check at `/api/health`.

## Auth
- `POST /api/v1/auth/register` — create account & issue cookies + tokens
- `POST /api/v1/auth/login` — verify credentials (5-attempt lockout protection)
- `POST /api/v1/auth/refresh` — rotate refresh token (revokes prior token)
- `POST /api/v1/auth/logout` — revoke refresh token & clear cookies
- `GET / PATCH /api/v1/auth/me` — read or update user profile & preferences
- `POST /api/v1/auth/forgot` & `/auth/reset` — token-based password reset (logged to API console without SMTP)

## Projects & Sharing
- `GET / POST /api/v1/projects`
- `GET / PATCH / DELETE /api/v1/projects/:id`
- `PUT /api/v1/projects/:id/autosave` — batch autosave plan + thumbnail
- `GET / PUT /api/v1/projects/:id/rooms` & `/rooms/batch`
- `POST /api/v1/projects/:id/duplicate` & `/restore`
- `GET /api/v1/share/:token` — public read-only project payload

## Catalog, Templates, AI & Simulations
- `GET /api/v1/templates` — 8 starter plans
- `GET /api/v1/catalog` & `/catalog/:sku` — ETag-cached furniture catalog
- `GET /api/v1/rates` — regional construction cost rates
- `POST /api/v1/ai/generate-plan`, `/furnish`, `/analyse`, `/palette`, `/accessibility`, `/parse-blueprint`, `/chat` (SSE)
- `POST /api/v1/simulations/sun`, `/cost`, `/whatif`
- `POST /api/v1/reports/:projectId/pdf?lang=en|kn|both` & `/reports/preview/pdf`
- `GET / POST /api/v1/gallery`, `/:id/like`, `/:id/comments`, `/:id/remix`
- `GET / POST / PATCH / DELETE /api/v1/admin/*` — admin-only stats, users, catalog & rate CRUD
