import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Copy, Footprints, Heart, MessageSquare, Search, Sparkles } from 'lucide-react';
import { buildTemplate, estimateCost, formatLakhCrore, listTemplates, type CommentRecord, type PlanDocument, type ProjectRecord } from '@aih/shared';
import { Badge, Button, GlassCard, Input, Modal } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';

export function GalleryPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const loadPlan = usePlanStore((s) => s.loadPlan);

  const [search, setSearch] = useState('');
  const [commentTarget, setCommentTarget] = useState<ProjectRecord | null>(null);
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [commentText, setCommentText] = useState('');

  const { data: items = [] } = useQuery({
    queryKey: ['gallery'],
    queryFn: async () => {
      try {
        const res = await api<{ projects: ProjectRecord[] }>('/api/v1/gallery');
        if (res.projects?.length) return res.projects;
      } catch {
        /* fallback to templates */
      }
      return listTemplates().slice(0, 6).map((plan, idx) => ({
        id: `sample_${idx}`,
        userId: 'demo',
        name: plan.name,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        tags: ['featured', plan.style],
        favourite: true,
        shareToken: `share_sample_${idx}`,
        isPublic: true,
        likes: 12 + idx * 3,
        plan,
        versions: [],
      }));
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) => !q || p.name.toLowerCase().includes(q) || p.tags.some((t) => t.toLowerCase().includes(q)));
  }, [items, search]);

  async function resolvePlan(p: ProjectRecord): Promise<PlanDocument> {
    if (p.plan?.rooms) return p.plan;
    try {
      const full = await api<{ project: ProjectRecord }>(`/api/v1/share/${p.shareToken}`);
      return full.project.plan;
    } catch {
      return buildTemplate('2bhk');
    }
  }

  async function handleLike(p: ProjectRecord) {
    if (!user) {
      toast.error('Sign in to like gallery projects');
      return;
    }
    try {
      await api(`/api/v1/gallery/${p.id}/like`, { method: 'POST' });
      await qc.invalidateQueries({ queryKey: ['gallery'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to like');
    }
  }

  async function openComments(p: ProjectRecord) {
    setCommentTarget(p);
    try {
      const res = await api<{ comments: CommentRecord[] }>(`/api/v1/gallery/${p.id}/comments`);
      setComments(res.comments);
    } catch {
      setComments([]);
    }
  }

  async function postComment() {
    if (!commentTarget || !commentText.trim()) return;
    if (!user) {
      toast.error('Sign in to comment');
      return;
    }
    try {
      const res = await api<{ comment: CommentRecord }>(`/api/v1/gallery/${commentTarget.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ text: commentText.trim() }),
      });
      setComments((prev) => [...prev, res.comment]);
      setCommentText('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Comment failed');
    }
  }

  async function remix(p: ProjectRecord) {
    try {
      if (user && !p.id.startsWith('sample_')) {
        const res = await api<{ project: ProjectRecord }>(`/api/v1/gallery/${p.id}/remix`, { method: 'POST' });
        loadPlan(res.project.plan, res.project.id, res.project.name);
      } else {
        const plan = await resolvePlan(p);
        loadPlan({ ...plan, name: `${p.name} (Remix)` }, null, `${p.name} (Remix)`);
      }
      toast.success(`Remixed "${p.name}" into your studio`);
      navigate('/editor');
    } catch {
      const plan = await resolvePlan(p);
      loadPlan({ ...plan, name: `${p.name} (Remix)` }, null, `${p.name} (Remix)`);
      navigate('/editor');
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-foam">Community Home Gallery</h1>
          <p className="text-sm text-mute">Explore curated architectural plans, inspect in 3D, walk inside, or remix into your workspace.</p>
        </div>
        <div className="relative w-72">
          <Search className="w-4 h-4 text-mute absolute left-3 top-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search showcase homes..."
            className="w-full rounded-xl border border-line bg-white/5 pl-9 pr-3 py-2 text-sm text-foam focus:border-teal focus:outline-none"
          />
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((p) => {
          const est = p.plan?.rooms ? estimateCost(p.plan) : null;
          return (
            <GlassCard key={p.id} hoverGlow className="flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex gap-1.5">
                    {p.tags.slice(0, 3).map((tag) => (
                      <Badge key={tag} tone="teal">{tag}</Badge>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-mute">
                    <button type="button" onClick={() => void handleLike(p)} className="inline-flex items-center gap-1 hover:text-[#ff8b7a]">
                      <Heart className="w-3.5 h-3.5 text-[#ff8b7a]" /> {p.likes}
                    </button>
                    <button type="button" onClick={() => void openComments(p)} className="inline-flex items-center gap-1 hover:text-foam">
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <h2 className="font-display text-xl font-bold text-foam">{p.name}</h2>
                <p className="text-xs text-mute">
                  {est ? `${formatLakhCrore(est.total)} · ${p.plan.rooms.length} rooms · ${p.plan.facing} facing` : 'Public architectural showcase'}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="glass"
                  onClick={async () => {
                    loadPlan(await resolvePlan(p), null, p.name);
                    navigate('/viewer');
                  }}
                >
                  3D View
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    loadPlan(await resolvePlan(p), null, p.name);
                    navigate('/walkthrough');
                  }}
                  icon={<Footprints className="w-3.5 h-3.5" />}
                >
                  Walk
                </Button>
                <Button size="sm" variant="primary" className="ml-auto" onClick={() => void remix(p)} icon={<Copy className="w-3.5 h-3.5" />}>
                  Remix
                </Button>
              </div>
            </GlassCard>
          );
        })}
      </div>

      <Modal open={Boolean(commentTarget)} onClose={() => setCommentTarget(null)} title={`Feedback · ${commentTarget?.name ?? ''}`}>
        <div className="space-y-4">
          <div className="max-h-56 overflow-y-auto space-y-2">
            {comments.length === 0 ? (
              <p className="text-xs text-mute">No comments yet. Share architectural feedback below.</p>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="glass rounded-xl p-3 text-xs space-y-1">
                  <div className="flex justify-between text-mute">
                    <span className="font-semibold text-gold">{c.author}</span>
                    <span>{new Date(c.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="text-foam">{c.text}</p>
                </div>
              ))
            )}
          </div>
          <div className="flex gap-2">
            <Input placeholder="Write a comment..." value={commentText} onChange={(e) => setCommentText(e.target.value)} className="flex-1" />
            <Button variant="primary" onClick={() => void postComment()} icon={<Sparkles className="w-3.5 h-3.5" />}>
              Post
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
