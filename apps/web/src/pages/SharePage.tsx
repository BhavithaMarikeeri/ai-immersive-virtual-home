import { useParams } from 'react-router-dom';
import { GlassCard } from '@/components/ui';

export function SharePage() {
  const { token } = useParams();
  return (
    <div className="max-w-4xl mx-auto p-6 space-y-4">
      <h1 className="font-display text-2xl font-bold text-foam">Shared Home Preview</h1>
      <GlassCard>
        <p className="text-sm text-mute">Token: {token}</p>
      </GlassCard>
    </div>
  );
}
