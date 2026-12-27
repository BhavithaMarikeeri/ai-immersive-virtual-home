import { create } from 'zustand';
import { buildTemplate, type PlanDocument, type ProjectRecord } from '@aih/shared';

const GUEST_PROJECTS_KEY = 'aih-guest-projects';

export function readGuestProjects(): ProjectRecord[] {
  try {
    const raw = localStorage.getItem(GUEST_PROJECTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    /* ignore malformed cache */
  }
  const starter = buildTemplate('2bhk');
  const now = new Date().toISOString();
  const initial: ProjectRecord = {
    id: 'guest_starter_2bhk',
    userId: 'guest',
    name: starter.name,
    createdAt: now,
    updatedAt: now,
    tags: ['sample', 'guest'],
    favourite: true,
    shareToken: 'guest_preview',
    isPublic: false,
    likes: 0,
    plan: starter,
    versions: [],
  };
  localStorage.setItem(GUEST_PROJECTS_KEY, JSON.stringify([initial]));
  return [initial];
}

export function writeGuestProjects(list: ProjectRecord[]): void {
  localStorage.setItem(GUEST_PROJECTS_KEY, JSON.stringify(list));
}

interface PlanState {
  projectId: string | null;
  projectName: string;
  plan: PlanDocument;
  previewPlan: PlanDocument | null;
  past: PlanDocument[];
  future: PlanDocument[];
  dirty: boolean;
  saving: boolean;
  lastSavedAt: string | null;
  selectedRoomId: string | null;
  selectedWallId: string | null;
  selectedFurnitureId: string | null;
  activeFloor: number;
  setProjectMeta: (id: string | null, name: string) => void;
  loadPlan: (plan: PlanDocument, projectId?: string | null, projectName?: string) => void;
  setPlan: (next: PlanDocument, pushHistory?: boolean) => void;
  setPreviewPlan: (next: PlanDocument | null) => void;
  updatePlan: (updater: (curr: PlanDocument) => PlanDocument, pushHistory?: boolean) => void;
  undo: () => void;
  redo: () => void;
  setDirty: (dirty: boolean) => void;
  setSaving: (saving: boolean) => void;
  markSaved: () => void;
  selectRoom: (id: string | null) => void;
  selectWall: (id: string | null) => void;
  selectFurniture: (id: string | null) => void;
  setActiveFloor: (floor: number) => void;
}

export const usePlanStore = create<PlanState>((set, get) => ({
  projectId: null,
  projectName: '2 BHK',
  plan: buildTemplate('2bhk'),
  previewPlan: null,
  past: [],
  future: [],
  dirty: false,
  saving: false,
  lastSavedAt: null,
  selectedRoomId: null,
  selectedWallId: null,
  selectedFurnitureId: null,
  activeFloor: 0,
  setProjectMeta: (projectId, projectName) => set({ projectId, projectName }),
  loadPlan: (plan, projectId = null, projectName) =>
    set({
      plan,
      previewPlan: null,
      projectId,
      projectName: projectName ?? plan.name,
      past: [],
      future: [],
      dirty: false,
      selectedRoomId: null,
      selectedWallId: null,
      selectedFurnitureId: null,
      activeFloor: 0,
    }),
  setPlan: (next, pushHistory = true) => {
    const curr = get().plan;
    set((s) => ({
      plan: next,
      previewPlan: null,
      past: pushHistory ? [...s.past.slice(-60), curr] : s.past,
      future: pushHistory ? [] : s.future,
      dirty: true,
    }));
  },
  setPreviewPlan: (previewPlan) => set({ previewPlan }),
  updatePlan: (updater, pushHistory = true) => {
    const curr = get().plan;
    const next = updater(curr);
    if (next === curr) return;
    get().setPlan(next, pushHistory);
  },
  undo: () => {
    const { past, plan, future } = get();
    if (!past.length) return;
    const prev = past[past.length - 1];
    set({ plan: prev, previewPlan: null, past: past.slice(0, -1), future: [plan, ...future], dirty: true });
  },
  redo: () => {
    const { past, plan, future } = get();
    if (!future.length) return;
    const next = future[0];
    set({ plan: next, previewPlan: null, past: [...past, plan], future: future.slice(1), dirty: true });
  },
  setDirty: (dirty) => set({ dirty }),
  setSaving: (saving) => set({ saving }),
  markSaved: () => set({ dirty: false, saving: false, lastSavedAt: new Date().toISOString() }),
  selectRoom: (selectedRoomId) => set({ selectedRoomId, selectedWallId: null, selectedFurnitureId: null }),
  selectWall: (selectedWallId) => set({ selectedWallId, selectedRoomId: null, selectedFurnitureId: null }),
  selectFurniture: (selectedFurnitureId) => set({ selectedFurnitureId, selectedRoomId: null, selectedWallId: null }),
  setActiveFloor: (activeFloor) => set({ activeFloor }),
}));
