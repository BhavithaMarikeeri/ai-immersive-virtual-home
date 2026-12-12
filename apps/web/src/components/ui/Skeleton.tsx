import type { ReactNode } from 'react';
import { Compass } from 'lucide-react';

export function Skeleton({ className = 'h-6 w-full' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-white/10 ${className}`} aria-hidden="true" />;
}

export function EmptyState({
  title,
  body,
  action,
  icon,
}: {
  title: string;
  body: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="glass rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-3 border border-line">
      <div className="w-12 h-12 rounded-2xl bg-[#E8B86D]/15 border border-[#E8B86D]/35 flex items-center justify-center text-[#E8B86D]">
        {icon ?? <Compass className="w-6 h-6" />}
      </div>
      <h3 className="font-display text-lg font-semibold text-foam">{title}</h3>
      <p className="text-sm text-mute max-w-md">{body}</p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
