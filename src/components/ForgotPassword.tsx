import { useState, type FormEvent } from 'react';
import type { AuthUser } from '../types';

export function ForgotPassword({ onBack, onDone }: { onBack: () => void; onDone: (u: AuthUser, code: string) => void }) {
  const [f, setF] = useState({ username: '', recoveryCode: '', newPassword: '' });
  const [err, setErr] = useState('');
  const field = (k: keyof typeof f, label: string, type = 'text') => (
    <label className="block text-sm font-bold">{label}
      <input type={type} required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}
        className="mt-1 w-full rounded-xl border bg-white/80 px-3 py-2" />
    </label>
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/auth/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
    const data = (await res.json()) as { user?: AuthUser; recoveryCode?: string; error?: string };
    if (res.ok && data.user && data.recoveryCode) onDone(data.user, data.recoveryCode);
    else setErr(data.error ?? 'Could not reset your password.');
  };
  return (
    <form onSubmit={submit} className="glass-sheet mx-auto mt-10 max-w-md space-y-3 p-6">
      <h2 className="font-display text-xl font-extrabold">Reset your password</h2>
      <p className="text-sm text-[var(--muted)]">Use the recovery code you saved when you signed up.</p>
      {field('username', 'Username')}{field('recoveryCode', 'Recovery code')}{field('newPassword', 'New password', 'password')}
      {err && <p role="alert" className="text-sm font-bold text-red-700">{err}</p>}
      <button type="submit" className="pill-btn pill-btn-primary w-full">Reset password</button>
      <button type="button" onClick={onBack} className="text-sm underline">Back to sign in</button>
    </form>
  );
}
