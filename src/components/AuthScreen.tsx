import React, { useMemo, useState } from 'react';
import { Check, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { isSupabaseAuth, supabase } from '../lib/supabase';
import type { AuthUser } from '../types';
import { ForgotPassword } from './ForgotPassword';
import { DeskBackdropArt, PaceBuddy } from './Mascot';

interface AuthScreenProps {
  initialMode: 'login' | 'register';
  initialForgot?: boolean;
  onAuthenticated: (user: AuthUser, recoveryCode?: string) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode,
  initialForgot = false,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [forgot, setForgot] = useState(initialForgot);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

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
    setForgot(false);
    setErrorMsg(null);
    setInfoMsg(null);
    const targetPath = next === 'register' ? '/register' : '/login';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  };

  const openForgot = () => {
    setForgot(true);
    setErrorMsg(null);
    setInfoMsg(null);
    if (window.location.pathname !== '/forgot-password') {
      window.history.pushState(null, '', '/forgot-password');
    }
  };

  const closeForgot = () => {
    setForgot(false);
    setErrorMsg(null);
    setInfoMsg(null);
    if (window.location.pathname !== '/login') {
      window.history.pushState(null, '', '/login');
    }
  };

  const handleSupabaseSubmit = async () => {
    if (!supabase) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('Enter your email address.');
      return;
    }

    if (mode === 'register') {
      const trimmedName = username.trim();
      if (trimmedName.length < 2) {
        setErrorMsg('Enter a display name (at least 2 characters).');
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: { username: trimmedName },
          emailRedirectTo: `${window.location.origin}/`,
        },
      });
      if (error) {
        throw new Error(error.message);
      }
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setErrorMsg('An account with this email already exists. Try signing in instead.');
        return;
      }
      if (!data.session) {
        setInfoMsg('Check your email to confirm your account, then sign in.');
        return;
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (error) {
        throw new Error(error.message);
      }
    }

    const meRes = await apiFetch('/api/auth/me');
    const meData = (await meRes.json()) as { user?: AuthUser; error?: string };
    if (!meRes.ok || !meData.user) {
      throw new Error(meData.error ?? 'Could not load your account. Please try again.');
    }
    if (window.location.pathname !== '/') {
      window.history.pushState(null, '', '/');
    }
    onAuthenticated(meData.user);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (mode === 'register' && !pwRules.allValid) {
      setErrorMsg(
        'Password must be at least 8 characters and include letters, a capital letter, and a number.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (isSupabaseAuth) {
        await handleSupabaseSubmit();
        return;
      }

      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        recoveryCode?: string;
        error?: string;
      };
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

  if (forgot) {
    return (
      <ForgotPassword
        mode="request"
        onBack={closeForgot}
        onDone={(user, code) => onAuthenticated(user, code)}
      />
    );
  }

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-5 sm:py-10">
      <DeskBackdropArt companionMood={mode === 'register' ? 'high' : 'medium'} />

      <div className="relative z-10 w-full max-w-[860px] grid gap-4 md:gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,390px)] items-center">
        {/* Left: Calm welcome & clean tilted mini cards */}
        <div className="space-y-2.5 md:space-y-5 text-center md:text-left">
          <div className="inline-flex items-center gap-2.5 sm:gap-3">
            <PaceBuddy
              mood={mode === 'register' ? 'high' : 'medium'}
              size={48}
              className="shrink-0 sm:h-[60px] sm:w-[60px]"
            />
            <span className="font-display text-2xl sm:text-3xl font-black tracking-tight text-[var(--ink)]">
              Pace
            </span>
          </div>

          <h1 className="font-display text-[26px] sm:text-[38px] font-black leading-[1.14] text-[var(--ink)]">
            Match your tasks to the energy you have right now.
          </h1>
          <p className="hidden sm:block text-[15px] text-[var(--muted)] max-w-md mx-auto md:mx-0">
            Break messy to-dos into realistic timeblocks, run focused sprints up to 8 hours, and keep your daily streak going.
          </p>

          <div className="hidden md:grid grid-cols-2 gap-3 max-w-[400px] pt-1">
            <div
              className="glass-sheet card-drift p-4 text-left space-y-2"
              style={{ '--card-tilt': '-2deg' } as React.CSSProperties}
            >
              <span className="block text-[11px] font-extrabold uppercase tracking-[0.07em] text-[var(--accent)]">
                Energy-matched
              </span>
              <div className="flex flex-col gap-1.5">
                <span className="kind-pill-warmup inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold whitespace-nowrap">
                  15m warm-up
                </span>
                <span className="kind-pill-focus inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold whitespace-nowrap">
                  25m focus sprint
                </span>
                <span className="kind-pill-break inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold whitespace-nowrap">
                  5m break
                </span>
              </div>
            </div>

            <div
              className="glass-sheet card-drift p-4 text-left flex flex-col justify-between"
              style={{ '--card-tilt': '2deg', animationDelay: '0.6s' } as React.CSSProperties}
            >
              <span className="block text-[11px] font-extrabold uppercase tracking-[0.07em] text-[var(--done)]">
                Focus timer
              </span>
              <p className="font-display my-1 text-3xl font-black tabular-nums leading-none text-[var(--ink)]">
                25:00
              </p>
              <p className="text-xs font-bold text-[var(--muted)] whitespace-nowrap">
                Custom up to 8 hours
              </p>
            </div>
          </div>
        </div>

        {/* Right: Login / Register Card */}
        <section className="glass-sheet p-5 sm:p-7">
          <div className="flex rounded-full bg-white/65 p-1 border border-white/85 mb-5">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`flex-1 min-h-[44px] rounded-full text-sm font-extrabold cursor-pointer transition-colors ${
                mode === 'login'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`flex-1 min-h-[44px] rounded-full text-sm font-extrabold cursor-pointer transition-colors ${
                mode === 'register'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Register
            </button>
          </div>

          <h2 className="font-display text-2xl font-black">
            {mode === 'login'
              ? 'Welcome back'
              : isSupabaseAuth
              ? 'Create your account'
              : 'Pick a username'}
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {mode === 'login'
              ? 'Sign in to open today’s schedule.'
              : isSupabaseAuth
              ? 'Create your Pace account to sync plans across devices.'
              : 'Just a username and strong password—no email needed.'}
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-red-200 bg-red-50/95 px-4 py-3 text-sm font-bold text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/95 px-4 py-3 text-sm font-bold text-emerald-900 space-y-2"
            >
              <p>{infoMsg}</p>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex min-h-[36px] items-center rounded-full bg-[var(--accent)] px-3.5 text-xs font-extrabold text-white cursor-pointer"
              >
                Go to sign in
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {(!isSupabaseAuth || mode === 'register') && (
              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)] mb-1.5"
                >
                  {isSupabaseAuth ? 'Display name' : 'Username'}
                </label>
                <div className="relative flex items-center">
                  <User className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                  <input
                    id="auth-username"
                    type="text"
                    autoComplete={isSupabaseAuth ? 'name' : 'username'}
                    autoCapitalize={isSupabaseAuth ? 'words' : 'none'}
                    autoCorrect="off"
                    minLength={isSupabaseAuth ? 2 : undefined}
                    maxLength={isSupabaseAuth ? 40 : undefined}
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. Michael"
                    className="w-full min-h-[48px] rounded-2xl border border-white/85 bg-white/85 pl-10 pr-4 text-base sm:text-[15px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {isSupabaseAuth && (
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)] mb-1.5"
                >
                  Email
                </label>
                <div className="relative flex items-center">
                  <Mail className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full min-h-[48px] rounded-2xl border border-white/85 bg-white/85 pl-10 pr-4 text-base sm:text-[15px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)] mb-1.5"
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
                  className="w-full min-h-[48px] rounded-2xl border border-white/85 bg-white/85 pl-10 pr-12 text-base sm:text-[15px] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 flex h-11 w-11 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div className="rounded-2xl border border-white/80 bg-white/65 p-3.5 space-y-1.5">
                <p className="text-xs font-extrabold text-[var(--muted)]">Password requirements</p>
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
                        rule.ok ? 'text-[var(--done)]' : 'text-[var(--muted)]'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                          rule.ok ? 'bg-[var(--done)] text-white' : 'bg-black/10 text-transparent'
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
                ? 'Start using Pace'
                : 'Sign in'}
            </button>

            {mode === 'login' && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={openForgot}
                  className="inline-flex min-h-[44px] items-center justify-center text-xs font-extrabold text-[var(--muted)] hover:text-[var(--accent)] hover:underline cursor-pointer px-3"
                >
                  Forgot password?
                </button>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
};
