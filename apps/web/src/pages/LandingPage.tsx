import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Footprints } from 'lucide-react';
import { Button } from '@/components/ui';

export function LandingPage() {
  const { t } = useTranslation();
  return (
    <div className="max-w-6xl mx-auto px-6 py-16 space-y-8">
      <p className="text-xs uppercase tracking-[0.22em] text-gold">{t('hero.kicker')}</p>
      <h1 className="font-display text-4xl sm:text-6xl font-bold text-foam max-w-3xl leading-tight">{t('hero.title')}</h1>
      <p className="text-base text-mute max-w-2xl">{t('hero.sub')}</p>
      <div className="flex flex-wrap gap-3">
        <Link to="/editor">
          <Button size="lg" variant="primary" icon={<ArrowRight className="w-4 h-4" />}>
            {t('hero.start')}
          </Button>
        </Link>
        <Link to="/walkthrough">
          <Button size="lg" variant="secondary" icon={<Footprints className="w-4 h-4" />}>
            {t('hero.tour')}
          </Button>
        </Link>
      </div>
    </div>
  );
}
