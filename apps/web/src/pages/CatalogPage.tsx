import { CATALOG, formatLakhCrore } from '@aih/shared';
import { GlassCard } from '@/components/ui';

export function CatalogPage() {
  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <h1 className="font-display text-3xl font-bold text-foam">Furniture & Material Catalog ({CATALOG.length} items)</h1>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {CATALOG.slice(0, 12).map((item) => (
          <GlassCard key={item.sku} hoverGlow>
            <p className="text-xs text-teal uppercase">{item.category}</p>
            <h3 className="font-semibold text-foam mt-1">{item.name}</h3>
            <p className="text-sm text-gold mt-2">{formatLakhCrore(item.price)}</p>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
