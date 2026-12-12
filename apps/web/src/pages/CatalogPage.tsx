import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Heart, Plus, Search } from 'lucide-react';
import { CATALOG, formatLakhCrore, uid, type CatalogItem, type FurnitureInst } from '@aih/shared';
import { Badge, Button, GlassCard, Input, Modal, Select } from '@/components/ui';
import { buildFurniture } from '@/three/furniture';
import { usePlanStore } from '@/store/planStore';

function PreviewMesh({ item }: { item: CatalogItem }) {
  const obj = useMemo(() => buildFurniture(item.procedural, item.color, item.dimensions), [item]);
  return <primitive object={obj} position={[0, -item.dimensions.h / 2, 0]} />;
}

export function CatalogPage() {
  const navigate = useNavigate();
  const plan = usePlanStore((s) => s.plan);
  const setPlan = usePlanStore((s) => s.setPlan);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [style, setStyle] = useState('all');
  const [maxPrice, setMaxPrice] = useState(150000);
  const [favs, setFavs] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('aih-cat-favs') ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const [preview, setPreview] = useState<CatalogItem | null>(null);

  const categories = useMemo(() => ['all', ...Array.from(new Set(CATALOG.map((c) => c.category)))], []);
  const styles = useMemo(() => ['all', ...Array.from(new Set(CATALOG.flatMap((c) => c.styleTags)))], []);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CATALOG.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (style !== 'all' && !c.styleTags.includes(style)) return false;
      if (c.price > maxPrice) return false;
      if (q && !`${c.name} ${c.nameKn} ${c.category} ${c.sku}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [search, category, style, maxPrice]);

  function toggleFav(sku: string) {
    const next = favs.includes(sku) ? favs.filter((s) => s !== sku) : [...favs, sku];
    setFavs(next);
    localStorage.setItem('aih-cat-favs', JSON.stringify(next));
  }

  function addToHome(item: CatalogItem) {
    const inst: FurnitureInst = {
      id: uid('fur'),
      catalogId: item.sku,
      name: item.name,
      category: item.category,
      procedural: item.procedural,
      floor: 0,
      position: { x: plan.plot.width / 2, y: 0, z: plan.plot.depth / 2 },
      rotation: 0,
      scale: { x: 1, y: 1, z: 1 },
      dimensions: { ...item.dimensions },
      material: item.materials[0] ?? 'wood',
      color: item.color,
      price: item.price,
      locked: false,
    };
    setPlan({ ...plan, furniture: [...plan.furniture, inst] });
    toast.success(`Added ${item.name} to ${plan.name}`);
    navigate('/viewer');
  }

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-foam">Furniture & Material Catalog</h1>
          <p className="text-sm text-mute">{items.length} of {CATALOG.length} parametric & GLB-ready items</p>
        </div>
      </div>

      <GlassCard padding="sm" className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div className="relative">
          <Search className="w-4 h-4 text-mute absolute left-3 top-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search catalog..."
            className="w-full rounded-xl border border-line bg-white/5 pl-9 pr-3 py-2 text-sm text-foam focus:border-teal focus:outline-none"
          />
        </div>
        <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>
        <Select label="Style" value={style} onChange={(e) => setStyle(e.target.value)}>
          {styles.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </Select>
        <Input
          label={`Max Price: ${formatLakhCrore(maxPrice)}`}
          type="range"
          min={2000}
          max={150000}
          step={1000}
          value={maxPrice}
          onChange={(e) => setMaxPrice(Number(e.target.value))}
        />
      </GlassCard>

      <div className="grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {items.map((item) => {
          const isFav = favs.includes(item.sku);
          return (
            <GlassCard key={item.sku} hoverGlow className="flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Badge tone="teal">{item.category}</Badge>
                  <button type="button" onClick={() => toggleFav(item.sku)} aria-label="Toggle favourite" className={isFav ? 'text-[#ff8b7a]' : 'text-mute hover:text-foam'}>
                    <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <h3 className="font-display font-semibold text-foam">{item.name}</h3>
                <p className="text-xs text-mute">
                  {item.dimensions.w}m × {item.dimensions.d}m × {item.dimensions.h}m
                </p>
                <p className="font-display text-lg font-bold text-gold">{formatLakhCrore(item.price)}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="glass" className="flex-1" onClick={() => setPreview(item)}>
                  3D View
                </Button>
                <Button size="sm" variant="primary" onClick={() => addToHome(item)} icon={<Plus className="w-3.5 h-3.5" />}>
                  Add
                </Button>
              </div>
            </GlassCard>
          );
        })}
      </div>

      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title={preview?.name ?? '3D Preview'}>
        {preview && (
          <div className="space-y-4">
            <div className="h-64 rounded-xl overflow-hidden bg-[#0a101d] border border-line">
              <Canvas camera={{ position: [2.4, 1.8, 2.4], fov: 42 }}>
                <ambientLight intensity={0.7} />
                <directionalLight position={[4, 6, 4]} intensity={1.4} />
                <PreviewMesh item={preview} />
                <OrbitControls autoRotate />
              </Canvas>
            </div>
            <div className="flex items-center justify-between text-xs text-mute">
              <span>Materials: {preview.materials.join(', ')}</span>
              <span className="text-gold font-semibold text-sm">{formatLakhCrore(preview.price)}</span>
            </div>
            <Button variant="primary" className="w-full" onClick={() => addToHome(preview)}>
              Place in {plan.name}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
