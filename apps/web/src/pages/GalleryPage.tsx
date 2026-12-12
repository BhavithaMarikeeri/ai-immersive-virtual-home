import { GlassCard } from '@/components/ui';

export function GalleryPage() {
  return (
    <div className="max-w-5xl mx-auto p-6 space-y-4">
      <h1 className="font-display text-3xl font-bold text-foam">Community Home Gallery</h1>
      <GlassCard>
        <p className="text-sm text-mute">Explore public homes, like designs, leave feedback, and remix layouts into your studio.</p>
      </GlassCard>
    </div>
  );
}
