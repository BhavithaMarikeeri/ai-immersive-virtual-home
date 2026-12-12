import type { ReactNode } from 'react';

type Tone = 'gold' | 'teal' | 'muted' | 'danger' | 'ok';

const tones: Record<Tone, string> = {
  gold: 'bg-[#E8B86D]/15 text-[#E8B86D] border-[#E8B86D]/35',
  teal: 'bg-[#2EE6D6]/15 text-[#2EE6D6] border-[#2EE6D6]/35',
  muted: 'bg-white/5 text-mute border-line',
  danger: 'bg-[#ff8b7a]/15 text-[#ff8b7a] border-[#ff8b7a]/35',
  ok: 'bg-[#8ddeb6]/15 text-[#8ddeb6] border-[#8ddeb6]/35',
};

export function Badge({ tone = 'muted', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}
