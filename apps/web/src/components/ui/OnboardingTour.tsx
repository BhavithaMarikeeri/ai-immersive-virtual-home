import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button, Modal } from './index';

const STEPS = [
  { title: '1. Draw or Generate a 2D Plan', body: 'Start with 8 templates, upload a sketch/blueprint, or let AI generate a Vastu-ready layout in the 2D Editor.', route: '/editor' },
  { title: '2. Inspect & Furnish in 3D', body: 'Swap wall paints, floor textures, 6 style presets, and transform 60+ furniture items with live collision checks.', route: '/viewer' },
  { title: '3. Walk Inside Without a Headset', body: 'Explore in first-person WASD or mobile joysticks, open doors, switch lights, and launch an AI-narrated tour.', route: '/walkthrough' },
  { title: '4. Simulate Sun, Cost & Export PDFs', body: 'Check Bengaluru sun paths, INR lakh/crore BOM, compare A/B scenarios, and export bilingual EN/ಕನ್ನಡ PDFs.', route: '/reports' },
];

export function OnboardingTour() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(() => localStorage.getItem('aih-tour-done') !== '1');
  const [step, setStep] = useState(0);

  function finish() {
    localStorage.setItem('aih-tour-done', '1');
    setOpen(false);
  }

  const current = STEPS[step];

  return (
    <Modal open={open} onClose={finish} title="Welcome to AI Future Home">
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E8B86D]/15 text-gold flex items-center justify-center shrink-0">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-teal uppercase tracking-wider">Step {step + 1} of {STEPS.length}</p>
            <h3 className="font-display font-bold text-foam">{current.title}</h3>
          </div>
        </div>
        <p className="text-sm text-mute leading-relaxed">{current.body}</p>
        <div className="flex items-center justify-between pt-2">
          <button type="button" onClick={finish} className="text-xs text-mute hover:text-foam">
            Skip tour
          </button>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="glass"
              onClick={() => {
                finish();
                navigate(current.route);
              }}
            >
              Open Page
            </Button>
            {step < STEPS.length - 1 ? (
              <Button size="sm" variant="primary" onClick={() => setStep((s) => s + 1)}>
                Next
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={finish}>
                Start Studio
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
