import React, { useEffect } from 'react';
import { Battery, BatteryCharging, BatteryFull, Sparkles, X } from 'lucide-react';
import type { EnergyLevel } from '../types';
import { DurationPicker } from './DurationPicker';
import { PaceBuddy } from './Mascot';

const SAMPLE_DUMPS: Record<EnergyLevel, string> = {
  low: 'Reply to group chat about project slides, tidy desktop folder, skim IT 204 summary notes, stretch and drink water',
  medium: 'Review database normalization notes, finish API validation helper, draft club event announcement, take a short walk',
  high: 'Build user login integration tests, refactor Express error handler, outline capstone architecture slides, stretch and hydrate',
};

const ENERGY_OPTIONS: Array<{
  id: EnergyLevel;
  label: string;
  hint: string;
  Icon: typeof Battery;
}> = [
  {
    id: 'low',
    label: 'Low',
    hint: 'Low · 10–15m gentle starts & quick wins first',
    Icon: Battery,
  },
  {
    id: 'medium',
    label: 'Medium',
    hint: 'Medium · 15m warm-up + steady 25m sprints with breathers',
    Icon: BatteryCharging,
  },
  {
    id: 'high',
    label: 'High',
    hint: 'High · 25m deep sprints on your heaviest tasks first',
    Icon: BatteryFull,
  },
];

interface PlanBuilderModalProps {
  open: boolean;
  energy: EnergyLevel;
  availableMinutes: number;
  brainDump: string;
  generating: boolean;
  onChangeEnergy: (e: EnergyLevel) => void;
  onChangeMinutes: (m: number) => void;
  onChangeBrainDump: (text: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const PlanBuilderModal: React.FC<PlanBuilderModalProps> = ({
  open,
  energy,
  availableMinutes,
  brainDump,
  generating,
  onChangeEnergy,
  onChangeMinutes,
  onChangeBrainDump,
  onSubmit,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeHint = ENERGY_OPTIONS.find((o) => o.id === energy)?.hint ?? '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/25 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-builder-title"
        className="glass-modal sheet-up w-full max-w-[600px] max-h-[90dvh] overflow-y-auto rounded-b-none sm:rounded-b-[28px] p-5 mobile-sheet-pb sm:p-6 space-y-5"
      >
        <div
          className="mx-auto -mt-1 mb-1 h-1.5 w-10 rounded-full bg-[var(--ink)]/15 sm:hidden"
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <PaceBuddy mood={energy} size={52} className="shrink-0" />
            <div>
              <h2 id="plan-builder-title" className="font-display text-xl font-black text-[var(--ink)]">
                Match a plan to your energy
              </h2>
              <p className="text-sm text-[var(--muted)]">
                Drop in your tasks and Pace schedules them starting right now.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plan builder"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/70 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-5">
          {/* Energy Selector + integrated 1-line hint */}
          <div className="space-y-2">
            <span className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)]">
              Current energy
            </span>
            <div className="grid grid-cols-3 gap-2">
              {ENERGY_OPTIONS.map(({ id, label, Icon }) => {
                const selected = energy === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeEnergy(id)}
                    aria-pressed={selected}
                    className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border px-3 text-sm font-extrabold cursor-pointer transition-colors ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm'
                        : 'border-white/85 bg-white/70 text-[var(--ink)] hover:bg-white/95'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs font-bold text-[var(--muted)] px-0.5">{activeHint}</p>
          </div>

          {/* Simplified single-row DurationPicker */}
          <div className="space-y-2">
            <span className="block text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)]">
              Available window
            </span>
            <DurationPicker
              value={availableMinutes}
              minMinutes={15}
              onChange={onChangeMinutes}
              idPrefix="builder"
            />
          </div>

          {/* Brain dump */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="builder-brain-dump"
                className="text-xs font-extrabold uppercase tracking-[0.07em] text-[var(--muted)]"
              >
                Your tasks
              </label>
              <button
                type="button"
                onClick={() => onChangeBrainDump(SAMPLE_DUMPS[energy])}
                className="text-xs font-extrabold text-[var(--accent)] hover:underline cursor-pointer min-h-[44px] px-2 -my-2"
              >
                Load sample
              </button>
            </div>
            <textarea
              id="builder-brain-dump"
              rows={3}
              value={brainDump}
              onChange={(e) => onChangeBrainDump(e.target.value)}
              placeholder="List tasks separated by commas or new lines, e.g. Review notes, finish API helper, stretch"
              className="w-full rounded-2xl border border-white/90 bg-white/85 p-3.5 text-base sm:text-[15px] placeholder:text-[var(--muted)]/80 focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="pill-btn pill-btn-glass"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={generating}
              className="pill-btn pill-btn-primary flex-1 sm:flex-none"
            >
              <Sparkles className="h-4 w-4" />
              {generating ? 'Building flow...' : 'Build my flow'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
