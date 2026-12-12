import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight,
  Box,
  Check,
  ChevronDown,
  Compass,
  Cpu,
  Footprints,
  Layers,
  PencilRuler,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { buildTemplate, formatLakhCrore, estimateCost, listTemplates, type ProjectRecord } from '@aih/shared';
import { Badge, Button, GlassCard } from '@/components/ui';
import { api } from '@/lib/api';
import { playClick } from '@/lib/sound';
import { usePlanStore } from '@/store/planStore';
import { useUiStore } from '@/store/uiStore';
import { CustomCursor } from '@/features/landing/CustomCursor';
import { OpeningIntro } from '@/features/landing/OpeningIntro';
import { InteractiveDemoStrip } from '@/features/landing/InteractiveDemoStrip';

gsap.registerPlugin(ScrollTrigger);

const HeroCanvas = lazy(() =>
  Promise.all([import('@react-three/fiber'), import('@/three/HeroVilla')]).then(([r3f, hero]) => ({
    default: function WrappedHero(props: {
      scrollProgress: number;
      introProgress: number;
      introDone: boolean;
      graphics: 'low' | 'medium' | 'high';
      onDowngrade: () => void;
    }) {
      const Canvas = r3f.Canvas;
      return (
        <Canvas shadows dpr={[1, props.graphics === 'low' ? 1 : 1.5]} camera={{ position: [26, 12, 22], fov: 44 }}>
          <hero.HeroVilla {...props} />
        </Canvas>
      );
    },
  })),
);

