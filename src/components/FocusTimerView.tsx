import React, { useEffect, useState } from 'react';
import { Check, Minus, Pause, Play, Plus, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { TimeboxBlock } from '../types';
import { DeskBuddy } from './Mascot';

const MAX_TIMER_MINUTES = 480; // 8 hours

interface FocusTimerViewProps {
  block: TimeboxBlock | null;
  secondsLeft: number;
  targetMinutes: number;
  running: boolean;
  onToggleRun: () => void;
  onReset: () => void;
  onAdjustDuration: (newMinutes: number) => void;
  onFinishBlock: () => void;
  onBackToday: () => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatMinutesLabel(totalMins: number): string {
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export const FocusTimerView: React.FC<FocusTimerViewProps> = ({
  block,
  secondsLeft,
  targetMinutes,
  running,
  onToggleRun,
  onReset,
  onAdjustDuration,
  onFinishBlock,
  onBackToday,
}) => {
  const [customHours, setCustomHours] = useState(Math.floor(targetMinutes / 60));
  const [customMins, setCustomMins] = useState(targetMinutes % 60);

  useEffect(() => {
    setCustomHours(Math.floor(targetMinutes / 60));
    setCustomMins(targetMinutes % 60);
  }, [targetMinutes]);

  const applyCustomTimer = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = Math.max(1, Math.min(MAX_TIMER_MINUTES, customHours * 60 + customMins));
    onAdjustDuration(raw);
  };

  const totalSeconds = Math.max(60, targetMinutes * 60);
  const progress = Math.min(1, Math.max(0, 1 - secondsLeft / totalSeconds));
  const formatted = formatTimer(secondsLeft);

  const radius = 108;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
      <section className="glass-sheet flex flex-col items-center p-6 sm:p-8 text-center">
        <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
          {block
            ? `${block.kind === 'break' ? 'Recovery break' : block.kind === 'warmup' ? 'Warm-up block' : 'Focus block'} · ${block.startLabel}–${block.endLabel}`
            : `Custom focus timer · ${formatMinutesLabel(targetMinutes)}`}
        </p>

        <div className="relative mt-5 flex items-center justify-center">
          <div className="absolute -top-6 z-10">
            <DeskBuddy mood={running ? 'focused' : 'calm'} size={74} />
          </div>
          <svg width="260" height="260" viewBox="0 0 260 260" className="-rotate-90">
            <circle
              cx="130"
              cy="130"
              r={radius}
              fill="rgba(255, 255, 255, 0.52)"
              stroke="rgba(15, 118, 110, 0.16)"
              strokeWidth="14"
            />
            <circle
              cx="130"
              cy="130"
              r={radius}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 450ms ease-out' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-5">
            <span
              className={`font-display tabular-nums font-extrabold leading-none text-[var(--ink)] ${
                secondsLeft >= 3600 ? 'text-[38px]' : 'text-[54px]'
              }`}
            >
              {formatted}
            </span>
            <span className="mt-2 text-sm text-[var(--muted)]">
              of {formatMinutesLabel(targetMinutes)}
            </span>
          </div>
        </div>

        <h2 className="font-display mt-5 max-w-md text-xl font-bold leading-snug">
          {block ? block.title : 'Open focus session'}
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {block ? `From: ${block.parentTask}` : 'Set any duration from 1 minute up to 8 hours.'}
        </p>

        {/* Quick -5m / +5m nudges */}
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => onAdjustDuration(Math.max(1, targetMinutes - 5))}
            className="pill-btn pill-btn-glass min-h-[40px] px-3.5 text-sm"
            aria-label="Subtract 5 minutes"
          >
            <Minus className="h-3.5 w-3.5" />
            5m
          </button>
          <button
            type="button"
            onClick={() => onAdjustDuration(Math.min(MAX_TIMER_MINUTES, targetMinutes + 5))}
            className="pill-btn pill-btn-glass min-h-[40px] px-3.5 text-sm"
            aria-label="Add 5 minutes"
          >
            <Plus className="h-3.5 w-3.5" />
            5m
          </button>
        </div>

        <div className="mt-5 flex w-full max-w-md flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onToggleRun}
            className="pill-btn pill-btn-glass flex-1 min-w-[130px]"
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? 'Pause' : 'Start'}
          </button>

          {block ? (
            <button
              type="button"
              onClick={onFinishBlock}
              className="pill-btn pill-btn-primary flex-1 min-w-[150px]"
            >
              <Check className="h-4 w-4" />
              Finish block
            </button>
          ) : (
            <button
              type="button"
              onClick={onBackToday}
              className="pill-btn pill-btn-primary flex-1 min-w-[150px]"
            >
              Back to Today
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onReset}
          className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" />
          Reset timer to {formatMinutesLabel(targetMinutes)}
        </button>
      </section>

      <aside className="flex flex-col gap-5">
        {/* Adjustable Timer Control Card (up to 8 hours) */}
        <div className="glass-sheet p-5 space-y-4">
          <div className="flex items-center gap-2 text-[var(--accent)]">
            <SlidersHorizontal className="h-4 w-4" />
            <h3 className="font-display text-lg font-bold text-[var(--ink)]">
              Adjust timer (up to 8h)
            </h3>
          </div>

          <div className="flex flex-wrap gap-2">
            {[15, 25, 45, 60, 120, 240, 480].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => onAdjustDuration(mins)}
                className={`min-h-[40px] rounded-full border px-3.5 text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                  targetMinutes === mins
                    ? 'border-[#0F766E] bg-[#0F766E] text-white'
                    : 'border-white/85 bg-white/70 text-[var(--ink)] hover:bg-white/95'
                }`}
              >
                {formatMinutesLabel(mins)}
              </button>
            ))}
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold text-[var(--muted)] mb-1">
              <span>Quick slider</span>
              <span className="tabular-nums">{formatMinutesLabel(targetMinutes)} / 8h max</span>
            </div>
            <input
              type="range"
              min={5}
              max={MAX_TIMER_MINUTES}
              step={5}
              value={targetMinutes}
              onChange={(e) => onAdjustDuration(Number(e.target.value))}
              aria-label="Timer duration slider"
              className="w-full accent-[#0F766E] cursor-pointer"
            />
          </div>

          <form onSubmit={applyCustomTimer} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
            <div>
              <label htmlFor="timer-hours" className="block text-xs font-bold text-[var(--muted)] mb-1">
                Hours (0–8)
              </label>
              <input
                id="timer-hours"
                type="number"
                min={0}
                max={8}
                value={customHours}
                onChange={(e) => {
                  const h = Math.max(0, Math.min(8, Number(e.target.value) || 0));
                  setCustomHours(h);
                  if (h === 8) setCustomMins(0);
                }}
                className="w-full min-h-[42px] rounded-2xl border border-white/85 bg-white/80 px-3 text-sm font-bold tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="timer-mins" className="block text-xs font-bold text-[var(--muted)] mb-1">
                Minutes
              </label>
              <input
                id="timer-mins"
                type="number"
                min={0}
                max={customHours === 8 ? 0 : 59}
                value={customMins}
                onChange={(e) => {
                  const cap = customHours === 8 ? 0 : 59;
                  setCustomMins(Math.max(0, Math.min(cap, Number(e.target.value) || 0)));
                }}
                className="w-full min-h-[42px] rounded-2xl border border-white/85 bg-white/80 px-3 text-sm font-bold tabular-nums"
              />
            </div>

            <button type="submit" className="pill-btn pill-btn-glass min-h-[42px] px-4 text-sm">
              Set
            </button>
          </form>
        </div>

        <div className="glass-sheet p-5">
          <div className="flex items-center gap-2 text-[var(--accent)]">
            <Sparkles className="h-4 w-4" />
            <h3 className="font-display text-lg font-bold text-[var(--ink)]">How to tackle this step</h3>
          </div>
          <p className="mt-2 text-[15px] text-[var(--ink)]">
            {block
              ? block.tip
              : 'Pick a realistic block length—you can pause or adjust anytime without losing progress.'}
          </p>
          <button
            type="button"
            onClick={onBackToday}
            className="pill-btn pill-btn-glass mt-4 w-full"
          >
            See full schedule
          </button>
        </div>
      </aside>
    </div>
  );
};
