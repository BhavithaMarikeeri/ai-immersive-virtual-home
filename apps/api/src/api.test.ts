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
  it('health, login, and project round-trip', async () => {
    const app = await boot();
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ email: 'demo@aifuture.home', password: 'Demo@12345' });
    expect(login.status).toBe(200);
    const token = login.body.accessToken as string;
    expect(token).toBeTruthy();

    const created = await request(app)
      .post('/api/v1/projects')
      .set('authorization', `Bearer ${token}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ name: 'Test home', plan: buildTemplate('studio') });
    expect(created.status).toBe(201);

    const list = await request(app).get('/api/v1/projects').set('authorization', `Bearer ${token}`);
    expect(list.body.projects.length).toBeGreaterThan(0);

    const plan = await request(app)
      .post('/api/v1/ai/generate-plan')
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ plotWidth: 10, plotDepth: 12, floors: 1, bhk: 2, facing: 'S', vastu: false, budget: 8000000 });
    expect(plan.status).toBe(200);
    expect(plan.body.plan.rooms.length).toBeGreaterThan(3);
    expect(plan.body.source).toBe('rules');
  });
});
