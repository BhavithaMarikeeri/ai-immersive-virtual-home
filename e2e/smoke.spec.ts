import { test, expect } from '@playwright/test';

test('main flow: landing, editor, 3D viewer, walkthrough, reports', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('aih-tour-done', '1');
    sessionStorage.setItem('aih-intro-seen', '1');
  });
  await page.reload();

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/editor');
  await expect(page.getByRole('button', { name: 'Generate 3D' })).toBeVisible();

  await page.goto('/viewer');
  await expect(page.getByText('Walk Inside')).toBeVisible();

  await page.goto('/walkthrough');
  await expect(page.getByText('Walkthrough Controls')).toBeVisible();
  await page.getByRole('button', { name: 'Furniture Edit' }).click();
  await expect(page.getByText('Furniture Editor')).toBeVisible();
  await page.getByRole('button', { name: 'Paint', exact: true }).click();
  await expect(page.getByText('Paint & Finish Studio')).toBeVisible();
  await page.getByRole('button', { name: 'Walk', exact: true }).click();

  await page.goto('/analysis');
  await expect(page.getByText('Sun & Environment')).toBeVisible();

  await page.goto('/reports');
  await expect(page.getByText('English PDF')).toBeVisible();

  expect(errors).toEqual([]);
});

test('AI Architect previews conversational edits and only changes the plan after Apply', async ({ page }) => {
  const chatRequests: Array<{ plan: { rooms: Array<{ id: string; type: string; materials: { wall: string } }> }; message: string }> = [];
  await page.route('**/api/v1/ai/chat', async (route) => {
    const request = route.request().postDataJSON() as { plan: typeof chatRequests[number]['plan']; message: string };
    chatRequests.push(request);
    const target = request.plan.rooms.find((room) => room.type === 'bedroom');
    const proposal = structuredClone(request.plan);
    const proposedTarget = proposal.rooms.find((room) => room.id === target?.id);
    if (proposedTarget) proposedTarget.materials.wall = '#123456';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(chatRequests.length < 3
        ? { text: 'I prepared a calmer bedroom finish. Preview only.', intent: 'modification', proposedPlan: proposal, changes: ['Bedroom wall paint #123456'], undo: false, source: 'groq', offline: false }
        : { text: 'The bedroom now has the confirmed finish in the current plan.', intent: 'question', proposedPlan: null, changes: [], undo: false, source: 'groq', offline: false }),
    });
  });

  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('aih-tour-done', '1');
    sessionStorage.setItem('aih-intro-seen', '1');
  });
  await page.reload();
  await page.goto('/editor');
  await page.getByRole('button', { name: 'Open AI Architect' }).click();
  const input = page.getByPlaceholder('Ask anything about your home or describe a change…');

  await input.fill('my bedrm feels kinda cold, try a softer colour');
  await input.press('Enter');
  await expect(page.getByText('Preview only · not applied or saved')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await input.fill('actually make the bedroom feel calmer');
  await input.press('Enter');
  await expect(page.getByText('Preview only · not applied or saved')).toBeVisible();
  await page.getByRole('button', { name: 'Apply & Save' }).click();
  await expect(page.getByText(/Applied to the current plan/)).toBeVisible();

  await input.fill('what finish is on that bedroom now?');
  await input.press('Enter');
  await expect(page.getByText('The bedroom now has the confirmed finish in the current plan.')).toBeVisible();
  expect(chatRequests).toHaveLength(3);
  expect(chatRequests[0].plan.rooms.find((room) => room.type === 'bedroom')?.materials.wall)
    .toBe(chatRequests[1].plan.rooms.find((room) => room.type === 'bedroom')?.materials.wall);
  expect(chatRequests[2].plan.rooms.find((room) => room.type === 'bedroom')?.materials.wall).toBe('#123456');
});

test('AI Architect offers furniture choices, cancels safely, and applies the selected option', async ({ page }) => {
  type RequestPlan = {
    rooms: Array<{ id: string; name: string; type: string; floor: number }>;
    furniture: Array<{
      id: string; catalogId: string; name: string; category: string; procedural: string; floor: number; roomId?: string;
      position: { x: number; y: number; z: number }; rotation: number; scale: { x: number; y: number; z: number };
      dimensions: { w: number; d: number; h: number }; material: string; color: string; price: number; locked: boolean;
    }>;
  };
  const chatRequests: Array<{ plan: RequestPlan; message: string }> = [];
  await page.route('**/api/v1/ai/chat', async (route) => {
    const request = route.request().postDataJSON() as { plan: RequestPlan; message: string };
    chatRequests.push(request);
    if (/check the room/i.test(request.message)) {
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ text: 'I can see the selected sofa in the current plan.', intent: 'question', proposedPlan: null, changes: [], undo: false, source: 'groq', offline: false }),
      });
      return;
    }
    const livingRoom = request.plan.rooms.find((room) => room.type === 'living')!;
    const proposal = structuredClone(request.plan);
    const template = proposal.furniture[0];
    proposal.furniture.push({
      ...template, id: 'e2e-selected-sofa', catalogId: 'sofa-2', name: '2-seater loveseat', category: 'seating',
      roomId: livingRoom.id, floor: livingRoom.floor, position: { x: 1, y: 0, z: 1 },
      dimensions: { w: 1.5, d: 0.85, h: 0.82 }, material: 'fabric', color: '#D9C7B0', price: 28000, locked: false,
    });
    const choice = {
      catalogId: 'sofa-2', name: '2-seater loveseat', category: 'seating', price: 28000,
      plan: proposal, changes: [`Add 2-seater loveseat to ${livingRoom.name}`],
    };
    await route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({
        text: 'Choose a sofa to preview; nothing changes until you apply it.', intent: 'modification',
        proposedPlan: null, changes: [], furnitureChoices: [choice], undo: false, source: 'groq', offline: false,
      }),
    });
  });

  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('aih-tour-done', '1');
    sessionStorage.setItem('aih-intro-seen', '1');
  });
  await page.reload();
  await page.goto('/editor');
  await page.getByRole('button', { name: 'Open AI Architect' }).click();
  const input = page.getByPlaceholder('Ask anything about your home or describe a change…');

  await input.fill('add a sofa to the living room');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Choose 2-seater loveseat' }).click();
  await expect(page.getByText('Preview only · not applied or saved')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await input.fill('add a sofa to the living room');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Choose 2-seater loveseat' }).last().click();
  await expect(page.getByRole('button', { name: 'Apply & Save' })).toBeVisible();
  await page.getByRole('button', { name: 'Apply & Save' }).click();
  await expect(page.getByText(/Applied to the current plan|Applied and saving to your project/)).toBeVisible();

  await input.fill('check the room now');
  await input.press('Enter');
  await expect(page.getByText('I can see the selected sofa in the current plan.')).toBeVisible();
  expect(chatRequests).toHaveLength(3);
  expect(chatRequests[0].plan.furniture.some((item) => item.id === 'e2e-selected-sofa')).toBe(false);
  expect(chatRequests[1].plan.furniture.some((item) => item.id === 'e2e-selected-sofa')).toBe(false);
  expect(chatRequests[2].plan.furniture.some((item) => item.id === 'e2e-selected-sofa')).toBe(true);
});

