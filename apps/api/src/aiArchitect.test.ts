import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { bbox, buildTemplate, polygonArea, validatePlan } from '@aih/shared';
import { interpretHomeChat, proposedPlanForTesting } from './aiArchitect';
import { Store } from './db';
import { createApp } from './app';
import { seed } from './seed';

const paraphrases = [
  'the room where i sleep could use a calmer shade',
  'could we try a soft blue on my main sleeping space?',
  'bedrm one feels too plain, warm it up a little',
  'lets make the upstairs bedroom walls feel softer',
  'i want a less harsh colour in the big bedroom',
  'that sleeping room needs a more restful vibe',
  'can we freshen the paint where the bed is?',
  'the master feels a bit cold, change the wall tone',
  'try a gentle muted blue in my first bed room',
  'the bedroom is kinda stark, make the walls gentler',
  'give the main bed space a quieter wall colour',
  'id like the sleeping room to feel more peaceful',
  'can u make the primary room walls a softer blue',
  'the biggest bed room needs a touch of colour',
  'switch the main bedroom away from that white look',
  'same as before but make the second sleeping room feel calmer',
];

describe('AI Architect reasoning and safe proposals', () => {
  const plan = buildTemplate('2bhk');
  const bedrooms = plan.rooms.filter((room) => room.type === 'bedroom');

  it.each(paraphrases)('stages a grounded proposal for a natural request: %s', async (message) => {
    const target = bedrooms[0];
    let capturedPrompt = '';
    const result = await interpretHomeChat({ message, plan, projectId: 'project-live-42', lang: 'en' }, async (prompt) => {
      capturedPrompt = prompt;
      return {
        intent: 'modification',
        reply: `I can make ${target.name} feel calmer.`,
        actions: [{ type: 'set-room-finish', roomId: target.id, wall: '#AFC7D5' }],
      };
    });

    expect(capturedPrompt).toContain(message);
    expect(capturedPrompt).toContain('project-live-42');
    expect(capturedPrompt).toContain(target.id);
    expect(result.proposedPlan?.rooms.find((room) => room.id === target.id)?.materials.wall).toBe('#AFC7D5');
    expect(plan.rooms.find((room) => room.id === target.id)?.materials.wall).not.toBe('#AFC7D5');
    expect(result.changes).toHaveLength(1);
    expect(result.text).toContain('preview only');
  });

  it('carries recent conversational context for incomplete follow-ups', async () => {
    let capturedPrompt = '';
    const result = await interpretHomeChat({
      message: 'a little more muted',
      plan,
      projectId: 'project-follow-up',
      lang: 'en',
      history: [
        { role: 'user', text: 'Could you make Bedroom 1 a calm blue?' },
        { role: 'assistant', text: 'I staged a muted blue preview for Bedroom 1.' },
      ],
    }, async (prompt) => {
      capturedPrompt = prompt;
      return { intent: 'modification', reply: 'I softened the blue in Bedroom 1.', actions: [{ type: 'set-room-finish', roomId: bedrooms[0].id, wall: '#B7C9D4' }] };
    });
    expect(capturedPrompt).toContain('a little more muted');
    expect(capturedPrompt).toContain('Bedroom 1');
    expect(result.proposedPlan?.rooms.find((room) => room.id === bedrooms[0].id)?.materials.wall).toBe('#B7C9D4');
  });

  it('keeps a focused room request below Groq request-size limits', async () => {
    let capturedPrompt = '';
    const kitchen = plan.rooms.find((room) => room.type === 'kitchen')!;
    const result = await interpretHomeChat({ message: 'Make the kitchen bigger.', plan, projectId: plan.id, lang: 'en' }, async (prompt) => {
      capturedPrompt = prompt;
      return { intent: 'question', reply: 'I found the kitchen and its adjacent rooms.', actions: [] };
    });
    const snapshotStart = capturedPrompt.indexOf('Current project snapshot: ') + 'Current project snapshot: '.length;
    const snapshotEnd = capturedPrompt.lastIndexOf('Return strict JSON only');
    const snapshot = JSON.parse(capturedPrompt.slice(snapshotStart, snapshotEnd).trim()) as {
      rooms: Array<{ id: string; name: string; polygon?: unknown }>;
      availableCatalog?: unknown[];
    };

    expect(capturedPrompt.length).toBeLessThan(16_000);
    expect(snapshot.rooms.find((room) => room.id === kitchen.id)?.polygon).toBeDefined();
    expect(snapshot.rooms.find((room) => room.name === 'Bathroom')?.polygon).toBeUndefined();
    expect(snapshot.availableCatalog).toBeUndefined();
    expect(result.source).toBe('groq');
  });

  it('stages multiple compatible changes together without committing either', async () => {
    const second = bedrooms[1];
    const result = await interpretHomeChat({ message: 'make both sleeping rooms more restful', plan, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'modification', reply: 'I prepared matching calming finishes for both bedrooms.', actions: [
        { type: 'set-room-finish', roomId: bedrooms[0].id, wall: '#B7C4B2' },
        { type: 'set-room-finish', roomId: second.id, wall: '#B7C4B2' },
      ],
    }));
    expect(result.proposedPlan?.rooms.find((room) => room.id === bedrooms[0].id)?.materials.wall).toBe('#B7C4B2');
    expect(result.proposedPlan?.rooms.find((room) => room.id === second.id)?.materials.wall).toBe('#B7C4B2');
    expect(plan.rooms.find((room) => room.id === second.id)?.materials.wall).not.toBe('#B7C4B2');
    expect(result.changes).toHaveLength(2);
  });

  it('transfers area from the adjacent dining room into the kitchen without changing the exterior footprint', () => {
    const kitchen = plan.rooms.find((room) => room.type === 'kitchen')!;
    const dining = plan.rooms.find((room) => room.type === 'dining')!;
    const beforeFloorRooms = plan.rooms.filter((room) => room.floor === kitchen.floor);
    const beforeBounds = bbox(beforeFloorRooms.flatMap((room) => room.polygon));
    const beforeArea = beforeFloorRooms.reduce((sum, room) => sum + polygonArea(room.polygon), 0);
    const openingsBefore = plan.openings.length;
    const proposal = proposedPlanForTesting(plan, [{ type: 'resize-room', roomId: kitchen.id, adjacentRoomId: dining.id, deltaM: 0.55 }]);
    const resizedKitchen = proposal.rooms.find((room) => room.id === kitchen.id)!;
    const resizedDining = proposal.rooms.find((room) => room.id === dining.id)!;
    const afterFloorRooms = proposal.rooms.filter((room) => room.floor === kitchen.floor);
    const afterBounds = bbox(afterFloorRooms.flatMap((room) => room.polygon));

    expect(polygonArea(resizedKitchen.polygon)).toBeGreaterThan(polygonArea(kitchen.polygon));
    expect(polygonArea(resizedDining.polygon)).toBeLessThan(polygonArea(dining.polygon));
    expect(polygonArea(resizedKitchen.polygon) + polygonArea(resizedDining.polygon)).toBeCloseTo(
      polygonArea(kitchen.polygon) + polygonArea(dining.polygon), 4,
    );
    expect(afterFloorRooms.reduce((sum, room) => sum + polygonArea(room.polygon), 0)).toBeCloseTo(beforeArea, 4);
    expect(afterBounds.minX).toBeCloseTo(beforeBounds.minX, 4);
    expect(afterBounds.minY).toBeCloseTo(beforeBounds.minY, 4);
    expect(afterBounds.maxX).toBeCloseTo(beforeBounds.maxX, 4);
    expect(afterBounds.maxY).toBeCloseTo(beforeBounds.maxY, 4);
    expect(proposal.openings).toHaveLength(openingsBefore);
    for (const opening of proposal.openings) {
      const wall = proposal.walls.find((candidate) => candidate.id === opening.wallId);
      expect(wall).toBeDefined();
      expect(opening.offset).toBeGreaterThanOrEqual(0);
      expect(opening.offset + opening.width).toBeLessThanOrEqual(Math.hypot(wall!.b.x - wall!.a.x, wall!.b.y - wall!.a.y));
    }
    expect(validatePlan(proposal).overlaps).toBeLessThanOrEqual(validatePlan(plan).overlaps);
  });

  it('supports shrinking a named bedroom into a full-edge adjacent room', () => {
    const target = bedrooms[0];
    const targetBounds = bbox(target.polygon);
    const fullEdgeNeighbors = plan.rooms.filter((room) => {
      if (room.id === target.id || room.floor !== target.floor || room.polygon.length !== 4) return false;
      const bounds = bbox(room.polygon);
      const sameVerticalSpan = Math.abs(targetBounds.minY - bounds.minY) < 0.03 && Math.abs(targetBounds.maxY - bounds.maxY) < 0.03;
      const sameHorizontalSpan = Math.abs(targetBounds.minX - bounds.minX) < 0.03 && Math.abs(targetBounds.maxX - bounds.maxX) < 0.03;
      return (sameVerticalSpan && (Math.abs(targetBounds.minX - bounds.maxX) < 0.03 || Math.abs(targetBounds.maxX - bounds.minX) < 0.03))
        || (sameHorizontalSpan && (Math.abs(targetBounds.minY - bounds.maxY) < 0.03 || Math.abs(targetBounds.maxY - bounds.minY) < 0.03));
    });
    const failures: string[] = [];
    const result = fullEdgeNeighbors.flatMap((neighbor) => {
      try {
        const proposal = proposedPlanForTesting(plan, [{ type: 'resize-room', roomId: target.id, adjacentRoomId: neighbor.id, deltaM: -0.35 }]);
        return [{ neighbor, proposal }];
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
        return [];
      }
    })[0];
    expect(result, failures.join('; ')).toBeDefined();
    expect(polygonArea(result!.proposal.rooms.find((room) => room.id === target.id)!.polygon)).toBeLessThan(polygonArea(target.polygon));
    expect(polygonArea(result!.proposal.rooms.find((room) => room.id === result!.neighbor.id)!.polygon)).toBeGreaterThan(polygonArea(result!.neighbor.polygon));
  });

  it('retains resize follow-up context for “make it a bit bigger”', async () => {
    const kitchen = plan.rooms.find((room) => room.type === 'kitchen')!;
    const dining = plan.rooms.find((room) => room.type === 'dining')!;
    let prompt = '';
    const result = await interpretHomeChat({
      message: 'make it a bit bigger', plan, projectId: 'resize-follow-up', lang: 'en',
      history: [
        { role: 'user', text: 'make kitchen bigger' },
        { role: 'assistant', text: 'I can expand the kitchen into the dining room.' },
      ],
    }, async (currentPrompt) => {
      prompt = currentPrompt;
      return {
        intent: 'modification', reply: 'I prepared a slightly larger kitchen preview.',
        actions: [{ type: 'resize-room', roomId: kitchen.id, adjacentRoomId: dining.id, deltaM: 0.25 }],
      };
    });
    expect(prompt).toContain('make it a bit bigger');
    expect(prompt).toContain('make kitchen bigger');
    expect(result.proposedPlan).not.toBeNull();
    expect(polygonArea(result.proposedPlan!.rooms.find((room) => room.id === kitchen.id)!.polygon)).toBeGreaterThan(polygonArea(kitchen.polygon));
  });

  it.each([
    'make kitchen bigger',
    'give the kitchen more space',
    'expand the kitchen into the dining area',
    'make the kichen a bit bigger',
  ])('offers a measured, uncommitted resize preview for: %s', async (message) => {
    const kitchen = plan.rooms.find((room) => room.type === 'kitchen')!;
    const dining = plan.rooms.find((room) => room.type === 'dining')!;
    let modelContext = '';
    const result = await interpretHomeChat({ message, plan, projectId: 'resize-preview', lang: 'en' }, async (prompt) => {
      modelContext = prompt;
      return {
        intent: 'modification', reply: 'I can expand the kitchen by taking a strip from the adjacent dining room.',
        actions: [{ type: 'resize-room', roomId: kitchen.id, adjacentRoomId: dining.id, deltaM: 0.55 }],
      };
    });

    expect(modelContext).toContain('resize-room');
    expect(modelContext).toContain(dining.id);
    expect(modelContext).toContain(message);
    expect(result.proposedPlan).not.toBeNull();
    expect(result.changes.join(' ')).toMatch(/Kitchen: .*m²/);
    expect(result.changes.join(' ')).toMatch(/Dining: .*m²/);
    expect(result.text).toContain('safely limited');
    expect(result.text).toContain('preview only');
    expect(plan.rooms.find((room) => room.id === kitchen.id)?.polygon).toEqual(kitchen.polygon);
  });

  it('rejects resize requests that name a non-adjacent donor and leaves the plan unchanged', async () => {
    const kitchen = plan.rooms.find((room) => room.type === 'kitchen')!;
    const bedroom = bedrooms[0];
    const result = await interpretHomeChat({ message: 'expand the kitchen into the bedroom', plan, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'modification', reply: 'I will take area from the bedroom.',
      actions: [{ type: 'resize-room', roomId: kitchen.id, adjacentRoomId: bedroom.id, deltaM: 0.55 }],
    }));
    expect(result.proposedPlan).toBeNull();
    expect(result.text).toContain('There is no safe full shared wall');
    expect(plan.rooms.find((room) => room.id === kitchen.id)?.polygon).toEqual(kitchen.polygon);
  });

  it('asks for clarification instead of guessing when the model flags ambiguity', async () => {
    const result = await interpretHomeChat({ message: 'change that room', plan, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'clarification', reply: 'Which bedroom do you mean: Bedroom 1 or Bedroom 2?', actions: [],
    }));
    expect(result.proposedPlan).toBeNull();
    expect(result.text).toContain('Which bedroom');
  });

  it('rejects invented room IDs and unsupported catalog items atomically', async () => {
    const result = await interpretHomeChat({ message: 'add a chair in the bedroom', plan, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'modification', reply: 'I will add the chair.', actions: [
        { type: 'set-room-finish', roomId: 'invented-room', wall: '#AFC7D5' },
        { type: 'add-furniture', catalogId: 'made-up-chair', roomId: bedrooms[0].id },
      ],
    }));
    expect(result.proposedPlan).toBeNull();
    expect(result.text).toContain('not in this project');
  });

  it('does not invent actions when the model output is unavailable or malformed', async () => {
    const unavailable = await interpretHomeChat({ message: 'make my home nicer', plan, projectId: plan.id, lang: 'en' }, async () => null);
    expect(unavailable.proposedPlan).toBeNull();
    expect(unavailable.source).toBe('offline');
    expect(unavailable.text).toContain('have not changed anything');

    const malformed = await interpretHomeChat({ message: 'paint the room', plan, projectId: plan.id, lang: 'en' }, async () => ({ reply: 'done', actions: [{ type: 'run-code', code: 'delete all' }] }));
    expect(malformed.proposedPlan).toBeNull();
  });

  it('supports only existing catalog records and rejects unsafe placements', () => {
    expect(() => proposedPlanForTesting(plan, [{ type: 'add-furniture', catalogId: 'not-real', roomId: bedrooms[0].id }])).toThrow(/does not exist/);
    expect(() => proposedPlanForTesting(plan, [{ type: 'move-furniture', furnitureId: plan.furniture[0].id, x: -20, z: -20 }])).toThrow(/does not fit/);
  });

  it.each([
    { roomType: 'living', catalogId: 'sofa-2', request: 'add a sofa here' },
    { roomType: 'bedroom', catalogId: 'bed-single', request: 'add a bed here' },
  ])('offers a catalog-backed $catalogId choice in the selected room', async ({ roomType, catalogId, request }) => {
    const room = plan.rooms.find((candidate) => candidate.type === roomType)!;
    const focusedPlan = { ...plan, furniture: plan.furniture.filter((item) => item.roomId !== room.id) };
    let prompt = '';
    const result = await interpretHomeChat({
      message: request, plan: focusedPlan, projectId: plan.id, lang: 'en', selection: { roomId: room.id },
    }, async (currentPrompt) => {
      prompt = currentPrompt;
      return {
        intent: 'modification', reply: 'Here are a couple of options.', actions: [],
        furnitureChoice: { action: 'add', roomId: room.id, catalogIds: [catalogId] },
      };
    });

    expect(prompt).toContain(room.id);
    expect(result.proposedPlan).toBeNull();
    expect(result.furnitureChoices).toHaveLength(1);
    expect(result.furnitureChoices?.[0].plan.furniture.some((item) => item.catalogId === catalogId && item.roomId === room.id)).toBe(true);
    expect(focusedPlan.furniture).toHaveLength(plan.furniture.filter((item) => item.roomId !== room.id).length);
  });

  it('removes one uniquely identified sofa as a preview without mutating the current plan', async () => {
    const livingRoom = plan.rooms.find((room) => room.type === 'living')!;
    const emptyLivingPlan = { ...plan, furniture: plan.furniture.filter((item) => item.roomId !== livingRoom.id) };
    const withSofa = proposedPlanForTesting(emptyLivingPlan, [{ type: 'add-furniture', catalogId: 'sofa-2', roomId: livingRoom.id }]);
    const sofa = withSofa.furniture.find((item) => item.catalogId === 'sofa-2')!;
    const result = await interpretHomeChat({
      message: 'remove the selected sofa', plan: withSofa, projectId: plan.id, lang: 'en',
      selection: { roomId: livingRoom.id, furnitureId: sofa.id },
    }, async () => ({
      intent: 'modification', reply: 'I found the selected loveseat.', actions: [{ type: 'remove-furniture', furnitureId: sofa.id }],
    }));

    expect(result.proposedPlan?.furniture.some((item) => item.id === sofa.id)).toBe(false);
    expect(withSofa.furniture.some((item) => item.id === sofa.id)).toBe(true);
    expect(result.changes.join(' ')).toContain(sofa.name);
  });

  it('clarifies an ambiguous request to remove a sofa when multiple sofas match', async () => {
    const livingRoom = plan.rooms.find((room) => room.type === 'living')!;
    const emptyLivingPlan = { ...plan, furniture: plan.furniture.filter((item) => item.roomId !== livingRoom.id) };
    const oneSofa = proposedPlanForTesting(emptyLivingPlan, [{ type: 'add-furniture', catalogId: 'sofa-2', roomId: livingRoom.id }]);
    const twoSofas = proposedPlanForTesting(oneSofa, [{ type: 'add-furniture', catalogId: 'sofa-2', roomId: livingRoom.id }]);
    const sofas = twoSofas.furniture.filter((item) => item.catalogId === 'sofa-2');
    expect(sofas).toHaveLength(2);
    const result = await interpretHomeChat({ message: 'remove a sofa', plan: twoSofas, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'clarification', reply: 'Which sofa should I remove: the first or the second?', actions: [],
    }));

    expect(result.proposedPlan).toBeNull();
    expect(result.changes).toEqual([]);
    expect(result.text).toContain('Which sofa');
    expect(twoSofas.furniture.filter((item) => item.catalogId === 'sofa-2')).toHaveLength(2);
  });

  it('returns questions without mutating the plan', async () => {
    const result = await interpretHomeChat({ message: 'why does this bedroom feel small?', plan, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'question', reply: 'This room has less floor area than the other bedroom in the current plan.', actions: [],
    }));
    expect(result.intent).toBe('question');
    expect(result.proposedPlan).toBeNull();
    expect(result.changes).toEqual([]);
  });

  it('does not claim completion for a requested change with no executable action', async () => {
    const result = await interpretHomeChat({ message: 'make a new room on the second floor', plan, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'modification', reply: 'I can describe a possible extension, but this edit is not supported here.', actions: [],
    }));
    expect(result.proposedPlan).toBeNull();
    expect(result.text).toContain('No edit was applied or saved');
  });

  it('stages supported furniture moves and undo as separate conversational actions', async () => {
    const furniture = plan.furniture.find((item) => item.roomId === bedrooms[0].id);
    expect(furniture).toBeDefined();
    const result = await interpretHomeChat({ message: 'nudge the bed toward the open side', plan, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'modification', reply: 'I prepared a small bed repositioning.', actions: [{ type: 'move-furniture', furnitureId: furniture!.id, x: furniture!.position.x, z: furniture!.position.z, rotation: furniture!.rotation + 0.1 }],
    }));
    expect(result.proposedPlan, result.text).not.toBeNull();

    const undoResult = await interpretHomeChat({ message: 'actually undo that', plan, projectId: plan.id, lang: 'en' }, async () => ({
      intent: 'modification', reply: 'I can undo the last edit.', actions: [{ type: 'undo' }],
    }));
    expect(undoResult.undo).toBe(true);
    expect(undoResult.proposedPlan).toBeNull();
  });

  it('persists a confirmed supported AI proposal and reloads the edited project', async () => {
    const db = new Store();
    await seed(db);
    const app = createApp(db);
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
      .send({ name: 'Architect preview persistence', plan });
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;
    const target = bedrooms[0];
    const proposed = await interpretHomeChat({
      message: 'the main sleeping room could feel calmer', plan, projectId, lang: 'en',
    }, async () => ({
      intent: 'modification', reply: 'I staged a softer wall tone.',
      actions: [{ type: 'set-room-finish', roomId: target.id, wall: '#AFC7D5' }],
    }));
    expect(proposed.proposedPlan).not.toBeNull();

    const saved = await request(app)
      .put(`/api/v1/projects/${projectId}/autosave`)
      .set('authorization', `Bearer ${token}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ plan: proposed.proposedPlan });
    expect(saved.status).toBe(200);
    const reloaded = await request(app).get(`/api/v1/projects/${projectId}`).set('authorization', `Bearer ${token}`);
    expect(reloaded.status).toBe(200);
    expect(reloaded.body.project.plan.rooms.find((room: { id: string }) => room.id === target.id).materials.wall).toBe('#AFC7D5');
  });

  it('persists an applied furniture choice and reloads it from the project', async () => {
    const db = new Store();
    await seed(db);
    const app = createApp(db);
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
      .send({ name: 'Furniture choice persistence', plan });
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;
    const livingRoom = plan.rooms.find((room) => room.type === 'living')!;
    const focusedPlan = { ...plan, furniture: plan.furniture.filter((item) => item.roomId !== livingRoom.id) };
    const choice = await interpretHomeChat({
      message: 'add a sofa to the living room', plan: focusedPlan, projectId, lang: 'en', selection: { roomId: livingRoom.id },
    }, async () => ({
      intent: 'modification', reply: 'Choose a sofa.', actions: [],
      furnitureChoice: { action: 'add', roomId: livingRoom.id, catalogIds: ['sofa-2'] },
    }));
    const proposal = choice.furnitureChoices?.[0].plan;
    expect(proposal).toBeDefined();

    const saved = await request(app)
      .put(`/api/v1/projects/${projectId}/autosave`)
      .set('authorization', `Bearer ${token}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ plan: proposal });
    expect(saved.status).toBe(200);
    const reloaded = await request(app).get(`/api/v1/projects/${projectId}`).set('authorization', `Bearer ${token}`);
    expect(reloaded.status).toBe(200);
    expect(reloaded.body.project.plan.furniture.some((item: { catalogId: string; roomId?: string }) => item.catalogId === 'sofa-2' && item.roomId === livingRoom.id)).toBe(true);
  });

  it('persists an applied resized plan and reloads both affected room geometries', async () => {
    const db = new Store();
    await seed(db);
    const app = createApp(db);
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
      .send({ name: 'Room resize persistence', plan });
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as string;
    const kitchen = plan.rooms.find((room) => room.type === 'kitchen')!;
    const dining = plan.rooms.find((room) => room.type === 'dining')!;
    const proposal = proposedPlanForTesting(plan, [{ type: 'resize-room', roomId: kitchen.id, adjacentRoomId: dining.id, deltaM: 0.55 }]);

    const saved = await request(app)
      .put(`/api/v1/projects/${projectId}/autosave`)
      .set('authorization', `Bearer ${token}`)
      .set('x-requested-with', 'XMLHttpRequest')
      .send({ plan: proposal });
    expect(saved.status).toBe(200);
    const reloaded = await request(app).get(`/api/v1/projects/${projectId}`).set('authorization', `Bearer ${token}`);
    expect(reloaded.status).toBe(200);
    const persistedKitchen = reloaded.body.project.plan.rooms.find((room: { id: string }) => room.id === kitchen.id);
    const persistedDining = reloaded.body.project.plan.rooms.find((room: { id: string }) => room.id === dining.id);
    expect(polygonArea(persistedKitchen.polygon)).toBeGreaterThan(polygonArea(kitchen.polygon));
    expect(polygonArea(persistedDining.polygon)).toBeLessThan(polygonArea(dining.polygon));
  });
});
