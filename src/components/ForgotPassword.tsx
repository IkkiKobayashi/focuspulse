import React, { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Eye, EyeOff, KeyRound, Lock, User } from 'lucide-react';
import type { AuthUser } from '../types';
import { DeskBackdropArt, PaceBuddy } from './Mascot';

interface ForgotPasswordProps {
  onBack: () => void;
  onDone: (user: AuthUser, recoveryCode: string) => void;
}

export const ForgotPassword: React.FC<ForgotPasswordProps> = ({ onBack, onDone }) => {
  const [username, setUsername] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    if (!pwRules.allValid) {
      setErrorMsg(
        'New password must be at least 8 characters and include letters, a capital letter, and a number.'
      );
      return;
    }

    setSubmitting(true);
    try {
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

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-8">
      <DeskBackdropArt companionMood="low" />

      <section className="glass-sheet relative z-10 w-full max-w-[420px] p-6 sm:p-7 space-y-4">
        <div className="flex items-center gap-3">
          <PaceBuddy mood="low" size={48} className="shrink-0" />
          <div>
            <h1 className="font-display text-2xl font-black text-[var(--ink)] leading-tight">
              Reset your password
            </h1>
            <p className="text-sm text-[var(--muted)]">
              Enter the recovery code you saved when you signed up.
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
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

          <button type="submit" disabled={submitting} className="pill-btn pill-btn-primary w-full">
            {submitting ? 'Resetting password...' : 'Reset password'}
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