test('AI Architect previews a room resize, cancels without changing geometry, applies, and can undo it', async ({ page }) => {
  type RequestPlan = { rooms: Array<{ id: string; type: string; polygon: Array<{ x: number; y: number }> }> };
  const chatRequests: Array<{ plan: RequestPlan; message: string }> = [];
  const area = (polygon: Array<{ x: number; y: number }>) => Math.abs(polygon.reduce((sum, point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2);
  await page.route('**/api/v1/ai/chat', async (route) => {
    const request = route.request().postDataJSON() as { plan: RequestPlan; message: string };
    chatRequests.push(request);
    const proposal = structuredClone(request.plan);
    const kitchen = proposal.rooms.find((room) => room.type === 'kitchen');
    const dining = proposal.rooms.find((room) => room.type === 'dining');
    let body;
    if (chatRequests.length <= 2 && kitchen && dining) {
      const kitchenBefore = kitchen.polygon;
      const diningBefore = dining.polygon;
      const kitchenMinX = Math.min(...kitchenBefore.map((point) => point.x));
      const diningMaxX = Math.max(...diningBefore.map((point) => point.x));
      const delta = Math.abs(kitchenMinX - diningMaxX) < 0.03 ? 0.15 : 0;
      if (delta) {
        kitchen.polygon = kitchen.polygon.map((point) => Math.abs(point.x - kitchenMinX) < 1e-3 ? { ...point, x: point.x - delta } : point);
        dining.polygon = dining.polygon.map((point) => Math.abs(point.x - diningMaxX) < 1e-3 ? { ...point, x: point.x - delta } : point);
      }
      body = {
        text: 'I staged a kitchen expansion for preview only.', intent: 'modification', proposedPlan: proposal,
        changes: [`Kitchen: ${area(kitchenBefore).toFixed(1)} → ${area(kitchen.polygon).toFixed(1)} m²`, `Dining: ${area(diningBefore).toFixed(1)} → ${area(dining.polygon).toFixed(1)} m²`],
        undo: false, source: 'groq', offline: false,
      };
    } else {
      body = { text: 'I checked the current room geometry.', intent: 'question', proposedPlan: null, changes: [], undo: false, source: 'groq', offline: false };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('aih-tour-done', '1');
    sessionStorage.setItem('aih-intro-seen', '1');
  });
  await page.reload();
  await page.goto('/editor');
  await page.getByRole('button', { name: 'Open AI Architect' }).click();
  const input = page.getByPlaceholder('Ask anything about your home or describe a change…');

  await input.fill('make kitchen bigger');
  await input.press('Enter');
  await expect(page.getByRole('button', { name: 'Apply & Save' })).toBeVisible();
  await expect(page.getByText(/Kitchen: .*m²/)).toBeVisible();
  await expect(page.getByText(/Dining: .*m²/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await input.fill('give the kitchen more space');
  await input.press('Enter');
  await expect(page.getByRole('button', { name: 'Apply & Save' })).toBeVisible();
  await expect(page.getByText('Preview canceled; no changes were applied.')).toBeVisible();
  await page.getByRole('button', { name: 'Apply & Save' }).last().click();
  await expect(page.getByText(/Applied to the current plan/)).toBeVisible();

  await input.fill('did the kitchen get larger?');
  await input.press('Enter');
  await expect(page.getByText('I checked the current room geometry.')).toBeVisible();
  const initialKitchen = chatRequests[0].plan.rooms.find((room) => room.type === 'kitchen')!;
  const appliedKitchen = chatRequests[2].plan.rooms.find((room) => room.id === initialKitchen.id)!;
  expect(area(appliedKitchen.polygon)).toBeGreaterThan(area(initialKitchen.polygon));

  await page.getByRole('button', { name: 'Undo edit' }).last().click();
  await input.fill('check the kitchen after undo');
  await input.press('Enter');
  await expect(page.getByText('I checked the current room geometry.').last()).toBeVisible();
  const undoneKitchen = chatRequests[3].plan.rooms.find((room) => room.id === initialKitchen.id)!;
  expect(area(undoneKitchen.polygon)).toBeCloseTo(area(initialKitchen.polygon), 4);
});
