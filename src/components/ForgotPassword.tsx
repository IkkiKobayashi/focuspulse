import React, { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Eye, EyeOff, KeyRound, Lock, Mail, User } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { isSupabaseAuth, supabase } from '../lib/supabase';
import type { AuthUser } from '../types';
import { DeskBackdropArt, PaceBuddy } from './Mascot';

interface ForgotPasswordProps {
  mode?: 'request' | 'update';
  initialError?: string | null;
  onBack: () => void;
  onDone: (user: AuthUser, recoveryCode?: string) => void;
}

export const ForgotPassword: React.FC<ForgotPasswordProps> = ({
  mode = 'request',
  initialError = null,
  onBack,
  onDone,
}) => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError ?? null);
  const [sentMsg, setSentMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(initialError ?? null);
  }, [initialError]);

  const pwRules = useMemo(() => {
    const hasMinLength = newPassword.length >= 8;
    const hasLetter = /[a-zA-Z]/.test(newPassword);
    const hasUppercase = /[A-Z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    return {
      hasMinLength,
      hasLetter,
      hasUppercase,
      hasNumber,
      allValid: hasMinLength && hasLetter && hasUppercase && hasNumber,
    };
  }, [newPassword]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSentMsg(null);

    if (isSupabaseAuth && supabase && mode === 'request') {
      const trimmedEmail = email.trim();
      if (!trimmedEmail) {
        setErrorMsg('Enter your email address.');
        return;
      }
      setSubmitting(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw new Error(error.message);
        setSentMsg('If an account exists for that email, we sent a password reset link.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not send reset email.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!pwRules.allValid) {
      setErrorMsg(
        'New password must be at least 8 characters and include letters, a capital letter, and a number.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (isSupabaseAuth && supabase && mode === 'update') {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) throw new Error(error.message);
        const meRes = await apiFetch('/api/auth/me');
        const meData = (await meRes.json()) as { user?: AuthUser; error?: string };
        if (!meRes.ok || !meData.user) {
          throw new Error(meData.error ?? 'Password updated, please sign in.');
        }
        if (window.location.pathname !== '/' || window.location.search || window.location.hash) {
          window.history.replaceState(null, '', '/');
        }
        onDone(meData.user);
        return;
      }

      const res = await fetch('/api/auth/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          recoveryCode: recoveryCode.trim(),
          newPassword,
        }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        recoveryCode?: string;
        error?: string;
      };
      if (!res.ok || !data.user || !data.recoveryCode) {
        throw new Error(data.error ?? 'Could not reset your password.');
      }
      if (window.location.pathname !== '/') {
        window.history.pushState(null, '', '/');
      }
      onDone(data.user, data.recoveryCode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  const isEmailRequest = isSupabaseAuth && mode === 'request';
  const isSupabaseUpdate = isSupabaseAuth && mode === 'update';

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-8">
      <DeskBackdropArt companionMood="low" />

      <section className="glass-sheet relative z-10 w-full max-w-[420px] p-6 sm:p-7 space-y-4">
        <div className="flex items-center gap-3">
          <PaceBuddy mood="low" size={48} className="shrink-0" />
          <div>
            <h1 className="font-display text-2xl font-black text-[var(--ink)] leading-tight">
              {isSupabaseUpdate ? 'Choose a new password' : 'Reset your password'}
            </h1>
            <p className="text-sm text-[var(--muted)]">
              {isEmailRequest
                ? 'We’ll email you a secure link to pick a new password.'
                : isSupabaseUpdate
                ? 'Set a strong password to get back to your schedule.'
                : 'Enter the recovery code you saved when you signed up.'}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50/95 px-4 py-3 text-sm font-bold text-red-800"
          >
            {errorMsg}
          </div>
        )}

        {sentMsg && (
          <div
            role="status"
            className="rounded-2xl border border-emerald-200 bg-emerald-50/95 px-4 py-3 text-sm font-bold text-emerald-900"
          >
            {sentMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {isEmailRequest && (
            <div>
              <label
                htmlFor="reset-email"
                className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)] mb-1"
              >
                Email
              </label>
              <div className="relative flex items-center">
                <Mail className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                <input
                  id="reset-email"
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

          {!isSupabaseAuth && (
            <>
              <div>
                <label
                  htmlFor="reset-username"
                  className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)] mb-1"
                >
                  Username
                </label>
                <div className="relative flex items-center">
                  <User className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                  <input
                    id="reset-username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Your username"
                    className="w-full min-h-[48px] rounded-2xl border border-white/85 bg-white/85 pl-10 pr-4 text-base sm:text-[15px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reset-code"
                  className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)] mb-1"
                >
                  Recovery code
                </label>
                <div className="relative flex items-center">
                  <KeyRound className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                  <input
                    id="reset-code"
                    type="text"
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
                    className="w-full min-h-[48px] rounded-2xl border border-white/85 bg-white/85 pl-10 pr-4 text-base sm:text-[15px] font-bold tracking-wider uppercase focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {!isEmailRequest && (
            <>
              <div>
                <label
                  htmlFor="reset-password"
                  className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)] mb-1"
                >
                  New password
                </label>
                <div className="relative flex items-center">
                  <Lock className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
                  <input
                    id="reset-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Create a new password"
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

              <ul className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/80 bg-white/65 p-3 text-xs font-bold">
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
            </>
          )}

          <button type="submit" disabled={submitting} className="pill-btn pill-btn-primary w-full">
            {submitting
              ? isEmailRequest
                ? 'Sending link...'
                : 'Resetting password...'
              : isEmailRequest
              ? 'Send reset link'
              : isSupabaseUpdate
              ? 'Save new password'
              : 'Reset password'}
          </button>
        </form>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 text-sm font-extrabold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to sign in
        </button>
      </section>
    </div>
  );
};
