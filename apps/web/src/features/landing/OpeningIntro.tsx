import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { SkipForward } from 'lucide-react';

const TIPS = [
  'Press W A S D to walk through your home',
  'Edit a 2D wall and watch the 3D house rebuild instantly',
  'Slide sunlight from dawn to dusk for Bengaluru or any city',
  'Export an English & ಕನ್ನಡ architectural PDF with live INR costs',
];

interface OpeningIntroProps {
  phase: 'loading' | 'reveal' | 'done';
  progress: number;
  onSkip: () => void;
}

export function OpeningIntro({ phase, progress, onSkip }: OpeningIntroProps) {
  const { t } = useTranslation();
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTipIndex((i) => (i + 1) % TIPS.length), 2200);
    return () => window.clearInterval(id);
  }, []);

  if (phase === 'done') return null;

  return (
    <div className="fixed inset-0 z-50 pointer-events-none">
      <AnimatePresence>
        {phase === 'loading' && (
          <motion.div
            key="loader"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.7 } }}
            className="absolute inset-0 bg-[#050811] flex flex-col items-center justify-center p-6 gap-7 pointer-events-auto"
          >
            {/* Self-drawing architectural blueprint house */}
            <svg viewBox="0 0 220 140" className="w-56 h-36 overflow-visible">
              <motion.path
                d="M20 115 L20 60 L110 18 L200 60 L200 115 Z M52 115 L52 72 L86 72 L86 115 M120 68 L172 68 L172 95 L120 95 Z M20 60 L200 60"
                fill="none"
                stroke="#E8B86D"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={900}
                initial={{ strokeDashoffset: 900, opacity: 0.4 }}
                animate={{ strokeDashoffset: 0, opacity: 1 }}
                transition={{ duration: 1.8, ease: 'easeInOut' }}
              />
              <motion.path
                d="M10 115 L210 115"
                fill="none"
                stroke="#2EE6D6"
                strokeWidth="1.5"
                strokeDasharray={220}
                initial={{ strokeDashoffset: 220 }}
                animate={{ strokeDashoffset: 0 }}
                transition={{ duration: 1.2, delay: 0.3 }}
              />
            </svg>

            <div className="w-64 space-y-2 text-center">
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#E8B86D] to-[#2EE6D6] transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.max(8, progress))}%` }}
                />
              </div>
              <p className="text-xs tracking-[0.22em] uppercase text-gold font-medium">
                {t('brand')} · {Math.round(progress)}%
              </p>
              <p className="text-xs text-mute min-h-[2rem]">{TIPS[tipIndex]}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Always-visible Skip intro control during loader & 3D orbit reveal */}
      <div className="absolute bottom-7 right-7 pointer-events-auto">
        <button
          type="button"
          onClick={onSkip}
          className="glass rounded-full px-4 py-2 text-xs font-medium text-foam hover:border-gold/60 inline-flex items-center gap-2 transition"
        >
          <span>{t('hero.skip')}</span>
          <SkipForward className="w-3.5 h-3.5 text-gold" />
        </button>
      </div>
    </div>
  );
}
