import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowRight, KeyRound, Sparkles, UserCheck } from 'lucide-react';
import { Button, GlassCard, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

function passwordStrength(pw: string): { score: number; label: string; color: string } {
  let s = 0;
  if (pw.length >= 8) s += 1;
  if (/[A-Z]/.test(pw)) s += 1;
  if (/[a-z]/.test(pw)) s += 1;
  if (/[0-9]/.test(pw)) s += 1;
  if (/[^A-Za-z0-9]/.test(pw)) s += 1;
  if (s <= 2) return { score: s, label: 'Weak', color: 'bg-[#ff8b7a]' };
  if (s <= 3) return { score: s, label: 'Fair', color: 'bg-[#E8B86D]' };
  return { score: s, label: 'Strong', color: 'bg-[#8ddeb6]' };
}

export function AuthPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const resetToken = params.get('token') ?? '';
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tokenInput, setTokenInput] = useState(resetToken);
  const [loading, setLoading] = useState(false);

  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const continueAsGuest = useAuthStore((s) => s.continueAsGuest);
  const sessionMessage = useAuthStore((s) => s.sessionMessage);
  const clearSessionMessage = useAuthStore((s) => s.clearSessionMessage);
  const [formError, setFormError] = useState<string | null>(null);

  const strength = useMemo(() => passwordStrength(password), [password]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    clearSessionMessage();
    if (mode === 'register' || mode === 'reset') {
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
        const msg = 'Password must be at least 8 characters with uppercase, lowercase, and a number.';
        setFormError(msg);
        toast.error(msg);
        return;
      }
    }
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
        toast.success('Welcome back to the studio');
        navigate('/dashboard');
      } else if (mode === 'register') {
        await register(name.trim(), email.trim(), password);
        toast.success('Account created — ready to design');
        navigate('/dashboard');
      } else if (mode === 'forgot') {
        await api('/api/v1/auth/forgot', { method: 'POST', body: JSON.stringify({ email: email.trim() }) });
        toast.success(t('auth.sent'));
        setMode('login');
      } else {
        await api('/api/v1/auth/reset', { method: 'POST', body: JSON.stringify({ token: tokenInput.trim(), password }) });
        toast.success('Password updated. Please sign in.');
        setMode('login');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleDemo() {
    setLoading(true);
    try {
      await login('demo@aifuture.home', 'Demo@12345');
      toast.success('Signed in as Demo Designer');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex-1 flex items-center justify-center p-4 py-12">
      <GlassCard className="w-full max-w-md space-y-6" padding="lg">
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-[0.2em] text-gold font-medium">{t('brand')}</p>
          <h1 className="font-display text-2xl font-bold text-foam">
            {mode === 'login' && t('auth.login')}
            {mode === 'register' && t('auth.register')}
            {mode === 'forgot' && t('auth.forgot')}
            {mode === 'reset' && t('auth.reset')}
          </h1>
        </div>

        <div className="flex gap-2 rounded-xl bg-white/5 p-1 border border-line">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition ${mode === 'login' ? 'bg-[#E8B86D] text-[#070B14]' : 'text-mute hover:text-foam'}`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition ${mode === 'register' ? 'bg-[#E8B86D] text-[#070B14]' : 'text-mute hover:text-foam'}`}
          >
            Register
          </button>
        </div>

        {(sessionMessage || formError) && (
          <div role="alert" className="rounded-xl border border-[#ff8b7a]/40 bg-[#ff8b7a]/10 px-3 py-2 text-xs text-[#ffb4a8]">
            {formError || sessionMessage}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          {mode === 'register' && (
            <Input label={t('auth.name')} value={name} onChange={(e) => setName(e.target.value)} required minLength={2} placeholder="Aarav Rao" />
          )}
          {mode !== 'reset' && (
            <Input label={t('auth.email')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" />
          )}
          {mode === 'reset' && (
            <Input label="Reset Token" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} required placeholder="Paste token from console" />
          )}
          {mode !== 'forgot' && (
            <div className="space-y-2">
              <Input
                label={t('auth.password')}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === 'login' ? 1 : 8}
                placeholder="Min 8 chars, upper, lower, digit"
              />
              {(mode === 'register' || mode === 'reset') && password.length > 0 && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div className={`h-full transition-all ${strength.color}`} style={{ width: `${(strength.score / 5) * 100}%` }} />
                  </div>
                  <p className="text-[11px] text-mute">Password strength: {strength.label}</p>
                </div>
              )}
            </div>
          )}

          <Button type="submit" variant="primary" className="w-full" loading={loading} icon={<ArrowRight className="w-4 h-4" />}>
            {mode === 'login' && t('auth.submitLogin')}
            {mode === 'register' && t('auth.submitRegister')}
            {mode === 'forgot' && 'Send reset link'}
            {mode === 'reset' && 'Update password'}
          </Button>
        </form>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line">
          <Button type="button" variant="secondary" size="sm" onClick={handleDemo} loading={loading} icon={<UserCheck className="w-3.5 h-3.5" />}>
            {t('auth.demo')}
          </Button>
          <Button
            type="button"
            variant="glass"
            size="sm"
            onClick={() => {
              continueAsGuest();
              toast.success('Guest workspace ready');
              navigate('/editor');
            }}
            icon={<Sparkles className="w-3.5 h-3.5 text-gold" />}
          >
            {t('auth.guest')}
          </Button>
        </div>

        <div className="flex items-center justify-between text-xs text-mute">
          <button type="button" onClick={() => setMode(mode === 'forgot' ? 'login' : 'forgot')} className="hover:text-gold inline-flex items-center gap-1">
            <KeyRound className="w-3 h-3" />
            {mode === 'forgot' ? 'Back to sign in' : t('auth.forgot')}
          </button>
          <button type="button" onClick={() => setMode('reset')} className="hover:text-teal">
            Have a reset token?
          </button>
        </div>
      </GlassCard>
    </div>
  );
}