function TiltCard({ title, desc, icon }: { title: string; desc: string; icon: React.ReactNode }) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  return (
    <div
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        setTilt({ rx: -y * 10, ry: x * 10 });
      }}
      onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
      style={{ transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)` }}
      className="transition-transform duration-150 will-change-transform"
    >
      <GlassCard hoverGlow className="h-full space-y-3">
        <div className="w-10 h-10 rounded-xl bg-[#E8B86D]/15 border border-[#E8B86D]/35 flex items-center justify-center text-gold">{icon}</div>
        <h3 className="font-display text-lg font-semibold text-foam">{title}</h3>
        <p className="text-sm text-mute leading-relaxed">{desc}</p>
      </GlassCard>
    </div>
  );
}

const COMPARE_ROWS = [
  { tool: 'AI Future Home', d3: true, sun: true, cost: true, walk: true },
  { tool: 'AutoCAD', d3: false, sun: false, cost: false, walk: false },
  { tool: 'Planner 5D / Homestyler', d3: true, sun: false, cost: false, walk: false },
  { tool: 'SketchUp / 3ds Max', d3: true, sun: false, cost: false, walk: false },
  { tool: 'Interior AI / RoomGPT', d3: false, sun: false, cost: false, walk: false },
  { tool: 'Revit', d3: true, sun: true, cost: false, walk: false },
];

const TECH = ['React 18', 'Three.js', 'React Three Fiber', 'Konva 2D', 'Groq Llama 3.3', 'SunCalc', 'MongoDB', 'PDFKit + Noto Kannada', 'Socket.IO', 'Tailwind CSS'];

const FAQS = [
  {
    q: 'Do I need a VR headset for the walkthrough?',
    a: 'No. Walkthrough runs directly in your desktop or mobile browser with WASD + mouse look, dual touch joysticks, guided narrated tour, and optional cardboard split-screen / WebXR.',
  },
  {
    q: 'Does everything work without paid API keys?',
    a: 'Yes. Without GROQ_API_KEY or VITE_GOOGLE_MAPS_KEY, the app uses deterministic AI plan/furnish/analysis fallbacks, OpenStreetMap + Leaflet, and local SunCalc astronomy.',
  },
  {
    q: 'Can I export reports in Kannada?',
    a: 'Yes. The entire UI toggles between English and ಕನ್ನಡ, and PDF design packages embed Noto Sans Kannada with proper glyph shaping.',
  },
  {
    q: 'What file formats can I export?',
    a: 'Export English/Kannada PDFs, 4K PNG renders, 360° panoramas, 3D GLB/OBJ models, CAD DXF/SVG floor plans, CSV bills of materials, and project JSON.',
  },
];

export function LandingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const loadPlan = usePlanStore((s) => s.loadPlan);
  const graphics = useUiStore((s) => s.graphics);
  const setGraphics = useUiStore((s) => s.setGraphics);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const toggleLang = useUiStore((s) => s.toggleLang);
  const lang = useUiStore((s) => s.lang);

  const alreadySeen = sessionStorage.getItem('aih-intro-seen') === '1' || reducedMotion;
  const [introPhase, setIntroPhase] = useState<'loading' | 'reveal' | 'done'>(alreadySeen ? 'done' : 'loading');
  const [loadPct, setLoadPct] = useState(alreadySeen ? 100 : 12);
  const [introProgress, setIntroProgress] = useState(alreadySeen ? 1 : 0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [canvasReady, setCanvasReady] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [gallerySamples, setGallerySamples] = useState<{ id: string; name: string; plan: ReturnType<typeof buildTemplate> }[]>([]);

  const pageRef = useRef<HTMLDivElement>(null);

  const fallbackTemplates = useMemo(
    () =>
      listTemplates()
        .slice(0, 3)
        .map((plan, idx) => ({ id: `tpl-${idx}`, name: plan.name, plan })),
    [],
  );

  useEffect(() => {
    const id = window.setTimeout(() => setCanvasReady(true), 60);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    void api<{ projects: (ProjectRecord & { plan?: ReturnType<typeof buildTemplate> })[] }>('/api/v1/gallery')
      .then((res) => {
        if (res.projects?.length) {
          setGallerySamples(
            res.projects.slice(0, 3).map((p, i) => ({
              id: p.id,
              name: p.name,
              plan: p.plan ?? fallbackTemplates[i % fallbackTemplates.length].plan,
            })),
          );
        } else {
          setGallerySamples(fallbackTemplates);
        }
      })
      .catch(() => setGallerySamples(fallbackTemplates));
  }, [fallbackTemplates]);

  // Opening sequence orchestration: loader -> 360 reveal -> done
  useEffect(() => {
    if (introPhase === 'done') return;
    if (introPhase === 'loading') {
      const start = performance.now();
      const id = window.setInterval(() => {
        const pct = Math.min(100, 12 + ((performance.now() - start) / 1400) * 88);
        setLoadPct(pct);
        if (pct >= 100) {
          window.clearInterval(id);
          setIntroPhase('reveal');
        }
      }, 40);
      return () => window.clearInterval(id);
    }
    if (introPhase === 'reveal') {
      const start = performance.now();
      let raf = 0;
      const tick = () => {
        const p = Math.min(1, (performance.now() - start) / 6500);
        setIntroProgress(p);
        if (p < 1) {
          raf = requestAnimationFrame(tick);
        } else {
          sessionStorage.setItem('aih-intro-seen', '1');
          setIntroPhase('done');
        }
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
  }, [introPhase]);

  // Lenis smooth scroll + GSAP ScrollTrigger camera chapter driver
  useEffect(() => {
    if (reducedMotion || !pageRef.current) return;
    const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    let raf = 0;
    const loop = (time: number) => {
      lenis.raf(time);
      ScrollTrigger.update();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const trigger = ScrollTrigger.create({
      trigger: pageRef.current,
      start: 'top top',
      end: 'bottom bottom',
      scrub: true,
      onUpdate: (self) => setScrollProgress(self.progress),
    });

    return () => {
      cancelAnimationFrame(raf);
      trigger.kill();
      lenis.destroy();
    };
  }, [reducedMotion]);

  function skipIntro() {
    sessionStorage.setItem('aih-intro-seen', '1');
    setLoadPct(100);
    setIntroProgress(1);
    setIntroPhase('done');
  }

  function replayIntro() {
    sessionStorage.removeItem('aih-intro-seen');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setLoadPct(12);
    setIntroProgress(0);
    setIntroPhase('loading');
  }

  const samples = gallerySamples.length ? gallerySamples : fallbackTemplates;

  return (
    <div ref={pageRef} className="relative overflow-x-hidden">
      <CustomCursor enabled={!reducedMotion && introPhase === 'done'} />
      <OpeningIntro phase={introPhase} progress={loadPct} onSkip={skipIntro} />

      {/* Fixed 3D background stage */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        {canvasReady && (
          <Suspense fallback={<div className="w-full h-full bg-[#070B14]" />}>
            <HeroCanvas
              scrollProgress={scrollProgress}
              introProgress={introProgress}
              introDone={introPhase === 'done'}
              graphics={graphics}
              onDowngrade={() => setGraphics('low')}
            />
          </Suspense>
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#070B14]/45 via-[#070B14]/25 to-[#070B14]/90" />
      </div>

      {/* Foreground scrollable chapters */}
      <div className="relative z-10">
        {/* Hero */}
        <section className="min-h-[92vh] max-w-7xl mx-auto px-6 py-16 flex flex-col justify-center">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 24 }}
            animate={introPhase === 'done' ? { opacity: 1, y: 0 } : { opacity: 0.15, y: 12 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className="max-w-2xl space-y-6"
          >
            <Badge tone="gold">
              <Sparkles className="w-3.5 h-3.5" />
              {t('hero.kicker')}
            </Badge>
            <h1 className="font-display text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-foam leading-[1.06]">
              {t('hero.title')}
            </h1>
            <p className="text-base sm:text-lg text-foam/80 leading-relaxed max-w-xl">{t('hero.sub')}</p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to="/editor" onClick={playClick}>
                <Button size="lg" variant="primary" icon={<ArrowRight className="w-4 h-4" />}>
                  {t('hero.start')}
                </Button>
              </Link>
              <Link to="/walkthrough" onClick={playClick}>
                <Button size="lg" variant="secondary" icon={<Footprints className="w-4 h-4" />}>
                  {t('hero.tour')}
                </Button>
              </Link>
              {introPhase === 'done' && (
                <button
                  type="button"
                  onClick={replayIntro}
                  className="inline-flex items-center gap-1.5 text-xs text-mute hover:text-gold px-3 py-2 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Replay intro
                </button>
              )}
            </div>
          </motion.div>
        </section>

        {/* Scroll Chapter: How It Works */}
        <section className="max-w-7xl mx-auto px-6 py-20 space-y-8">
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-[0.22em] text-teal">4-Step Pipeline</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-foam">{t('how.title')}</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { step: '01', title: t('how.draw'), desc: 'Sketch rooms, walls, doors & windows on a snap-grid 2D canvas or upload a blueprint.', icon: <PencilRuler className="w-5 h-5" /> },
              { step: '02', title: t('how.gen'), desc: 'Watch true-scale 3D walls, openings, slabs, roof, stairs & furniture build in under 5s.', icon: <Box className="w-5 h-5" /> },
              { step: '03', title: t('how.analyse'), desc: 'Score daylight hours, accessibility clearances, vastu hints & live INR construction BOM.', icon: <Sun className="w-5 h-5" /> },
              { step: '04', title: t('how.walk'), desc: 'Step inside in first-person WASD or mobile joysticks with live material & cost editing.', icon: <Footprints className="w-5 h-5" /> },
            ].map((item) => (
              <GlassCard key={item.step} hoverGlow className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-gold">{item.step}</span>
                  <span className="text-teal">{item.icon}</span>
                </div>
                <h3 className="font-display text-lg font-semibold text-foam">{item.title}</h3>
                <p className="text-sm text-mute">{item.desc}</p>
              </GlassCard>
            ))}
          </div>
        </section>

        {/* Scroll Chapter: 6 Feature Tilt Cards */}
        <section className="max-w-7xl mx-auto px-6 py-20 space-y-8">
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-[0.22em] text-gold">Studio Capabilities</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-foam">{t('features.title')}</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <TiltCard title={t('features.plan')} desc="Konva CAD editor with orthogonal snap, rulers, multi-floor tabs, 8 templates, and blueprint vision/CV tracing." icon={<PencilRuler className="w-5 h-5" />} />
            <TiltCard title={t('features.house')} desc="Segmented wall cutouts, floor/ceiling finishes, cut-away height slider, exploded floors, and 3D gizmos." icon={<Layers className="w-5 h-5" />} />
            <TiltCard title={t('features.walk')} desc="Pointer Lock WASD, collision, interactive doors & switches, footsteps, minimap, photo mode, and AI voice tour." icon={<Footprints className="w-5 h-5" />} />
            <TiltCard title={t('features.ai')} desc="Groq + deterministic rule fallback for auto-furnish, layout generation, accessibility checks, and chat commands." icon={<Cpu className="w-5 h-5" />} />
            <TiltCard title={t('features.sun')} desc="SunCalc astronomical sun path, room daylight heatmaps, and live Karnataka INR lakh/crore BOM calculator." icon={<Sun className="w-5 h-5" />} />
            <TiltCard title={t('features.whatif')} desc="Branch A/B/C scenarios, compare radar scores side-by-side, and export bilingual English/ಕನ್ನಡ PDFs." icon={<Compass className="w-5 h-5" />} />
          </div>
        </section>

        {/* Live Interactive Sun Demo Strip */}
        <section className="max-w-7xl mx-auto px-6 py-12">
          <InteractiveDemoStrip />
        </section>

        {/* Compare vs Existing Tools */}
        <section className="max-w-7xl mx-auto px-6 py-20 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-teal">Competitive Benchmark</p>
              <h2 className="font-display text-3xl font-bold text-foam">Why AI Future Home leads</h2>
            </div>
            <Link to="/about" className="text-xs text-gold hover:underline">
              Full comparison →
            </Link>
          </div>
          <GlassCard padding="none" className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase text-mute">
                <tr>
                  <th className="p-4">Platform</th>
                  <th className="p-4">True 3D</th>
                  <th className="p-4">Solar Study</th>
                  <th className="p-4">Live INR Cost</th>
                  <th className="p-4">Browser VR Tour</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map((r, i) => (
                  <tr key={r.tool} className={`border-b border-line/50 last:border-0 ${i === 0 ? 'bg-[#E8B86D]/10' : ''}`}>
                    <td className="p-4 font-semibold text-foam">{r.tool}</td>
                    <td className="p-4">{r.d3 ? <Check className="w-4 h-4 text-[#8ddeb6]" /> : <X className="w-4 h-4 text-[#ff8b7a]" />}</td>
                    <td className="p-4">{r.sun ? <Check className="w-4 h-4 text-[#8ddeb6]" /> : <X className="w-4 h-4 text-[#ff8b7a]" />}</td>
                    <td className="p-4">{r.cost ? <Check className="w-4 h-4 text-[#8ddeb6]" /> : <X className="w-4 h-4 text-[#ff8b7a]" />}</td>
                    <td className="p-4">{r.walk ? <Check className="w-4 h-4 text-[#8ddeb6]" /> : <X className="w-4 h-4 text-[#ff8b7a]" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </GlassCard>
        </section>

        {/* Tech Stack Strip */}
        <section className="border-y border-line bg-white/[0.02] py-5 overflow-hidden">
          <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-center gap-3">
            {TECH.map((item) => (
              <span key={item} className="rounded-full border border-line bg-white/5 px-3.5 py-1 text-xs text-mute">
                {item}
              </span>
            ))}
          </div>
        </section>

        {/* Sample Homes Gallery */}
        <section className="max-w-7xl mx-auto px-6 py-20 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-gold">Sample Homes</p>
              <h2 className="font-display text-3xl font-bold text-foam">Launch a complete home in one click</h2>
            </div>
            <Link to="/gallery" className="text-xs text-teal hover:underline">
              Explore full gallery →
            </Link>
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {samples.map((s) => {
              const cost = estimateCost(s.plan);
              return (
                <GlassCard key={s.id} hoverGlow className="flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge tone="teal">{s.plan.facing} facing</Badge>
                      <span className="text-xs text-mute">{s.plan.rooms.length} rooms</span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-foam">{s.name}</h3>
                    <p className="text-xs text-mute">
                      {s.plan.plot.width.toFixed(1)}m × {s.plan.plot.depth.toFixed(1)}m · {formatLakhCrore(cost.total)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      className="flex-1"
                      onClick={() => {
                        loadPlan(s.plan, null, s.name);
                        navigate('/viewer');
                      }}
                    >
                      Open 3D
                    </Button>
                    <Button
                      size="sm"
                      variant="glass"
                      className="flex-1"
                      onClick={() => {
                        loadPlan(s.plan, null, s.name);
                        navigate('/walkthrough');
                      }}
                    >
                      Walk Inside
                    </Button>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        </section>

        {/* FAQ */}
        <section className="max-w-4xl mx-auto px-6 py-16 space-y-6">
          <h2 className="font-display text-3xl font-bold text-foam text-center">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {FAQS.map((item, idx) => (
              <GlassCard key={item.q} padding="none" className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="w-full p-5 text-left flex items-center justify-between gap-4 font-medium text-foam"
                >
                  <span>{item.q}</span>
                  <ChevronDown className={`w-4 h-4 text-gold transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
                </button>
                {openFaq === idx && <p className="px-5 pb-5 text-sm text-mute leading-relaxed">{item.a}</p>}
              </GlassCard>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-line glass rounded-none px-6 py-10">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-6 text-xs text-mute">
            <div className="space-y-1">
              <p className="font-display text-sm font-semibold text-foam">{t('brand')}</p>
              <p>{t('tagline')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/editor" className="hover:text-gold">2D Editor</Link>
              <Link to="/viewer" className="hover:text-gold">3D Viewer</Link>
              <Link to="/walkthrough" className="hover:text-gold">Walkthrough</Link>
              <Link to="/gallery" className="hover:text-gold">Gallery</Link>
              <Link to="/about" className="hover:text-gold">Compare</Link>
              <button type="button" onClick={toggleLang} className="text-teal hover:underline">
                {lang === 'en' ? 'ಕನ್ನಡ' : 'English'}
              </button>
              <button type="button" onClick={replayIntro} className="text-gold hover:underline">
                Replay Intro
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
