import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import toast from 'react-hot-toast';
import { Plus, Shield, Trash2 } from 'lucide-react';
import type { CatalogItem, ProjectRecord, RateRow, Role, UserPublic } from '@aih/shared';
import { Badge, Button, GlassCard, Input, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { readEvents } from '@/lib/analytics';

export function AdminPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'overview' | 'catalog' | 'rates'>('overview');
  const [sku, setSku] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemCat, setItemCat] = useState('seating');
  const [itemPrice, setItemPrice] = useState(18000);

  const { data: stats } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => api<{ users: number; projects: number; publicProjects: number; catalog: number }>('/api/v1/admin/stats'),
  });
  const { data: users = [] } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await api<{ users: UserPublic[] }>('/api/v1/admin/users')).users,
  });
  const { data: projects = [] } = useQuery({
    queryKey: ['admin-projects'],
    queryFn: async () => (await api<{ projects: ProjectRecord[] }>('/api/v1/admin/projects')).projects,
  });
  const { data: rates = [] } = useQuery({
    queryKey: ['rates'],
    queryFn: async () => (await api<{ rates: RateRow[] }>('/api/v1/rates')).rates,
  });
  const { data: catalog = [] } = useQuery({
    queryKey: ['admin-catalog'],
    queryFn: async () => (await api<{ items: CatalogItem[] }>('/api/v1/catalog?pageSize=100')).items,
  });

  const events = readEvents();

  async function addCatalogItem(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/api/v1/admin/catalog', {
        method: 'POST',
        body: JSON.stringify({
          sku: sku.trim(),
          name: itemName.trim(),
          nameKn: itemName.trim(),
          category: itemCat,
          dimensions: { w: 1.2, d: 0.8, h: 0.8 },
          price: itemPrice,
          materials: ['oak'],
          styleTags: ['modern'],
          procedural: 'chair',
          color: '#C4A574',
        }),
      });
      setSku('');
      setItemName('');
      await qc.invalidateQueries({ queryKey: ['admin-catalog'] });
      toast.success('Added catalog item');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed');
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E8B86D]/15 text-gold flex items-center justify-center">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-3xl font-bold text-foam">Admin Studio Console</h1>
            <p className="text-xs text-mute">Manage users, projects, catalog SKUs, and Karnataka construction rates.</p>
          </div>
        </div>
        <div className="flex gap-2">
          {(['overview', 'catalog', 'rates'] as const).map((t) => (
            <Button key={t} size="sm" variant={tab === t ? 'primary' : 'glass'} onClick={() => setTab(t)}>
              {t === 'overview' ? 'Users & Stats' : t === 'catalog' ? 'Catalog CRUD' : 'Cost Rates'}
            </Button>
          ))}
        </div>
      </div>

      {/* Stats KPIs */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard>
          <p className="text-xs text-mute">Registered Users</p>
          <p className="font-display text-3xl font-bold text-gold">{stats?.users ?? users.length}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Total Projects</p>
          <p className="font-display text-3xl font-bold text-teal">{stats?.projects ?? projects.length}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Public Gallery Homes</p>
          <p className="font-display text-3xl font-bold text-foam">{stats?.publicProjects ?? 0}</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Catalog SKUs / Local Events</p>
          <p className="font-display text-3xl font-bold text-gold">{stats?.catalog ?? catalog.length} / {events.length}</p>
        </GlassCard>
      </div>

      {tab === 'overview' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <GlassCard className="lg:col-span-5 space-y-3">
            <h2 className="font-display font-semibold text-foam">Platform Totals</h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: 'Users', count: stats?.users ?? 0 },
                    { name: 'Projects', count: stats?.projects ?? 0 },
                    { name: 'Public', count: stats?.publicProjects ?? 0 },
                    { name: 'Catalog', count: stats?.catalog ?? 0 },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="name" stroke="#93a0b8" fontSize={11} />
                  <YAxis stroke="#93a0b8" fontSize={11} />
                  <Tooltip contentStyle={{ background: '#101826', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }} />
                  <Bar dataKey="count" fill="#E8B86D" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </GlassCard>

          <GlassCard className="lg:col-span-7 space-y-3 overflow-x-auto">
            <h2 className="font-display font-semibold text-foam">Users Directory</h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line text-mute uppercase">
                <tr>
                  <th className="py-2">Name</th>
                  <th className="py-2">Email</th>
                  <th className="py-2">Role</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-line/40">
                    <td className="py-2 font-medium text-foam">{u.name}</td>
                    <td className="py-2 text-mute">{u.email}</td>
                    <td className="py-2">
                      <select
                        value={u.role}
                        onChange={async (e) => {
                          await api(`/api/v1/admin/users/${u.id}/role`, {
                            method: 'PATCH',
                            body: JSON.stringify({ role: e.target.value as Role }),
                          });
                          await qc.invalidateQueries({ queryKey: ['admin-users'] });
                          toast.success('Updated user role');
                        }}
                        className="rounded-lg border border-line bg-[#101826] px-2 py-1 text-xs"
                      >
                        <option value="user">user</option>
                        <option value="designer">designer</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </GlassCard>
        </div>
      )}

      {tab === 'catalog' && (
        <div className="space-y-4">
          <GlassCard>
            <form onSubmit={addCatalogItem} className="grid sm:grid-cols-5 gap-3 items-end">
              <Input label="SKU" value={sku} onChange={(e) => setSku(e.target.value)} required placeholder="custom-chair-1" />
              <Input label="Name" value={itemName} onChange={(e) => setItemName(e.target.value)} required placeholder="Teak Lounge Chair" />
              <Select label="Category" value={itemCat} onChange={(e) => setItemCat(e.target.value)}>
                <option value="seating">seating</option>
                <option value="tables">tables</option>
                <option value="bedroom">bedroom</option>
                <option value="lighting">lighting</option>
                <option value="decor">decor</option>
              </Select>
              <Input label="Price (INR)" type="number" value={itemPrice} onChange={(e) => setItemPrice(Number(e.target.value))} required />
              <Button type="submit" variant="primary" icon={<Plus className="w-4 h-4" />}>
                Add SKU
              </Button>
            </form>
          </GlassCard>

          <GlassCard className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line text-mute uppercase">
                <tr>
                  <th className="py-2">SKU</th>
                  <th className="py-2">Name</th>
                  <th className="py-2">Category</th>
                  <th className="py-2">Price</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {catalog.slice(0, 30).map((c) => (
                  <tr key={c.sku} className="border-b border-line/30">
                    <td className="py-2 font-mono text-teal">{c.sku}</td>
                    <td className="py-2 text-foam">{c.name}</td>
                    <td className="py-2"><Badge>{c.category}</Badge></td>
                    <td className="py-2 text-gold">₹{c.price.toLocaleString('en-IN')}</td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await api(`/api/v1/admin/catalog/${c.sku}`, { method: 'DELETE' });
                          await qc.invalidateQueries({ queryKey: ['admin-catalog'] });
                          toast.success('Removed SKU');
                        }}
                        className="text-mute hover:text-[#ff8b7a]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </GlassCard>
        </div>
      )}

      {tab === 'rates' && (
        <GlassCard className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line text-mute uppercase">
              <tr>
                <th className="py-2">Region</th>
                <th className="py-2">Grade</th>
                <th className="py-2">Rate (₹/sq ft)</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.id} className="border-b border-line/30">
                  <td className="py-2 font-medium text-foam">{r.region}</td>
                  <td className="py-2 capitalize text-teal">{r.grade}</td>
                  <td className="py-2">
                    <input
                      type="number"
                      defaultValue={r.ratePerSqft}
                      onBlur={async (e) => {
                        const val = Number(e.target.value);
                        if (!val || val === r.ratePerSqft) return;
                        await api('/api/v1/admin/rates', { method: 'PUT', body: JSON.stringify({ ...r, ratePerSqft: val }) });
                        await qc.invalidateQueries({ queryKey: ['rates'] });
                        toast.success(`Updated ${r.region} ${r.grade} rate`);
                      }}
                      className="w-28 rounded-lg border border-line bg-white/5 px-2 py-1 text-xs text-gold"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlassCard>
      )}
    </div>
  );
}
