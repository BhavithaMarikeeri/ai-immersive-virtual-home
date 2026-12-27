import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import swaggerUi from 'swagger-ui-express';
import {
  CATALOG,
  COST_RATES,
  analysePlan,
  analyseSun,
  catalogBySku,
  estimateCost,
  filterCatalog,
  forgotSchema,
  generateInputSchema,
  listTemplates,
  loginSchema,
  polygonArea,
  planDocumentSchema,
  prefsSchema,
  projectPatchSchema,
  registerSchema,
  resetSchema,
  aiRectSchema,
  type CatalogItem,
  type PlanDocument,
  type ProjectRecord,
  type RateRow,
  type Role,
  type UserPublic,
} from '@aih/shared';
import { config, resolveFromApi } from './config';
import { store, type Store } from './db';
import { HttpError, errorHandler, requestId } from './http';
import { clearAuthCookies, hashPassword, randomToken, readToken, setAuthCookies, sha256, signAccess, signRefresh, verifyPassword } from './auth';
import { aiAccessibility, aiAnalyse, aiChat, aiFurnish, aiGenerateFromPrompt, aiGeneratePlan, aiPalette, aiParseBlueprint, offlineBadge } from './ai';
import { buildDesignPdf } from './pdf';
import { openApi } from './swagger';
import { log } from './log';

type UserRow = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  prefs: UserPublic['prefs'];
  createdAt: string;
  failedLogins: number;
  lockedUntil?: string;
  resetTokenHash?: string;
  resetExpires?: string;
};

type ProjectRow = ProjectRecord;

const defaultPrefs: UserPublic['prefs'] = {
  lang: 'en',
  theme: 'dark',
  units: 'metric',
  reducedMotion: false,
  graphics: 'medium',
};

function publicUser(user: UserRow): UserPublic {
  return { id: user.id, name: user.name, email: user.email, role: user.role, prefs: user.prefs, createdAt: user.createdAt };
}

async function syncNormalized(db: Store, project: ProjectRow): Promise<void> {
  await db.runBatch(async () => {
    await db.removeWhere('floorplans', (row) => row.projectId === project.id);
    await db.removeWhere('rooms', (row) => row.projectId === project.id);
    await db.removeWhere('furniture', (row) => row.projectId === project.id);
    const planId = project.plan.id;
    await db.insert('floorplans', {
      id: planId,
      projectId: project.id,
      layout_data: project.plan,
      dimensions: { w: project.plan.plot.width, h: project.plan.plot.depth, floors: project.plan.floors.length },
      version: project.versions.length + 1,
    });
    for (const room of project.plan.rooms) {
      await db.insert('rooms', {
        id: room.id,
        planId,
        projectId: project.id,
        room_name: room.name,
        room_type: room.type,
        area: polygonArea(room.polygon),
        polygon: room.polygon,
        floorLevel: room.floor,
        materials: room.materials,
      });
    }
    for (const item of project.plan.furniture) {
      await db.insert('furniture', {
        id: item.id,
        roomId: item.roomId ?? '',
        projectId: project.id,
        catalogId: item.catalogId,
        name: item.name,
        category: item.category,
        dimensions: item.dimensions,
        position: item.position,
        rotation: item.rotation,
        scale: item.scale,
        material: item.material,
        price: item.price,
      });
    }
  });
}

function stripProject(project: ProjectRow, full = true) {
  if (full) return project;
  const { plan: _plan, versions: _versions, ...rest } = project;
  return { ...rest, roomCount: project.plan.rooms.length };
}

