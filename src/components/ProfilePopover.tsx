import React, { useEffect, useRef } from 'react';
import { Check, KeyRound, LogOut, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { ThemeId, UserPreferences } from '../types';
import { playGentleChime } from '../utils/time';

const THEMES: Array<{ id: ThemeId; label: string; swatch: string }> = [
  { id: 'mint', label: 'Mint', swatch: '#0D766E' },
  { id: 'peach', label: 'Sunset Peach', swatch: '#B94A1E' },
  { id: 'sky', label: 'Soft Sky', swatch: '#1D5FA8' },
];

interface ProfilePopoverProps {
  open: boolean;
  username: string;
  email?: string;
  showRecoveryCode?: boolean;
  preferences: UserPreferences;
  anchorClassName?: string;
  mobileSheet?: boolean;
  onClose: () => void;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onRotateRecoveryCode: () => void;
  onLogout: () => void;
}

export const ProfilePopover: React.FC<ProfilePopoverProps> = ({
  open,
  username,
  email,
  showRecoveryCode = true,
  preferences,
  anchorClassName = '',
  mobileSheet = false,
  onClose,
  onUpdatePrefs,
  onRotateRecoveryCode,
  onLogout,
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onClickOutside = (e: MouseEvent) => {
      if (!mobileSheet && ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, [open, onClose, mobileSheet]);

  if (!open) return null;

  const content = (
    <>
      {mobileSheet && (
        <div
          className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-[var(--ink)]/15"
          aria-hidden="true"
        />
      )}
      <div className="flex items-center gap-2.5 pb-2.5 border-b border-[var(--ink)]/10">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-extrabold text-white">
          {username.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate font-extrabold text-sm text-[var(--ink)]">{username}</p>
          <p className="truncate text-xs text-[var(--muted)]">
            {email ?? 'Appearance & preferences'}
          </p>
        </div>
      </div>

      <div>
        <p className="text-[11px] font-extrabold uppercase tracking-[0.07em] text-[var(--muted)] mb-2">
          Theme
        </p>
        <div className="space-y-1">
          {THEMES.map((t) => {
            const active = preferences.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdatePrefs({ theme: t.id })}
                aria-pressed={active}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 text-sm font-bold cursor-pointer transition-colors ${
                  mobileSheet ? 'min-h-[48px]' : 'min-h-[40px]'
                } ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink)] hover:bg-black/5'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className="h-4 w-4 rounded-full border border-white shadow-sm"
                    style={{ backgroundColor: t.swatch }}
                  />
                  <span>{t.label}</span>
                </span>
                {active && <Check className="h-4 w-4" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1 border-t border-[var(--ink)]/10 pt-2.5">
        <div
          className={`flex items-center justify-between gap-2 rounded-xl px-2 hover:bg-black/5 ${
            mobileSheet ? 'min-h-[48px]' : 'min-h-[40px]'
          }`}
        >
          <label className="flex flex-1 cursor-pointer items-center gap-2 text-sm font-bold text-[var(--ink)]">
            {preferences.soundEnabled ? (
              <Volume2 className="h-4 w-4 text-[var(--accent)]" />
            ) : (
              <VolumeX className="h-4 w-4 text-[var(--muted)]" />
            )}
            <span>Timer chime</span>
            <input
              type="checkbox"
              checked={preferences.soundEnabled}
              onChange={(e) => onUpdatePrefs({ soundEnabled: e.target.checked })}
              className="ml-auto h-5 w-5 cursor-pointer"
              style={{ accentColor: 'var(--accent)' }}
            />
          </label>
          <button
            type="button"
            onClick={() => playGentleChime()}
            className={`rounded-full bg-white/85 px-3 text-xs font-extrabold text-[var(--accent)] hover:bg-white cursor-pointer ${
              mobileSheet ? 'min-h-[44px]' : 'py-1 text-[11px]'
            }`}
          >
            Test
          </button>
        </div>

        <label
          className={`flex cursor-pointer items-center justify-between rounded-xl px-2 text-sm font-bold hover:bg-black/5 ${
            mobileSheet ? 'min-h-[48px]' : 'min-h-[40px]'
          }`}
        >
          <span className="flex items-center gap-2 text-[var(--ink)]">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" />
            <span>Reduce effects</span>
          </span>
          <input
            type="checkbox"
            checked={preferences.reduceEffects}
            onChange={(e) => onUpdatePrefs({ reduceEffects: e.target.checked })}
            className="h-5 w-5 cursor-pointer"
            style={{ accentColor: 'var(--accent)' }}
          />
        </label>
      </div>

      <div className="space-y-1 border-t border-[var(--ink)]/10 pt-2">
        {showRecoveryCode && (
          <button
            type="button"
            onClick={() => {
              if (mobileSheet) onClose();
              onRotateRecoveryCode();
            }}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 text-sm font-bold text-[var(--ink)] hover:bg-black/5 cursor-pointer ${
              mobileSheet ? 'min-h-[48px]' : 'min-h-[40px]'
            }`}
          >
            <KeyRound className="h-4 w-4 text-[var(--accent)]" />
            <span>New recovery code</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (mobileSheet) onClose();
            onLogout();
          }}
          className={`flex w-full items-center gap-2.5 rounded-xl px-3 text-sm font-bold text-red-700 hover:bg-red-50 cursor-pointer ${
            mobileSheet ? 'min-h-[48px]' : 'min-h-[42px]'
          }`}
        >
          <LogOut className="h-4 w-4" />
          <span>Log out</span>
        </button>
      </div>
    </>
  );

  if (mobileSheet) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end bg-black/25 backdrop-blur-[2px]"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label="Account and appearance settings"
          className="glass-modal sheet-up w-full max-h-[85dvh] overflow-y-auto rounded-t-[28px] rounded-b-none p-5 mobile-sheet-pb space-y-3.5"
        >
          {content}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Account and appearance settings"
      className={`glass-modal z-50 w-64 p-4 space-y-3.5 ${anchorClassName}`}
    >
      {content}
    </div>
  );
};
