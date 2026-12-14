import React from 'react';
import { Check, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import type { TimeboxBlock } from '../types';
import { DeskBuddy } from './Mascot';

interface FocusTimerViewProps {
  block: TimeboxBlock | null;
  secondsLeft: number;
  running: boolean;
  onToggleRun: () => void;
  onReset: () => void;
  onFinishBlock: () => void;
  onBackToday: () => void;
}

export const FocusTimerView: React.FC<FocusTimerViewProps> = ({
  block,
  secondsLeft,
  running,
  onToggleRun,
  onReset,
  onFinishBlock,
  onBackToday,
}) => {
  if (!block) {
    return (
      <div className="glass-sheet p-8 text-center">
        <div className="mx-auto mb-3 flex justify-center">
          <DeskBuddy mood="cheer" size={92} />
        </div>
        <h2 className="font-display text-2xl font-extrabold">All caught up. Nice work!</h2>
        <p className="mt-2 text-[var(--muted)]">
          Every block in your current plan is checked off. Head back to Today to add another step or generate a fresh flow.
        </p>
        <button type="button" onClick={onBackToday} className="pill-btn pill-btn-primary mt-6">
          Back to Today
        </button>
      </div>
    );
  }

  const totalSeconds = Math.max(60, block.durationMinutes * 60);
  const progress = Math.min(1, Math.max(0, 1 - secondsLeft / totalSeconds));
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const radius = 108;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
      <section className="glass-sheet flex flex-col items-center p-6 sm:p-8 text-center">
        <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
          {block.kind === 'break' ? 'Recovery break' : block.kind === 'warmup' ? 'Warm-up block' : 'Focus block'} · {block.startLabel}–{block.endLabel}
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
            <span className="font-display tabular-nums text-[54px] font-extrabold leading-none text-[var(--ink)]">
              {formatted}
            </span>
            <span className="mt-2 text-sm text-[var(--muted)]">left in this block</span>
          </div>
        </div>

        <h2 className="font-display mt-5 max-w-md text-xl font-bold leading-snug">{block.title}</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">From: {block.parentTask}</p>

        <div className="mt-6 flex w-full max-w-md flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onToggleRun}
            className="pill-btn pill-btn-glass flex-1 min-w-[130px]"
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? 'Pause' : 'Resume'}
          </button>

          <button
            type="button"
            onClick={onFinishBlock}
            className="pill-btn pill-btn-primary flex-1 min-w-[150px]"
          >
            <Check className="h-4 w-4" />
            Finish block
          </button>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" />
          Reset timer to {block.durationMinutes}m
        </button>
      </section>

      <aside className="flex flex-col gap-5">
        <div className="glass-sheet p-5">
          <div className="flex items-center gap-2 text-[var(--accent)]">
            <Sparkles className="h-4 w-4" />
            <h3 className="font-display text-lg font-bold text-[var(--ink)]">How to tackle this step</h3>
          </div>
          <p className="mt-2 text-[15px] text-[var(--ink)]">{block.tip}</p>
        </div>

        <div className="glass-sheet p-5">
          <h3 className="font-display text-lg font-bold">Block target</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Designed for {block.durationMinutes} minutes so you stay fresh without dragging out one task.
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