export function createApp(db: Store = store) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(requestId);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({
  origin: [
    'https://ai-immersive-virtual-home.vercel.app',
    'http://localhost:5173',
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
  ],
  optionsSuccessStatus: 204,
}));
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '25mb' }));
  if (!config.isTest) app.use(morgan('dev'));

  const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false });
  const aiLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });
  if (!config.isTest) {
    app.use('/api/v1/auth', authLimit);
    app.use('/api/v1/ai', aiLimit);
  }

  const uploadDir = resolveFromApi('uploads');
  mkdirSync(uploadDir, { recursive: true });
  const upload = multer({
    dest: uploadDir,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ok = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(file.mimetype);
      if (ok) cb(null, true);
      else cb(new HttpError(400, 'Unsupported file type', 'UPLOAD'));
    },
  });
  app.use('/uploads', express.static(uploadDir));

  app.get('/api/health', (_req, res) => {
    const aiOffline = offlineBadge();
    res.json({
      ok: true,
      db: db.mode,
      dbStatus: 'connected',
      ai: aiOffline ? 'offline' : 'groq',
      aiStatus: aiOffline ? 'not_configured' : 'configured',
      maxFloors: config.maxFloors,
      time: new Date().toISOString(),
    });
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApi));

  const router = express.Router();

  router.use((req, _res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const header = req.get('x-requested-with');
      const bearer = req.get('authorization');
      if (!bearer && header !== 'XMLHttpRequest') {
        next(new HttpError(403, 'Missing X-Requested-With', 'CSRF'));
        return;
      }
    }
    next();
  });

  async function userFrom(req: Request): Promise<UserRow | null> {
    const bearer = req.get('authorization')?.replace(/^Bearer\s+/i, '');
    const token = bearer || req.cookies?.access_token;
    if (!token) return null;
    const payload = readToken(token, config.accessSecret, 'access');
    if (!payload?.sub) return null;
    return db.find<UserRow>('users', (u) => u.id === payload.sub);
  }

  async function pruneExpiredRefresh(): Promise<void> {
    const now = Date.now();
    await db.removeWhere<{ id: string; expiresAt?: string }>('refresh', (r) => Boolean(r.expiresAt && new Date(r.expiresAt).getTime() < now));
  }

  function requireUser(roles?: Role[]) {
    return async (req: Request, _res: Response, next: NextFunction) => {
      const user = await userFrom(req);
      if (!user) return next(new HttpError(401, 'Login required', 'AUTH'));
      if (roles && !roles.includes(user.role)) return next(new HttpError(403, 'Forbidden', 'ROLE'));
      (req as Request & { user: UserRow }).user = user;
      next();
    };
  }

  function current(req: Request): UserRow {
    return (req as Request & { user: UserRow }).user;
  }

  router.post('/auth/register', async (req, res, next) => {
    try {
      const body = registerSchema.parse(req.body);
      const email = body.email.toLowerCase();
      const existing = await db.find<UserRow>('users', (u) => u.email === email);
      if (existing) throw new HttpError(409, 'Email already registered', 'EMAIL');
      const user: UserRow = {
        id: randomToken().slice(0, 16),
        name: body.name,
        email,
        passwordHash: await hashPassword(body.password),
        role: 'user',
        prefs: defaultPrefs,
        createdAt: new Date().toISOString(),
        failedLogins: 0,
      };
      await db.insert('users', user);
      const access = signAccess({ sub: user.id, role: user.role, email: user.email });
      const refresh = signRefresh({ sub: user.id });
      await db.insert('refresh', { id: randomToken().slice(0, 12), userId: user.id, tokenHash: sha256(refresh), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), createdAt: new Date().toISOString() });
      setAuthCookies(res, access, refresh);
      await db.insert('audit', { id: randomToken().slice(0, 12), userId: user.id, action: 'register', at: new Date().toISOString(), meta: {} });
      res.status(201).json({ user: publicUser(user), accessToken: access, refreshToken: refresh });
    } catch (err) { next(err); }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const body = loginSchema.parse(req.body);
      const user = await db.find<UserRow>('users', (u) => u.email === body.email.toLowerCase());
      if (!user) throw new HttpError(401, 'Invalid email or password', 'AUTH');
      if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) throw new HttpError(429, 'Account locked. Try again later.', 'LOCK');
      const ok = await verifyPassword(body.password, user.passwordHash);
      if (!ok) {
        const failed = (user.failedLogins ?? 0) + 1;
        await db.patch<UserRow>('users', user.id, { failedLogins: failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : undefined });
        throw new HttpError(401, 'Invalid email or password', 'AUTH');
      }
      await db.patch<UserRow>('users', user.id, { failedLogins: 0, lockedUntil: undefined });
      await pruneExpiredRefresh();
      const access = signAccess({ sub: user.id, role: user.role, email: user.email });
      const refresh = signRefresh({ sub: user.id });
      await db.insert('refresh', { id: randomToken().slice(0, 12), userId: user.id, tokenHash: sha256(refresh), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), createdAt: new Date().toISOString() });
      setAuthCookies(res, access, refresh);
      res.json({ user: publicUser(user), accessToken: access, refreshToken: refresh });
    } catch (err) { next(err); }
  });

  router.post('/auth/refresh', async (req, res, next) => {
    try {
      const token = (req.body?.refreshToken as string | undefined) || req.cookies?.refresh_token;
      const payload = token ? readToken(token, config.refreshSecret, 'refresh') : null;
      if (!token || !payload?.sub) throw new HttpError(401, 'Session expired. Please sign in again.', 'AUTH');
      await pruneExpiredRefresh();
      const row = await db.find<{ id: string; userId: string; tokenHash: string; expiresAt?: string }>('refresh', (r) => r.tokenHash === sha256(token));
      if (!row || (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now())) {
        if (row) await db.remove('refresh', row.id);
        throw new HttpError(401, 'Session revoked or expired. Please sign in again.', 'AUTH');
      }
      await db.remove('refresh', row.id);
      const user = await db.find<UserRow>('users', (u) => u.id === payload.sub);
      if (!user) throw new HttpError(401, 'User missing', 'AUTH');
      const access = signAccess({ sub: user.id, role: user.role, email: user.email });
      const refresh = signRefresh({ sub: user.id });
      await db.insert('refresh', { id: randomToken().slice(0, 12), userId: user.id, tokenHash: sha256(refresh), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), createdAt: new Date().toISOString() });
      setAuthCookies(res, access, refresh);
      res.json({ user: publicUser(user), accessToken: access, refreshToken: refresh });
    } catch (err) { next(err); }
  });

  router.post('/auth/logout', async (req, res, next) => {
    try {
      const token = (req.body?.refreshToken as string | undefined) || req.cookies?.refresh_token;
      if (token) {
        const row = await db.find<{ id: string; tokenHash: string }>('refresh', (r) => r.tokenHash === sha256(token));
        if (row) await db.remove('refresh', row.id);
      }
      clearAuthCookies(res);
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.get('/auth/me', requireUser(), async (req, res) => {
    res.json({ user: publicUser(current(req)) });
  });

  router.patch('/auth/me', requireUser(), async (req, res, next) => {
    try {
      const prefs = prefsSchema.parse(req.body?.prefs ?? {});
      const name = typeof req.body?.name === 'string' ? req.body.name.slice(0, 80) : undefined;
      const user = current(req);
      const updated = await db.patch<UserRow>('users', user.id, { name: name ?? user.name, prefs: { ...user.prefs, ...prefs } });
      res.json({ user: publicUser(updated ?? user) });
    } catch (err) { next(err); }
  });

  router.post('/auth/forgot', async (req, res, next) => {
    try {
      const body = forgotSchema.parse(req.body);
      const user = await db.find<UserRow>('users', (u) => u.email === body.email.toLowerCase());
      if (user) {
        const token = randomToken();
        await db.patch<UserRow>('users', user.id, { resetTokenHash: sha256(token), resetExpires: new Date(Date.now() + 3600e3).toISOString() });
        const link = `${config.clientOrigin}/reset?token=${token}`;
        log.info({ email: user.email, link }, 'password reset link');
      }
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.post('/auth/reset', async (req, res, next) => {
    try {
      const body = resetSchema.parse(req.body);
      const hash = sha256(body.token);
      const user = await db.find<UserRow>('users', (u) => u.resetTokenHash === hash);
      if (!user || !user.resetExpires || new Date(user.resetExpires).getTime() < Date.now()) throw new HttpError(400, 'Reset token invalid', 'TOKEN');
      await db.patch<UserRow>('users', user.id, { passwordHash: await hashPassword(body.password), resetTokenHash: undefined, resetExpires: undefined, failedLogins: 0 });
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.get('/projects', requireUser(), async (req, res) => {
    const user = current(req);
    const rows = await db.all<ProjectRow>('projects');
    res.json({ projects: rows.filter((p) => p.userId === user.id).map((p) => stripProject(p, false)) });
  });

  router.post('/projects', requireUser(), async (req, res, next) => {
    try {
      const user = current(req);
      const validated = planDocumentSchema.safeParse(req.body?.plan);
      if (!validated.success) throw new HttpError(400, `Invalid plan data: ${validated.error.issues[0]?.message ?? 'malformed'}`, 'PLAN');
      const plan = req.body.plan as PlanDocument;
      const now = new Date().toISOString();
      const project: ProjectRow = {
        id: randomToken().slice(0, 16),
        userId: user.id,
        name: String(req.body?.name ?? plan.name ?? 'Untitled'),
        createdAt: now,
        updatedAt: now,
        tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String).slice(0, 12) : [],
        favourite: false,
        shareToken: randomToken().slice(0, 18),
        isPublic: false,
        likes: 0,
        plan,
        versions: [],
      };
      await db.insert('projects', project);
      await syncNormalized(db, project);
      res.status(201).json({ project });
    } catch (err) { next(err); }
  });

  router.get('/projects/:id', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.userId === current(req).id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      res.json({ project });
    } catch (err) { next(err); }
  });

  router.patch('/projects/:id', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.userId === current(req).id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      const patch = projectPatchSchema.parse(req.body);
      let plan = project.plan;
      if (req.body?.plan !== undefined) {
        const validated = planDocumentSchema.safeParse(req.body.plan);
        if (!validated.success) throw new HttpError(400, `Invalid plan data: ${validated.error.issues[0]?.message ?? 'malformed'}`, 'PLAN');
        plan = req.body.plan as PlanDocument;
      }
      const versions = req.body?.snapshot ? [...project.versions, { id: randomToken().slice(0, 8), at: new Date().toISOString(), note: String(req.body?.note ?? 'autosave'), plan: project.plan }].slice(-20) : project.versions;
      const updated = await db.patch<ProjectRow>('projects', project.id, {
        ...patch,
        name: patch.name ?? project.name,
        plan,
        versions,
        updatedAt: new Date().toISOString(),
      });
      if (updated) await syncNormalized(db, updated);
      res.json({ project: updated });
    } catch (err) { next(err); }
  });

  router.delete('/projects/:id', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.userId === current(req).id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      await db.remove('projects', project.id);
      await syncNormalized(db, { ...project, plan: { ...project.plan, rooms: [], furniture: [] } });
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.put('/projects/:id/autosave', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.userId === current(req).id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      const validated = planDocumentSchema.safeParse(req.body?.plan);
      if (!validated.success) throw new HttpError(400, `Invalid plan data: ${validated.error.issues[0]?.message ?? 'malformed'}`, 'PLAN');
      const plan = req.body.plan as PlanDocument;
      const updated = await db.patch<ProjectRow>('projects', project.id, {
        plan,
        name: typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 80) : project.name,
        thumbnail: typeof req.body?.thumbnail === 'string' ? req.body.thumbnail : project.thumbnail,
        updatedAt: new Date().toISOString(),
      });
      if (updated) await syncNormalized(db, updated);
      res.json({ ok: true, updatedAt: updated?.updatedAt });
    } catch (err) { next(err); }
  });

  router.get('/projects/:id/rooms', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.userId === current(req).id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      res.json({ rooms: project.plan.rooms, furniture: project.plan.furniture });
    } catch (err) { next(err); }
  });

  router.put('/projects/:id/rooms/batch', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.userId === current(req).id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      const rooms = Array.isArray(req.body?.rooms) ? (req.body.rooms as PlanDocument['rooms']) : project.plan.rooms;
      const furniture = Array.isArray(req.body?.furniture) ? (req.body.furniture as PlanDocument['furniture']) : project.plan.furniture;
      const nextPlan: PlanDocument = { ...project.plan, rooms, furniture };
      const updated = await db.patch<ProjectRow>('projects', project.id, { plan: nextPlan, updatedAt: new Date().toISOString() });
      if (updated) await syncNormalized(db, updated);
      res.json({ project: updated });
    } catch (err) { next(err); }
  });

  router.post('/projects/:id/duplicate', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.userId === current(req).id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      const copy: ProjectRow = { ...project, id: randomToken().slice(0, 16), name: `${project.name} copy`, shareToken: randomToken().slice(0, 18), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), versions: [], likes: 0, isPublic: false };
      await db.insert('projects', copy);
      await syncNormalized(db, copy);
      res.status(201).json({ project: copy });
    } catch (err) { next(err); }
  });

  router.post('/projects/:id/restore', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.userId === current(req).id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      const version = project.versions.find((v) => v.id === req.body?.versionId);
      if (!version) throw new HttpError(404, 'Version not found', 'NOT_FOUND');
      const updated = await db.patch<ProjectRow>('projects', project.id, { plan: version.plan, updatedAt: new Date().toISOString() });
      res.json({ project: updated });
    } catch (err) { next(err); }
  });

  router.get('/share/:token', async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.shareToken === req.params.token);
      if (!project) throw new HttpError(404, 'Share link not found', 'NOT_FOUND');
      res.json({ project: { ...project, versions: [] } });
    } catch (err) { next(err); }
  });

  router.get('/templates', (_req, res) => {
    res.json({ templates: listTemplates() });
  });

  router.get('/catalog', async (req, res) => {
    const dbCatalog = await db.all<{ id: string } & CatalogItem>('catalog');
    const sourceItems = dbCatalog.length ? dbCatalog : CATALOG;
    const search = String(req.query.search ?? '').toLowerCase();
    const category = String(req.query.category ?? 'all');
    const style = String(req.query.style ?? 'all');
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const items = dbCatalog.length
      ? sourceItems.filter((item) => {
          if (category !== 'all' && item.category !== category) return false;
          if (style !== 'all' && !item.styleTags.includes(style)) return false;
          if (maxPrice !== undefined && item.price > maxPrice) return false;
          if (search && !`${item.name} ${item.nameKn} ${item.category} ${item.sku}`.toLowerCase().includes(search)) return false;
          return true;
        })
      : filterCatalog({ search, category, style, maxPrice });
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 24)));
    const slice = items.slice((page - 1) * pageSize, page * pageSize);
    res.setHeader('ETag', `"cat-${items.length}-${page}"`);
    res.json({ items: slice, total: items.length, page, pageSize, source: dbCatalog.length ? 'db' : 'memory' });
  });

  router.get('/catalog/:sku', async (req, res, next) => {
    const item = catalogBySku(req.params.sku) ?? (await db.all<{ id: string; sku: string }>('catalog')).find((c) => c.sku === req.params.sku);
    if (!item) return next(new HttpError(404, 'Not in catalog', 'NOT_FOUND'));
    res.json({ item });
  });

  router.get('/rates', async (_req, res) => {
    const custom = await db.all('rates');
    res.json({ rates: custom.length ? custom : COST_RATES });
  });

  router.post('/ai/generate-plan', async (req, res, next) => {
    try {
      const input = generateInputSchema.parse(req.body);
      const result = await aiGeneratePlan(input);
      res.json({ ...result, offline: offlineBadge() });
    } catch (err) { next(err); }
  });

  router.post('/ai/generate-from-prompt', async (req, res, next) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      if (prompt.length < 6) throw new HttpError(400, 'Please enter a short house description (min 6 characters).', 'VALIDATION');
      const result = await aiGenerateFromPrompt(prompt.slice(0, 600));
      res.json({ ...result, offline: offlineBadge() });
    } catch (err) { next(err); }
  });

  router.post('/ai/furnish', async (req, res, next) => {
    try {
      const plan = req.body?.plan as PlanDocument;
      if (!plan?.rooms) throw new HttpError(400, 'Plan required', 'PLAN');
      res.json({ plan: await aiFurnish(plan), offline: offlineBadge() });
    } catch (err) { next(err); }
  });

  router.post('/ai/analyse', async (req, res, next) => {
    try {
      const plan = req.body?.plan as PlanDocument;
      if (!plan?.rooms) throw new HttpError(400, 'Plan required', 'PLAN');
      const result = await aiAnalyse(plan);
      if (req.body?.projectId) {
        const id = randomToken().slice(0, 12);
        await db.insert('analyses', { id, projectId: String(req.body.projectId), space_efficiency: result.report.spaceEfficiency, sunlight_score: result.report.sunlight, accessibility_score: result.report.accessibility, cost_estimate: result.cost.total, analysis_date: new Date().toISOString(), details: result.report });
        for (const sug of result.report.suggestions) {
          await db.insert('recommendations', { id: sug.id, analysisId: id, design_option: sug.title, material_suggestion: sug.detail, cost_range: '', rating: 4, applied: false });
        }
      }
      res.json({ ...result, offline: offlineBadge() });
    } catch (err) { next(err); }
  });

  router.post('/ai/palette', async (req, res, next) => {
    try {
      res.json(await aiPalette(String(req.body?.style ?? 'modern'), String(req.body?.mood ?? 'calm')));
    } catch (err) { next(err); }
  });

  router.post('/ai/accessibility', async (req, res, next) => {
    try {
      const plan = req.body?.plan as PlanDocument;
      if (!plan?.rooms) throw new HttpError(400, 'Plan required', 'PLAN');
      res.json(await aiAccessibility(plan));
    } catch (err) { next(err); }
  });

  router.post('/ai/chat', async (req, res, next) => {
    try {
      const checkedPlan = planDocumentSchema.safeParse(req.body?.plan);
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const lang = req.body?.lang === 'kn' ? 'kn' : 'en';
      if (!checkedPlan.success || !message || message.length > 2000) throw new HttpError(400, 'A valid project plan and a message up to 2000 characters are required', 'PLAN');
      const plan = checkedPlan.data as unknown as PlanDocument;
      const rawSelection = req.body?.selection && typeof req.body.selection === 'object' ? req.body.selection as Record<string, unknown> : {};
      const selection = {
        roomId: typeof rawSelection.roomId === 'string' && plan.rooms.some((room) => room.id === rawSelection.roomId) ? rawSelection.roomId : null,
        furnitureId: typeof rawSelection.furnitureId === 'string' && plan.furniture.some((item) => item.id === rawSelection.furnitureId) ? rawSelection.furnitureId : null,
        wallId: typeof rawSelection.wallId === 'string' && plan.walls.some((wall) => wall.id === rawSelection.wallId) ? rawSelection.wallId : null,
        floor: typeof rawSelection.floor === 'number' && Number.isInteger(rawSelection.floor) && plan.floors.some((floor) => floor.level === rawSelection.floor) ? rawSelection.floor : 0,
      };
      const history = Array.isArray(req.body?.history)
        ? req.body.history.slice(-12).flatMap((turn: unknown) => {
            if (!turn || typeof turn !== 'object') return [];
            const item = turn as Record<string, unknown>;
            if ((item.role !== 'user' && item.role !== 'assistant') || typeof item.text !== 'string') return [];
            return [{ role: item.role as 'user' | 'assistant', text: item.text.slice(0, 1200) }];
          })
        : [];
      const result = await aiChat(message, plan, lang, {
        projectId: typeof req.body?.projectId === 'string' ? req.body.projectId.slice(0, 120) : plan.id,
        selection,
        history,
      });
      log.info({ stage: 'ai_chat_complete', model: config.groqModel, source: result.source, intent: result.intent, previewReady: Boolean(result.proposedPlan), actionCount: result.changes.length }, 'AI chat request completed');
      res.json({ ...result, offline: result.source === 'offline' || !config.groqKey?.trim() });
    } catch (err) { next(err); }
  });


  router.post('/ai/parse-blueprint', upload.single('image'), async (req, res, next) => {
    try {
      if (!req.file) throw new HttpError(400, 'Blueprint file required', 'UPLOAD');
      const imageUrl = `/uploads/${path.basename(req.file.path)}`;
      if (req.file.mimetype === 'application/pdf') {
        res.json({
          source: 'none',
          extraction: null,
          warnings: [
            'PDF blueprint files cannot be sent directly to Vision AI without page rendering. Please export the floor plan page(s) as PNG or JPG and upload again.',
          ],
          imageUrl,
        });
        return;
      }
      let buffer: Buffer | null = null;
      try {
        const sharp = (await import('sharp')).default;
        buffer = await sharp(req.file.path).rotate().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
      } catch (err) {
        log.warn({ err }, 'sharp preprocess failed, trying raw file');
        const { readFileSync } = await import('node:fs');
        buffer = readFileSync(req.file.path);
      }
      const parsed = await aiParseBlueprint(buffer, 'image/jpeg');
      res.json({ ...parsed, imageUrl });
    } catch (err) { next(err); }
  });
