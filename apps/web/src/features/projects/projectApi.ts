import { buildTemplate, type PlanDocument, type ProjectRecord } from '@aih/shared';
import { api } from '@/lib/api';
import { readGuestProjects, writeGuestProjects } from '@/store/planStore';

export async function listProjects(isGuest: boolean): Promise<ProjectRecord[]> {
  if (isGuest) return readGuestProjects();
  const res = await api<{ projects: ProjectRecord[] }>('/api/v1/projects');
  return res.projects;
}

export async function getProject(id: string, isGuest: boolean): Promise<ProjectRecord> {
  if (isGuest) {
    const found = readGuestProjects().find((p) => p.id === id);
    if (!found) throw new Error('Guest project not found');
    return found;
  }
  const res = await api<{ project: ProjectRecord }>(`/api/v1/projects/${id}`);
  return res.project;
}

export async function createProject(
  input: { name: string; plan: PlanDocument; tags?: string[] },
  isGuest: boolean,
): Promise<ProjectRecord> {
  if (isGuest) {
    const now = new Date().toISOString();
    const record: ProjectRecord = {
      id: `guest_${Date.now().toString(36)}`,
      userId: 'guest',
      name: input.name,
      createdAt: now,
      updatedAt: now,
      tags: input.tags ?? ['guest'],
      favourite: false,
      shareToken: `guest_${Date.now().toString(36)}`,
      isPublic: false,
      likes: 0,
      plan: input.plan,
      versions: [],
    };
    const next = [record, ...readGuestProjects()];
    writeGuestProjects(next);
    return record;
  }
  const res = await api<{ project: ProjectRecord }>('/api/v1/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.project;
}

export async function autosaveProject(
  id: string,
  payload: { plan: PlanDocument; name?: string; thumbnail?: string },
  isGuest: boolean,
): Promise<void> {
  if (isGuest) {
    const list = readGuestProjects();
    const next = list.map((p) =>
      p.id === id ? { ...p, plan: payload.plan, name: payload.name ?? p.name, updatedAt: new Date().toISOString() } : p,
    );
    writeGuestProjects(next);
    return;
  }
  await api(`/api/v1/projects/${id}/autosave`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function patchProject(
  id: string,
  patch: {
    name?: string;
    tags?: string[];
    favourite?: boolean;
    isPublic?: boolean;
    plan?: PlanDocument;
    snapshot?: boolean;
    note?: string;
  },
  isGuest: boolean,
): Promise<ProjectRecord> {
  if (isGuest) {
    const list = readGuestProjects();
    let updated: ProjectRecord | null = null;
    const next = list.map((p) => {
      if (p.id !== id) return p;
      const versions = patch.snapshot
        ? [...p.versions, { id: `v_${Date.now().toString(36)}`, at: new Date().toISOString(), note: patch.note ?? 'snapshot', plan: p.plan }].slice(-20)
        : p.versions;
      updated = {
        ...p,
        name: patch.name ?? p.name,
        tags: patch.tags ?? p.tags,
        favourite: patch.favourite ?? p.favourite,
        isPublic: patch.isPublic ?? p.isPublic,
        plan: patch.plan ?? p.plan,
        versions,
        updatedAt: new Date().toISOString(),
      };
      return updated;
    });
    writeGuestProjects(next);
    if (!updated) throw new Error('Project not found');
    return updated;
  }
  const res = await api<{ project: ProjectRecord }>(`/api/v1/projects/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return res.project;
}

export async function duplicateProject(id: string, isGuest: boolean): Promise<ProjectRecord> {
  if (isGuest) {
    const src = readGuestProjects().find((p) => p.id === id);
    if (!src) throw new Error('Project not found');
    const copy: ProjectRecord = {
      ...src,
      id: `guest_${Date.now().toString(36)}`,
      name: `${src.name} copy`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      versions: [],
    };
    writeGuestProjects([copy, ...readGuestProjects()]);
    return copy;
  }
  const res = await api<{ project: ProjectRecord }>(`/api/v1/projects/${id}/duplicate`, { method: 'POST' });
  return res.project;
}

export async function deleteProject(id: string, isGuest: boolean): Promise<void> {
  if (isGuest) {
    const filtered = readGuestProjects().filter((p) => p.id !== id);
    writeGuestProjects(filtered.length ? filtered : [{ ...readGuestProjects()[0], id: 'guest_starter', plan: buildTemplate('2bhk') }]);
    return;
  }
  await api(`/api/v1/projects/${id}`, { method: 'DELETE' });
}

export async function restoreProjectVersion(id: string, versionId: string, isGuest: boolean): Promise<ProjectRecord> {
  if (isGuest) {
    const list = readGuestProjects();
    let out: ProjectRecord | null = null;
    const next = list.map((p) => {
      if (p.id !== id) return p;
      const v = p.versions.find((ver) => ver.id === versionId);
      if (!v) return p;
      out = { ...p, plan: v.plan, updatedAt: new Date().toISOString() };
      return out;
    });
    writeGuestProjects(next);
    if (!out) throw new Error('Version not found');
    return out;
  }
  const res = await api<{ project: ProjectRecord }>(`/api/v1/projects/${id}/restore`, {
    method: 'POST',
    body: JSON.stringify({ versionId }),
  });
  return res.project;
}
