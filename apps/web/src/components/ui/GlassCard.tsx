import type { HTMLAttributes, ReactNode } from 'react';

interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  hoverGlow?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const pads = { none: '', sm: 'p-3', md: 'p-5', lg: 'p-7' };

export function GlassCard({ children, hoverGlow = false, padding = 'md', className = '', ...rest }: GlassCardProps) {
  return (
    <div
      className={`glass rounded-2xl transition-all duration-200 ${hoverGlow ? 'hover:border-gold/45 hover:shadow-glow' : ''} ${pads[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
