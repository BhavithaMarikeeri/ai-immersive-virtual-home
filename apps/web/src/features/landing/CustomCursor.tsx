import { useEffect, useState } from 'react';

export function CustomCursor({ enabled }: { enabled: boolean }) {
  const [pos, setPos] = useState({ x: -100, y: -100 });
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const fine = window.matchMedia?.('(pointer: fine)').matches;
    if (!fine) return;
    const onMove = (e: MouseEvent) => setPos({ x: e.clientX, y: e.clientY });
    const onDown = () => setActive(true);
    const onUp = () => setActive(false);
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      className="fixed inset-0 pointer-events-none z-50 hidden md:block"
      aria-hidden="true"
    >
      <div
        className={`w-7 h-7 -ml-3.5 -mt-3.5 rounded-full border border-[#E8B86D]/70 transition-transform duration-75 ${active ? 'scale-75 bg-[#E8B86D]/20' : 'scale-100'}`}
        style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0) scale(${active ? 0.75 : 1})` }}
      />
      <div
        className="w-1.5 h-1.5 -ml-[3px] -mt-[3px] rounded-full bg-[#2EE6D6] absolute top-0 left-0"
        style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      />
    </div>
  );
}
