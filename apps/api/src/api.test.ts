import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { existsSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { buildTemplate } from '@aih/shared';
import { Store } from './db';
import { createApp } from './app';
import { seed } from './seed';
import { resolveFromApi } from './config';

async function boot() {
  const db = new Store();
  await seed(db);
  return createApp(db);
}

describe('api', () => {
  it('registers and logs in users securely and returns client errors for invalid credentials', async () => {
    const db = new Store();
    const app = createApp(db);
    const email = `auth-${Date.now()}@example.com`;
    const headers = { 'x-requested-with': 'XMLHttpRequest' };

    const reg = await request(app)
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ name: 'Auth Test', email, password: 'Password1' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.passwordHash).toBeUndefined();
    expect(reg.body.accessToken).toEqual(expect.any(String));
    expect(reg.body.refreshToken).toEqual(expect.any(String));

    const stored = await db.find<{ id: string; email: string; passwordHash: string }>('users', (user) => user.email === email);
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .set(headers)
      .send({ email, password: 'Password1' });
    expect(login.status).toBe(200);
    expect(login.body.user.email).toBe(email);

    const invalid = await request(app)
      .post('/api/v1/auth/login')
      .set(headers)
      .send({ email, password: 'WrongPassword1' });
    expect(invalid.status).toBe(401);

    const malformed = await request(app)
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ name: '', email, password: 'weak' });
    expect(malformed.status).toBe(400);
  });

  it('accepts blueprint PDF uploads without fabricating AI extraction results', async () => {
    const app = createApp(new Store());
    let uploadedPath: string | undefined;
    try {
      const result = await request(app)
        .post('/api/v1/ai/parse-blueprint')
        .set('x-requested-with', 'XMLHttpRequest')
        .attach('image', Buffer.from('%PDF-1.4\n% blueprint upload test\n'), {
          filename: 'blueprint-test.pdf',
          contentType: 'application/pdf',
        });
      if (typeof result.body.imageUrl === 'string') {
        uploadedPath = path.join(resolveFromApi('uploads'), path.basename(result.body.imageUrl));
      }
      expect(result.status).toBe(200);
      expect(result.body.source).toBe('none');
      expect(result.body.extraction).toBeNull();
      expect(result.body.imageUrl).toMatch(/^\/uploads\//);
    } finally {
      if (uploadedPath && existsSync(uploadedPath)) unlinkSync(uploadedPath);
    }
  });

  it('health, swagger, and auth refresh rotation work', async () => {
    const app = await boot();
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const docs = await request(app).get('/api/docs/');
    expect(docs.status).toBe(200);

    const reg = await request(app)
      .post('/api/v1/auth/register')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ name: 'Kiran Test', email: 'kiran@example.com', password: 'Password1' });
    expect(reg.status).toBe(201);
    const r1 = reg.body.refreshToken as string;

    const rot = await request(app)
      .post('/api/v1/auth/refresh')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ refreshToken: r1 });
    expect(rot.status).toBe(200);
    expect(rot.body.refreshToken).not.toBe(r1);

    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ refreshToken: r1 });
    expect(reuse.status).toBe(401);
  });

  it('projects CRUD, autosave, share, catalog, simulations, and PDF work', async () => {
    const app = await boot();
    const login = await request(app)
      .post('/api/v1/auth/login')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ email: 'demo@aifuture.home', password: 'Demo@12345' });
    expect(login.status).toBe(200);
    const token = login.body.accessToken as string;

    const created = await request(app)
      .post('/api/v1/projects')
      .set('authorization', `Bearer ${token}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ name: 'Test home', plan: buildTemplate('studio') });
    expect(created.status).toBe(201);
    const id = created.body.project.id as string;
    const shareToken = created.body.project.shareToken as string;

    const editedPlan = buildTemplate('1bhk');
    const savedRoom = editedPlan.rooms[0];
    const savedFurniture = editedPlan.furniture[0];
    savedRoom.materials = { ...savedRoom.materials, wall: '#B7C4B2', ceiling: '#F7F4EE', floor: 'oak' };
    savedFurniture.position = { ...savedFurniture.position, x: savedFurniture.position.x + 0.1 };
    savedFurniture.rotation += 0.25;
    savedFurniture.dimensions = { ...savedFurniture.dimensions, w: savedFurniture.dimensions.w + 0.05 };
    savedFurniture.material = 'velvet';
    savedFurniture.color = '#6E8F62';

    const saved = await request(app)
      .put(`/api/v1/projects/${id}/autosave`)
      .set('authorization', `Bearer ${token}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ plan: editedPlan });
    expect(saved.status).toBe(200);
    expect(saved.body.ok).toBe(true);

    const reloaded = await request(app)
      .get(`/api/v1/projects/${id}`)
      .set('authorization', `Bearer ${token}`);
    expect(reloaded.status).toBe(200);
    expect(reloaded.body.project.plan.rooms[0].materials).toMatchObject(savedRoom.materials);
    expect(reloaded.body.project.plan.furniture[0]).toMatchObject({
      position: savedFurniture.position,
      rotation: savedFurniture.rotation,
      dimensions: savedFurniture.dimensions,
      material: savedFurniture.material,
      color: savedFurniture.color,
      floor: savedFurniture.floor,
    });

    const shared = await request(app).get(`/api/v1/share/${shareToken}`);
    expect(shared.status).toBe(200);
    expect(shared.body.project.id).toBe(id);

    const cat = await request(app).get('/api/v1/catalog?pageSize=20');
    expect(cat.status).toBe(200);
    expect(cat.body.total).toBeGreaterThanOrEqual(60);

    const whatif = await request(app)
      .post('/api/v1/simulations/whatif')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ a: buildTemplate('2bhk'), b: buildTemplate('vastu') });
    expect(whatif.status).toBe(200);
    expect(['a', 'b']).toContain(whatif.body.result.winner);

    const aiPlan = await request(app)
      .post('/api/v1/ai/generate-plan')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ plotWidth: 10, plotDepth: 12, floors: 1, bhk: 2, facing: 'S', vastu: false, budget: 8000000 });
    expect(aiPlan.status).toBe(200);
    expect(aiPlan.body.source).toBe('rules');

    const pdf = await request(app)
      .post(`/api/v1/reports/${id}/pdf?lang=both`)
      .set('authorization', `Bearer ${token}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ images: [] });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.body.length).toBeGreaterThan(2000);

    const forbidden = await request(app).get('/api/v1/admin/stats').set('authorization', `Bearer ${token}`);
    expect(forbidden.status).toBe(403);
  });

  it('enforces auth security: duplicate email, token types, lockout, logout, ownership, and plan validation', async () => {
    const app = await boot();

    // Register user A
    const regA = await request(app)
      .post('/api/v1/auth/register')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ name: 'Alice Owner', email: 'alice@example.com', password: 'Password1' });
    expect(regA.status).toBe(201);
    const tokenA = regA.body.accessToken as string;
    const refreshA = regA.body.refreshToken as string;

    // Duplicate email rejected
    const dup = await request(app)
      .post('/api/v1/auth/register')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ name: 'Alice Dup', email: 'ALICE@example.com', password: 'Password1' });
    expect(dup.status).toBe(409);

    // Refresh token cannot be used as access token
    const badBearer = await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${refreshA}`);
    expect(badBearer.status).toBe(401);

    // Create private project for user A
    const projA = await request(app)
      .post('/api/v1/projects')
      .set('authorization', `Bearer ${tokenA}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ name: 'Alice Private Villa', plan: buildTemplate('2bhk') });
    expect(projA.status).toBe(201);
    const projAId = projA.body.project.id as string;

    // Malformed plan rejected by Zod
    const badPlan = await request(app)
      .post('/api/v1/projects')
      .set('authorization', `Bearer ${tokenA}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ name: 'Broken', plan: { rooms: 'nope' } });
    expect(badPlan.status).toBe(400);

    // Register user B
    const regB = await request(app)
      .post('/api/v1/auth/register')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ name: 'Bob Viewer', email: 'bob@example.com', password: 'Password1' });
    expect(regB.status).toBe(201);
    const tokenB = regB.body.accessToken as string;

    // User B cannot export User A's private PDF
    const stealPdf = await request(app)
      .post(`/api/v1/reports/${projAId}/pdf?lang=en`)
      .set('authorization', `Bearer ${tokenB}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({});
    expect(stealPdf.status).toBe(403);

    // Commenting on private/nonexistent project returns 404
    const badComment = await request(app)
      .post(`/api/v1/gallery/${projAId}/comments`)
      .set('authorization', `Bearer ${tokenB}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ text: 'Hello' });
    expect(badComment.status).toBe(404);

    // Logout revokes refresh token
    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ refreshToken: refreshA });
    expect(logout.status).toBe(200);
    const afterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ refreshToken: refreshA });
    expect(afterLogout.status).toBe(401);

    // 5 failed logins lock account
    for (let i = 0; i < 5; i++) {
      const fail = await request(app)
        .post('/api/v1/auth/login')
        .set('x-requested-with', 'XMLHttpRequest')
        .send({ email: 'alice@example.com', password: 'WrongPassword1' });
      expect(fail.status).toBe(401);
    }
    const locked = await request(app)
      .post('/api/v1/auth/login')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ email: 'alice@example.com', password: 'Password1' });
    expect(locked.status).toBe(429);
  });
});
