import { CATALOG, COST_RATES, buildTemplate, type ProjectRecord, type Role, type UserPublic } from '@aih/shared';
import { store, type Store } from './db';
import { hashPassword } from './auth';
import { log } from './log';

const prefs: UserPublic['prefs'] = { lang: 'en', theme: 'dark', units: 'metric', reducedMotion: false, graphics: 'high' };

async function ensureUser(db: Store, input: { id: string; name: string; email: string; password: string; role: Role }) {
  const existing = await db.find<{ id: string; email: string }>('users', (u) => u.email === input.email);
  if (existing) return existing.id;
  await db.insert('users', {
    id: input.id,
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    role: input.role,
    prefs,
    createdAt: new Date().toISOString(),
    failedLogins: 0,
  });
  return input.id;
}

export async function seed(db: Store = store): Promise<void> {
  const adminId = await ensureUser(db, { id: 'user_admin', name: 'Asha Admin', email: 'admin@aifuture.home', password: 'Admin@12345', role: 'admin' });
  const demoId = await ensureUser(db, { id: 'user_demo', name: 'Dev Demo', email: 'demo@aifuture.home', password: 'Demo@12345', role: 'designer' });
  const catalog = await db.all('catalog');
  if (!catalog.length) {
    for (const item of CATALOG) await db.insert('catalog', { id: item.sku, ...item });
  }
  const rates = await db.all('rates');
  if (!rates.length) {
    for (const rate of COST_RATES) await db.insert('rates', { ...rate });
  }
  const projects = await db.all<{ id: string }>('projects');
  if (!projects.length) {
    const samples = ['2bhk', 'vastu', 'duplex'].map((id, index) => {
      const plan = buildTemplate(id);
      const now = new Date().toISOString();
      const record: ProjectRecord = {
        id: `project_${id}`,
        userId: index === 2 ? adminId : demoId,
        name: plan.name,
        createdAt: now,
        updatedAt: now,
        tags: index === 1 ? ['vastu', 'sample'] : ['sample'],
        favourite: index === 0,
        shareToken: `share_${id}_demo`,
        isPublic: true,
        likes: 3 + index,
        plan,
        versions: [],
      };
      return record;
    });
    for (const project of samples) await db.insert('projects', project);
  }
  log.info('seed complete — admin@aifuture.home / Admin@12345 and demo@aifuture.home / Demo@12345');
}

const isDirect = process.argv[1]?.includes('seed');
if (isDirect) {
  await store.connect();
  await seed(store);
  process.exit(0);
}
