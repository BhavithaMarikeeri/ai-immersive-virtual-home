import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Footprints,
  Grid,
  History,
  List,
  Plus,
  Search,
  Share2,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { buildTemplate, templateInputs, type PlanDocument, type ProjectRecord } from '@aih/shared';
import { Badge, Button, EmptyState, GlassCard, Input, Modal, Select, Skeleton } from '@/components/ui';
import {
  createProject,
  deleteProject,
  duplicateProject,
  getProject,
  listProjects,
  patchProject,
  restoreProjectVersion,
} from '@/features/projects/projectApi';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';

function MiniPlanThumb({ plan }: { plan?: PlanDocument }) {
  if (!plan?.rooms?.length) {
    return (
      <div className="h-28 rounded-xl bg-white/5 border border-line flex items-center justify-center text-xs text-mute">
        Floor Plan Preview
      </div>
    );
  }
  const w = Math.max(4, plan.plot.width);
  const d = Math.max(4, plan.plot.depth);
  return (
    <svg viewBox={`-0.4 -0.4 ${w + 0.8} ${d + 0.8}`} className="w-full h-28 rounded-xl bg-[#0c1424] border border-line p-2">
      {plan.rooms
        .filter((r) => r.floor === 0)
        .map((r) => (
          <polygon
            key={r.id}
            points={r.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="rgba(232,184,109,0.12)"
            stroke="#2EE6D6"
            strokeWidth={0.08}
          />
        ))}
    </svg>
  );
}

export function DashboardPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const guest = useAuthStore((s) => s.guest);
  const isGuest = !user && (guest || true);
  const loadPlan = usePlanStore((s) => s.loadPlan);

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'name'>('updated');
  const [onlyFav, setOnlyFav] = useState(false);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [newOpen, setNewOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectRecord | null>(null);
  const [renameVal, setRenameVal] = useState('');
  const [historyProject, setHistoryProject] = useState<ProjectRecord | null>(null);
  const [shareProject, setShareProject] = useState<ProjectRecord | null>(null);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects', user?.id ?? 'guest'],
    queryFn: () => listProjects(!user),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => (!onlyFav || p.favourite) && (!q || p.name.toLowerCase().includes(q) || p.tags.some((tg) => tg.toLowerCase().includes(q))))
      .sort((a, b) => (sortBy === 'name' ? a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt)));
  }, [projects, search, onlyFav, sortBy]);

  async function openIn(project: ProjectRecord, route: '/editor' | '/viewer' | '/walkthrough') {
    try {
      const full = project.plan?.rooms ? project : await getProject(project.id, !user);
      loadPlan(full.plan, full.id, full.name);
      navigate(route);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to open project');
    }
  }

  async function handleCreateTemplate(templateId: string) {
    try {
      const plan = buildTemplate(templateId);
      const created = await createProject({ name: plan.name, plan, tags: [templateId] }, !user);
      await qc.invalidateQueries({ queryKey: ['projects'] });
      loadPlan(created.plan, created.id, created.name);
      setNewOpen(false);
      toast.success(`Created "${created.name}"`);
      navigate('/editor');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Create failed');
    }
  }

  async function handleDelete(project: ProjectRecord) {
    try {
      const full = project.plan?.rooms ? project : await getProject(project.id, !user);
      await deleteProject(project.id, !user);
      await qc.invalidateQueries({ queryKey: ['projects'] });
      toast((toastObj) => (
        <div className="flex items-center gap-3 text-xs">
          <span>Deleted "{project.name}"</span>
          <button
            type="button"
            className="text-gold font-semibold hover:underline"
            onClick={async () => {
              toast.dismiss(toastObj.id);
              await createProject({ name: full.name, plan: full.plan, tags: full.tags }, !user);
              await qc.invalidateQueries({ queryKey: ['projects'] });
              toast.success('Restored');
            }}
          >
            Undo
          </button>
        </div>
      ));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  async function handleImportJson(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as PlanDocument;
      if (!parsed?.rooms || !parsed?.plot) throw new Error('Invalid project JSON');
      const created = await createProject({ name: parsed.name || 'Imported Home', plan: parsed, tags: ['imported'] }, !user);
      await qc.invalidateQueries({ queryKey: ['projects'] });
      loadPlan(created.plan, created.id, created.name);
      toast.success('Imported floor plan');
      navigate('/editor');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid JSON file');
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-foam">{t('dash.title')}</h1>
          <p className="text-xs text-mute">
            {isGuest ? 'Guest local storage mode (sign in anytime to sync & migrate).' : `Signed in as ${user?.email}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer inline-flex items-center gap-2 glass rounded-xl px-3.5 h-10 text-xs hover:border-gold/50">
            <Upload className="w-3.5 h-3.5 text-teal" />
            <span>Import JSON</span>
            <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => void handleImportJson(e.target.files?.[0])} />
          </label>
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setNewOpen(true)}>
            {t('dash.new')}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <GlassCard padding="sm" className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-mute absolute left-3 top-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('dash.search')}
            className="w-full rounded-xl border border-line bg-white/5 pl-9 pr-3 py-2 text-sm text-foam focus:border-teal focus:outline-none"
          />
        </div>
        <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'updated' | 'name')} className="w-40">
          <option value="updated">Latest edited</option>
          <option value="name">Name (A–Z)</option>
        </Select>
        <Button variant={onlyFav ? 'primary' : 'glass'} size="sm" onClick={() => setOnlyFav((v) => !v)} icon={<Star className="w-3.5 h-3.5" />}>
          {t('dash.fav')}
        </Button>
        <div className="flex rounded-xl border border-line overflow-hidden">
          <button type="button" onClick={() => setView('grid')} className={`p-2 ${view === 'grid' ? 'bg-white/10 text-gold' : 'text-mute'}`} aria-label="Grid view">
            <Grid className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setView('list')} className={`p-2 ${view === 'list' ? 'bg-white/10 text-gold' : 'text-mute'}`} aria-label="List view">
            <List className="w-4 h-4" />
          </button>
        </div>
      </GlassCard>

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No projects match"
          body={t('dash.empty')}
          action={
            <Button variant="primary" onClick={() => setNewOpen(true)}>
              {t('dash.new')}
            </Button>
          }
        />
      ) : (
        <div className={view === 'grid' ? 'grid sm:grid-cols-2 lg:grid-cols-3 gap-5' : 'space-y-3'}>
          {filtered.map((p) => (
            <GlassCard key={p.id} hoverGlow className={`flex flex-col justify-between gap-4 ${view === 'list' ? 'sm:flex-row sm:items-center' : ''}`}>
              <div className={view === 'list' ? 'flex items-center gap-4 flex-1' : 'space-y-3'}>
                {view === 'grid' && <MiniPlanThumb plan={p.plan} />}
                <div className="space-y-1 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-semibold text-lg text-foam truncate">{p.name}</h3>
                    <button
                      type="button"
                      aria-label="Toggle favourite"
                      onClick={async () => {
                        await patchProject(p.id, { favourite: !p.favourite }, !user);
                        await qc.invalidateQueries({ queryKey: ['projects'] });
                      }}
                      className={p.favourite ? 'text-gold' : 'text-mute hover:text-gold'}
                    >
                      <Star className="w-4 h-4" fill={p.favourite ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <p className="text-xs text-mute">Updated {new Date(p.updatedAt).toLocaleDateString()}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {p.tags.map((tg) => (
                      <Badge key={tg}>{tg}</Badge>
                    ))}
                    {p.isPublic && <Badge tone="teal">Public</Badge>}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" className="flex-1" onClick={() => void openIn(p, '/editor')}>
                    2D Plan
                  </Button>
                  <Button size="sm" variant="secondary" className="flex-1" onClick={() => void openIn(p, '/viewer')}>
                    3D
                  </Button>
                  <Button size="sm" variant="glass" onClick={() => void openIn(p, '/walkthrough')} title="Walkthrough">
                    <Footprints className="w-3.5 h-3.5" />
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-line/60 text-mute">
                  <button
                    type="button"
                    title={t('dash.rename')}
                    onClick={() => {
                      setRenameTarget(p);
                      setRenameVal(p.name);
                    }}
                    className="p-1.5 hover:text-foam"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={t('dash.duplicate')}
                    onClick={async () => {
                      await duplicateProject(p.id, !user);
                      await qc.invalidateQueries({ queryKey: ['projects'] });
                      toast.success('Duplicated');
                    }}
                    className="p-1.5 hover:text-foam"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Version history"
                    onClick={async () => {
                      const full = p.plan?.rooms ? p : await getProject(p.id, !user);
                      setHistoryProject(full);
                    }}
                    className="p-1.5 hover:text-teal"
                  >
                    <History className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={t('dash.share')}
                    onClick={async () => {
                      const full = p.plan?.rooms ? p : await getProject(p.id, !user);
                      setShareProject(full);
                    }}
                    className="p-1.5 hover:text-gold"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Export JSON"
                    onClick={async () => {
                      const full = p.plan?.rooms ? p : await getProject(p.id, !user);
                      const blob = new Blob([JSON.stringify(full.plan, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${full.name.replace(/\s+/g, '-')}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="p-1.5 hover:text-foam"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title={t('dash.del')} onClick={() => void handleDelete(p)} className="p-1.5 hover:text-[#ff8b7a]">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* New from Template Modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Choose a Starter Template" maxWidth="max-w-2xl">
        <div className="grid sm:grid-cols-2 gap-3">
          {templateInputs().map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => void handleCreateTemplate(tpl.id)}
              className="glass rounded-xl p-4 text-left hover:border-gold/60 transition space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="font-display font-semibold text-foam">{tpl.name}</span>
                <Badge tone="teal">{tpl.input.facing} facing</Badge>
              </div>
              <p className="text-xs text-mute">
                {tpl.input.plotWidth.toFixed(1)}m × {tpl.input.plotDepth.toFixed(1)}m · {tpl.input.floors} floor(s) · {tpl.input.bhk || 'Studio'} BHK
              </p>
            </button>
          ))}
        </div>
      </Modal>

      {/* Rename Modal */}
      <Modal open={Boolean(renameTarget)} onClose={() => setRenameTarget(null)} title="Rename Project" maxWidth="max-w-sm">
        <div className="space-y-4">
          <Input label="Project name" value={renameVal} onChange={(e) => setRenameVal(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!renameTarget || !renameVal.trim()) return;
                await patchProject(renameTarget.id, { name: renameVal.trim() }, !user);
                await qc.invalidateQueries({ queryKey: ['projects'] });
                setRenameTarget(null);
                toast.success('Renamed');
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>

      {/* Version History Modal */}
      <Modal open={Boolean(historyProject)} onClose={() => setHistoryProject(null)} title={`Versions · ${historyProject?.name ?? ''}`}>
        {historyProject && (
          <div className="space-y-4">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const updated = await patchProject(historyProject.id, { snapshot: true, note: 'Manual checkpoint' }, !user);
                setHistoryProject(updated);
                toast.success('Snapshot saved');
              }}
            >
              Save Current Snapshot
            </Button>
            {historyProject.versions.length === 0 ? (
              <p className="text-xs text-mute">No snapshots saved yet.</p>
            ) : (
              <div className="space-y-2">
                {historyProject.versions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between glass rounded-xl p-3 text-xs">
                    <div>
                      <p className="font-medium text-foam">{v.note}</p>
                      <p className="text-mute">{new Date(v.at).toLocaleString()}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        const restored = await restoreProjectVersion(historyProject.id, v.id, !user);
                        loadPlan(restored.plan, restored.id, restored.name);
                        setHistoryProject(null);
                        toast.success('Version restored');
                      }}
                    >
                      Restore
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Share Modal */}
      <Modal open={Boolean(shareProject)} onClose={() => setShareProject(null)} title={`Share · ${shareProject?.name ?? ''}`}>
        {shareProject && (
          <div className="space-y-4">
            <label className="flex items-center justify-between glass rounded-xl p-3 cursor-pointer">
              <span className="text-sm text-foam">List in public gallery</span>
              <input
                type="checkbox"
                checked={shareProject.isPublic}
                onChange={async (e) => {
                  const updated = await patchProject(shareProject.id, { isPublic: e.target.checked }, !user);
                  setShareProject(updated);
                  await qc.invalidateQueries({ queryKey: ['projects'] });
                }}
                className="accent-[#2EE6D6]"
              />
            </label>
            <div className="flex gap-2">
              <input
                readOnly
                value={`${window.location.origin}/share/${shareProject.shareToken}`}
                className="flex-1 rounded-xl border border-line bg-white/5 px-3 py-2 text-xs text-foam"
              />
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(`${window.location.origin}/share/${shareProject.shareToken}`);
                  toast.success('Share link copied');
                }}
              >
                Copy
              </Button>
              <Button size="sm" variant="glass" onClick={() => navigate(`/share/${shareProject.shareToken}`)} icon={<ExternalLink className="w-3.5 h-3.5" />}>
                Open
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
