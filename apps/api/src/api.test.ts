import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildTemplate } from '@aih/shared';
import { Store } from './db';
import { createApp } from './app';
import { seed } from './seed';

async function boot() {
  const db = new Store();
  await seed(db);
  return createApp(db);
}

describe('api', () => {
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

    const saved = await request(app)
      .put(`/api/v1/projects/${id}/autosave`)
      .set('authorization', `Bearer ${token}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ plan: buildTemplate('1bhk') });
    expect(saved.status).toBe(200);
    expect(saved.body.ok).toBe(true);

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
});
