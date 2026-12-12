import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Compass } from 'lucide-react';
import { Button, GlassCard } from '@/components/ui';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <GlassCard className="max-w-md text-center space-y-4" padding="lg">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#E8B86D]/15 text-gold flex items-center justify-center">
          <Compass className="w-7 h-7" />
        </div>
        <h1 className="font-display text-4xl font-bold text-foam">404</h1>
        <p className="text-sm text-mute">{t('notFound')}</p>
        <Link to="/" className="inline-block">
          <Button variant="primary">Return home</Button>
        </Link>
      </GlassCard>
    </div>
  );
}