router.post('/ai/parse-blueprint', upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new HttpError(400, 'Image required', 'UPLOAD');
    }

    if (!config.groqKey) {
      throw new HttpError(503, 'Groq Vision is not configured', 'AI_UNAVAILABLE');
    }

    const sharp = (await import('sharp')).default;

    const buffer = await sharp(req.file.path)
      .rotate()
      .resize({ width: 1600, withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    const Groq = (await import('groq-sdk')).default;
    const client = new Groq({ apiKey: config.groqKey });

    const b64 = buffer.toString('base64');

    const completion = await client.chat.completions.create({
      model: config.groqVision,
      temperature: 0.1,
      max_tokens: 3000,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `You are an expert architectural floor-plan extraction system.
Analyze uploaded architectural drawings carefully.
Return strict JSON only. Never invent rooms or dimensions.
Support buildings with 1, 2, 3, or 4 floors.`,
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `
Extract ALL visible floors from this blueprint.

Return JSON in exactly this structure:
{
  "floors": 2,
  "rooms": [
    {
      "type": "bedroom",
      "name": "Bedroom 1",
      "x": 0,
      "y": 0,
      "w": 4,
      "h": 3.5,
      "floor": 1
    }
  ]
}

RULES:
1. Detect between 1 and 4 floors.
2. Ground floor = floor 1.
3. First floor = floor 2.
4. Second floor = floor 3.
5. Third floor = floor 4.
6. Extract rooms from EVERY visible floor, not just the first.
7. Keep each floor's room coordinates independent.
8. Coordinates and dimensions must be in meters.
9. x and y represent the room's top-left position.
10. w and h must be positive.
11. Use only these room types:
living, bedroom, kitchen, bathroom, dining, study,
pooja, balcony, garage, utility, corridor, porch.
12. Preserve visible room labels as names.
13. Do not duplicate rooms across floors.
14. Do not invent missing rooms.
15. If a dimension is unclear, estimate cautiously.
16. The floors field must equal the number of detected floors.
17. Every room must have a floor number from 1 to 4.
              `,
            },
            {
              type: 'image_url',
              image_url: {
                url: `data:image/jpeg;base64,${b64}`,
              },
            },
          ],
        },
      ],
    });

    const raw = completion.choices[0]?.message?.content;

    if (!raw) {
      throw new HttpError(422, 'Groq returned an empty blueprint result', 'AI_PARSE');
    }

    let decoded: unknown;

    try {
      decoded = JSON.parse(raw);
    } catch {
      throw new HttpError(422, 'Groq returned invalid JSON', 'AI_PARSE');
    }

    const checked = aiRectSchema.safeParse(decoded);

    if (!checked.success) {
      log.warn({ issues: checked.error.issues }, 'Blueprint extraction validation failed');
      throw new HttpError(422, 'Could not extract valid room data. Try a clearer blueprint image.', 'AI_PARSE');
    }

    const maxFloor = Math.max(
      ...checked.data.rooms.map((room) => room.floor ?? 1),
    );

    const floorCount = checked.data.floors ?? maxFloor;

    if (
      floorCount < 1 ||
      floorCount > 4 ||
      checked.data.rooms.some((room) => (room.floor ?? 1) > floorCount)
    ) {
      throw new HttpError(422, 'Invalid floor assignments in blueprint', 'AI_PARSE');
    }

    res.json({
      source: 'groq',
      raw: JSON.stringify({
        floors: floorCount,
        rooms: checked.data.rooms,
      }),
      imageUrl: `/uploads/${path.basename(req.file.path)}`,
    });
  } catch (err) {
    next(err);
  }
});



  router.post('/simulations/sun', async (req, res, next) => {
    try {
      const plan = req.body?.plan as PlanDocument;
      if (!plan) throw new HttpError(400, 'Plan required', 'PLAN');
      const result = analyseSun(plan, req.body?.date ? new Date(String(req.body.date)) : new Date());
      if (req.body?.projectId) await db.insert('simulations', { id: randomToken().slice(0, 12), projectId: String(req.body.projectId), scenario_type: 'sun', parameter_set: { date: result.date }, result, createdAt: new Date().toISOString() });
      res.json({ result });
    } catch (err) { next(err); }
  });

  router.post('/simulations/cost', async (req, res, next) => {
    try {
      const plan = req.body?.plan as PlanDocument;
      if (!plan) throw new HttpError(400, 'Plan required', 'PLAN');
      const result = estimateCost(plan);
      res.json({ result });
    } catch (err) { next(err); }
  });

  router.post('/simulations/whatif', async (req, res, next) => {
    try {
      const a = req.body?.a as PlanDocument;
      const b = req.body?.b as PlanDocument;
      if (!a?.rooms || !b?.rooms) throw new HttpError(400, 'Two plans (a and b) required', 'PLAN');
      const [costA, costB] = [estimateCost(a), estimateCost(b)];
      const [sunA, sunB] = [analyseSun(a), analyseSun(b)];
      const [repA, repB] = [analysePlan(a), analysePlan(b)];
      const scoreA = repA.spaceEfficiency * 0.25 + sunA.score * 0.25 + repA.accessibility * 0.25 + (costA.overBudget ? 10 : 25);
      const scoreB = repB.spaceEfficiency * 0.25 + sunB.score * 0.25 + repB.accessibility * 0.25 + (costB.overBudget ? 10 : 25);
      const winner = scoreA >= scoreB ? 'a' : 'b';
      const deltaCost = costB.total - costA.total;
      const reason =
        winner === 'a'
          ? `Option A scores higher overall (${scoreA.toFixed(1)} vs ${scoreB.toFixed(1)}) with ${costA.overBudget ? 'tight budget pressure' : 'healthy budget alignment'} and ${sunA.score}/100 daylight.`
          : `Option B scores higher overall (${scoreB.toFixed(1)} vs ${scoreA.toFixed(1)}) with ${sunB.score}/100 daylight and ${repB.accessibility}/100 accessibility.`;
      const result = {
        a: { cost: costA, sun: sunA, analysis: repA, overall: Number(scoreA.toFixed(1)) },
        b: { cost: costB, sun: sunB, analysis: repB, overall: Number(scoreB.toFixed(1)) },
        deltaCost,
        winner,
        reason,
      };
      if (req.body?.projectId) {
        await db.insert('simulations', {
          id: randomToken().slice(0, 12),
          projectId: String(req.body.projectId),
          scenario_type: 'what-if',
          parameter_set: { aName: a.name, bName: b.name },
          result,
          createdAt: new Date().toISOString(),
        });
      }
      res.json({ result });
    } catch (err) { next(err); }
  });

  router.post('/reports/preview/pdf', async (req, res, next) => {
    try {
      const validated = planDocumentSchema.safeParse(req.body?.plan);
      if (!validated.success) throw new HttpError(400, `Invalid plan data: ${validated.error.issues[0]?.message ?? 'malformed'}`, 'PLAN');
      const plan = req.body.plan as PlanDocument;
      const lang = req.query.lang === 'kn' || req.query.lang === 'both' ? req.query.lang : 'en';
      const images = Array.isArray(req.body?.images) ? (req.body.images as string[]).slice(0, 4) : [];
      const shareUrl = typeof req.body?.shareUrl === 'string' ? req.body.shareUrl : `${config.clientOrigin}/viewer`;
      const pdf = await buildDesignPdf({ plan, lang, shareUrl, images });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${plan.name.replace(/[^a-z0-9]+/gi, '-')}-${lang}.pdf"`);
      res.send(pdf);
    } catch (err) { next(err); }
  });

  router.post('/reports/:projectId/pdf', requireUser(), async (req, res, next) => {
    try {
      const user = current(req);
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.projectId);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');
      if (project.userId !== user.id && !project.isPublic && user.role !== 'admin') {
        throw new HttpError(403, 'You do not have permission to export this project', 'FORBIDDEN');
      }
      const lang = req.query.lang === 'kn' || req.query.lang === 'both' ? req.query.lang : 'en';
      const images = Array.isArray(req.body?.images) ? (req.body.images as string[]).slice(0, 4) : [];
      const pdf = await buildDesignPdf({ plan: project.plan, lang, shareUrl: `${config.clientOrigin}/share/${project.shareToken}`, images });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${project.name.replace(/[^a-z0-9]+/gi, '-')}-${lang}.pdf"`);
      res.send(pdf);
    } catch (err) { next(err); }
  });

  router.get('/gallery', async (_req, res) => {
    const projects = (await db.all<ProjectRow>('projects')).filter((p) => p.isPublic);
    res.json({ projects: projects.map((p) => stripProject(p, false)) });
  });

  router.post('/gallery/:id/like', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.isPublic);
      if (!project) throw new HttpError(404, 'Not public', 'NOT_FOUND');
      const user = current(req);
      const existing = await db.find<{ id: string; projectId: string; userId: string }>('likes', (l) => l.projectId === project.id && l.userId === user.id);
      if (existing) {
        await db.remove('likes', existing.id);
        const updated = await db.patch<ProjectRow>('projects', project.id, { likes: Math.max(0, project.likes - 1) });
        res.json({ likes: updated?.likes ?? 0, liked: false });
        return;
      }
      await db.insert('likes', { id: randomToken().slice(0, 10), projectId: project.id, userId: user.id });
      const updated = await db.patch<ProjectRow>('projects', project.id, { likes: project.likes + 1 });
      res.json({ likes: updated?.likes ?? project.likes + 1, liked: true });
    } catch (err) { next(err); }
  });

  router.get('/gallery/:id/comments', async (req, res) => {
    const comments = (await db.all<{ id: string; projectId: string }>('comments')).filter((c) => c.projectId === req.params.id);
    res.json({ comments });
  });

  router.post('/gallery/:id/comments', requireUser(), async (req, res, next) => {
    try {
      const project = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.isPublic);
      if (!project) throw new HttpError(404, 'Public project not found', 'NOT_FOUND');
      const text = String(req.body?.text ?? '').trim().slice(0, 500);
      if (!text) throw new HttpError(400, 'Comment required', 'VALIDATION');
      const user = current(req);
      const comment = { id: randomToken().slice(0, 12), projectId: req.params.id, userId: user.id, author: user.name, text, createdAt: new Date().toISOString() };
      await db.insert('comments', comment);
      res.status(201).json({ comment });
    } catch (err) { next(err); }
  });

  router.post('/gallery/:id/remix', requireUser(), async (req, res, next) => {
    try {
      const source = await db.find<ProjectRow>('projects', (p) => p.id === req.params.id && p.isPublic);
      if (!source) throw new HttpError(404, 'Not public', 'NOT_FOUND');
      const now = new Date().toISOString();
      const copy: ProjectRow = {
        ...source,
        id: randomToken().slice(0, 16),
        userId: current(req).id,
        name: `${source.name} (Remix)`,
        shareToken: randomToken().slice(0, 18),
        isPublic: false,
        likes: 0,
        createdAt: now,
        updatedAt: now,
        versions: [],
      };
      await db.insert('projects', copy);
      await syncNormalized(db, copy);
      res.status(201).json({ project: copy });
    } catch (err) { next(err); }
  });

  router.get('/admin/stats', requireUser(['admin']), async (_req, res) => {
    const [users, projects, catalog] = await Promise.all([db.all('users'), db.all<ProjectRow>('projects'), db.all('catalog')]);
    res.json({
      users: users.length,
      projects: projects.length,
      publicProjects: projects.filter((p) => p.isPublic).length,
      catalog: catalog.length || CATALOG.length,
    });
  });

  router.get('/admin/users', requireUser(['admin']), async (_req, res) => {
    const users = await db.all<UserRow>('users');
    res.json({ users: users.map(publicUser) });
  });

  router.patch('/admin/users/:id/role', requireUser(['admin']), async (req, res, next) => {
    try {
      const role = req.body?.role as Role;
      if (!['user', 'designer', 'admin'].includes(role)) throw new HttpError(400, 'Invalid role', 'VALIDATION');
      const updated = await db.patch<UserRow>('users', req.params.id, { role });
      if (!updated) throw new HttpError(404, 'User not found', 'NOT_FOUND');
      res.json({ user: publicUser(updated) });
    } catch (err) { next(err); }
  });

  router.get('/admin/projects', requireUser(['admin']), async (_req, res) => {
    const projects = await db.all<ProjectRow>('projects');
    res.json({ projects: projects.map((p) => stripProject(p, false)) });
  });

  router.post('/admin/catalog', requireUser(['admin']), async (req, res, next) => {
    try {
      const item = req.body as CatalogItem;
      if (!item?.sku || !item?.name || !item?.category) throw new HttpError(400, 'SKU, name, category required', 'VALIDATION');
      const existing = await db.find('catalog', (c) => c.id === item.sku);
      if (existing) throw new HttpError(409, 'SKU already exists', 'CONFLICT');
      const row = { id: item.sku, ...item };
      await db.insert('catalog', row);
      res.status(201).json({ item: row });
    } catch (err) { next(err); }
  });

  router.patch('/admin/catalog/:sku', requireUser(['admin']), async (req, res, next) => {
    try {
      const updated = await db.patch('catalog', req.params.sku, req.body);
      if (!updated) throw new HttpError(404, 'Catalog item not found', 'NOT_FOUND');
      res.json({ item: updated });
    } catch (err) { next(err); }
  });

  router.delete('/admin/catalog/:sku', requireUser(['admin']), async (req, res, next) => {
    try {
      await db.remove('catalog', req.params.sku);
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.put('/admin/rates', requireUser(['admin']), async (req, res, next) => {
    try {
      const row = req.body as RateRow;
      if (!row?.id || !row?.region || !row?.grade || typeof row?.ratePerSqft !== 'number') {
        throw new HttpError(400, 'Rate id, region, grade, ratePerSqft required', 'VALIDATION');
      }
      const existing = await db.find('rates', (r) => r.id === row.id);
      if (existing) {
        const updated = await db.patch('rates', row.id, row);
        res.json({ rate: updated });
        return;
      }
      await db.insert('rates', row);
      res.status(201).json({ rate: row });
    } catch (err) { next(err); }
  });

  app.use('/api/v1', router);
  app.use(errorHandler);
  return app;
}
