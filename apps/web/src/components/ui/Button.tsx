import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'glass' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary: 'bg-[#E8B86D] text-[#070B14] font-semibold hover:brightness-110 shadow-[0_0_24px_rgba(232,184,109,0.28)]',
  secondary: 'bg-[#2EE6D6]/15 text-[#2EE6D6] border border-[#2EE6D6]/40 hover:bg-[#2EE6D6]/25',
  glass: 'glass text-foam hover:border-gold/50 hover:shadow-glow',
  ghost: 'bg-transparent text-foam/80 hover:bg-white/5 hover:text-foam',
  danger: 'bg-[#ff8b7a]/15 text-[#ff8b7a] border border-[#ff8b7a]/40 hover:bg-[#ff8b7a]/25',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm rounded-xl gap-2',
  lg: 'h-12 px-6 text-base rounded-2xl gap-2.5',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'glass', size = 'md', loading, icon, children, className = '', disabled, ...rest }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none select-none ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';
