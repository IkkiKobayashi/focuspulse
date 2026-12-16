import { ForgotPassword } from './ForgotPassword';
import React, { useMemo, useState } from 'react';
import { Check, Eye, EyeOff, Lock, User } from 'lucide-react';
import type { AuthUser } from '../types';
import { DeskBackdropArt, DeskBuddy } from './Mascot';

interface AuthScreenProps {
  initialMode: 'login' | 'register';
  onAuthenticated: (user: AuthUser, recoveryCode?: string) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ initialMode, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [forgot, setForgot] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pwRules = useMemo(() => {
    const hasMinLength = password.length >= 8;
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasUppercase = /[A-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    return {
      hasMinLength,
      hasLetter,
      hasUppercase,
      hasNumber,
      allValid: hasMinLength && hasLetter && hasUppercase && hasNumber,
    };
  }, [password]);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setErrorMsg(null);
    const targetPath = next === 'register' ? '/register' : '/login';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'register' && !pwRules.allValid) {
      setErrorMsg(
        'Password must be at least 8 characters and include letters, a capital letter, and a number.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as { user?: AuthUser; recoveryCode?: string; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error ?? 'Authentication failed.');
      }
      if (window.location.pathname !== '/') {
        window.history.pushState(null, '', '/');
      }
      onAuthenticated(data.user, data.recoveryCode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  if (forgot) return <ForgotPassword onBack={() => setForgot(false)} onDone={onAuthenticated} />;

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-10">
      <DeskBackdropArt />

      <div className="relative z-10 w-full max-w-[960px] grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)] items-center">
        {/* Left: Calm welcome & drifted mini preview cards */}
        <div className="space-y-6 text-center md:text-left">
          <div className="inline-flex items-center gap-3">
            <DeskBuddy mood="calm" size={56} />
            <span className="font-display text-3xl font-extrabold text-[var(--ink)]">
              FocusPulse
            </span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-extrabold leading-tight text-[var(--ink)]">
            Match your tasks to the energy you have right now.
          </h1>
          <p className="text-base text-[var(--muted)] max-w-md mx-auto md:mx-0">
            Turn messy to-dos into realistic timeboxed blocks, adjust your timer up to 8 hours, and keep your daily focus streak alive.
          </p>

          <div className="hidden md:grid grid-cols-2 gap-3 max-w-md pt-2">
            <div
              className="glass-sheet p-4 text-left"
              style={{ transform: 'rotate(-2deg)' }}
            >
              <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--accent)]">
                Energy-matched
              </span>
              <p className="font-display mt-1 text-base font-bold">
                15m warm-up · 25m sprint
              </p>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Flexible windows from 15m up to 8h
              </p>
            </div>

            <div
              className="glass-sheet p-4 text-left"
              style={{ transform: 'rotate(2deg)' }}
            >
              <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--done)]">
                Adjustable timer
              </span>
              <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                01:30:00
              </p>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Custom durations up to 8 hours
              </p>
            </div>
          </div>
        </div>

        {/* Right: Login / Register Form */}
        <section className="glass-sheet p-6 sm:p-8">
          <div className="flex rounded-full bg-white/60 p-1 border border-white/80 mb-6">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`flex-1 min-h-[42px] rounded-full text-sm font-bold cursor-pointer transition-colors ${
                mode === 'login'
                  ? 'bg-[#0F766E] text-white shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`flex-1 min-h-[42px] rounded-full text-sm font-bold cursor-pointer transition-colors ${
                mode === 'register'
                  ? 'bg-[#0F766E] text-white shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Register
            </button>
          </div>

          <h2 className="font-display text-2xl font-extrabold">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {mode === 'login'
              ? 'Sign in with your username and password to open your schedule.'
              : 'Just pick a username and a strong password—no email needed.'}
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-red-200 bg-red-50/95 px-4 py-3 text-sm font-bold text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="auth-username"
                className="block text-xs font-bold uppercase tracking-[0.07em] text-[var(--muted)] mb-1.5"
              >
                Username
              </label>
              <div className="relative flex items-center">
                <User className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. Michael"
                  className="w-full min-h-[46px] rounded-2xl border border-white/85 bg-white/80 pl-10 pr-4 text-[15px] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-bold uppercase tracking-[0.07em] text-[var(--muted)] mb-1.5"
              >
                Password
              </label>
              <div className="relative flex items-center">
                <Lock className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full min-h-[46px] rounded-2xl border border-white/85 bg-white/80 pl-10 pr-12 text-[15px] focus:border-[#0F766E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div className="rounded-2xl border border-white/80 bg-white/60 p-3.5 space-y-1.5">
                <p className="text-xs font-bold text-[var(--muted)]">Password requirements</p>
                <ul className="grid grid-cols-2 gap-1.5 text-xs font-bold">
                  {[
                    { ok: pwRules.hasMinLength, label: '8+ characters' },
                    { ok: pwRules.hasLetter, label: 'Includes letters' },
                    { ok: pwRules.hasUppercase, label: '1+ capital letter' },
                    { ok: pwRules.hasNumber, label: '1+ number' },
                  ].map((rule) => (
                    <li
                      key={rule.label}
                      className={`flex items-center gap-1.5 ${
                        rule.ok ? 'text-[#15803D]' : 'text-[var(--muted)]'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-full ${
                          rule.ok ? 'bg-[#15803D] text-white' : 'bg-[#0F766E]/15 text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                      <span>{rule.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="pill-btn pill-btn-primary w-full"
            >
              {submitting
                ? mode === 'register'
                  ? 'Creating account...'
                  : 'Signing in...'
                : mode === 'register'
                ? 'Create account'
                : 'Sign in'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[var(--muted)]">
            {mode === 'login' && <button type="button" onClick={() => setForgot(true)} className="text-sm underline">Forgot password?</button>}
            {mode === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-bold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-bold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </section>
      </div>
    </div>
  );
};
