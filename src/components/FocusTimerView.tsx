import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Lightbulb,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { EnergyLevel, TimeboxBlock } from '../types';
import { formatMinutesLabel, formatTimer } from '../utils/time';
import { DurationPicker } from './DurationPicker';
import { PaceBuddy } from './Mascot';

const MAX_TIMER_MINUTES = 480;

interface FocusTimerViewProps {
  block: TimeboxBlock | null;
  upNextBlocks: TimeboxBlock[];
  energy: EnergyLevel;
  secondsLeft: number;
  targetMinutes: number;
  running: boolean;
  justFinished: boolean;
  zenMode: boolean;
  onToggleZen: () => void;
  onToggleRun: () => void;
  onReset: () => void;
  onAdjustDuration: (newMinutes: number) => void;
  onAddFiveMore: () => void;
  onFinishBlock: () => void;
  onStartNextBlock: () => void;
  onSelectBlock: (block: TimeboxBlock) => void;
  onParkThought: (text: string) => Promise<void>;
  onBackToday: () => void;
}

function blockTypeColor(kind: TimeboxBlock['kind']): string {
  if (kind === 'break') return 'kind-pill-break';
  if (kind === 'warmup') return 'kind-pill-warmup';
  return 'kind-pill-focus';
}

function blockTypeStroke(kind?: TimeboxBlock['kind']): string {
  if (kind === 'break') return 'var(--break-fg)';
  if (kind === 'warmup') return '#D97706';
  return 'var(--accent)';
}

export const FocusTimerView: React.FC<FocusTimerViewProps> = ({
  block,
  upNextBlocks,
  energy,
  secondsLeft,
  targetMinutes,
  running,
  justFinished,
  zenMode,
  onToggleZen,
  onToggleRun,
  onReset,
  onAdjustDuration,
  onAddFiveMore,
  onFinishBlock,
  onStartNextBlock,
  onSelectBlock,
  onParkThought,
  onBackToday,
}) => {
  const [showAdjust, setShowAdjust] = useState(false);
  const [thoughtText, setThoughtText] = useState('');
  const [thoughtSaved, setThoughtSaved] = useState(false);

  // Keyboard shortcuts: Space to start/pause, R to reset
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (!justFinished) onToggleRun();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        onReset();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [justFinished, onToggleRun, onReset]);

  const handleParkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = thoughtText.trim();
    if (trimmed.length < 2) return;
    await onParkThought(trimmed);
    setThoughtText('');
    setThoughtSaved(true);
    window.setTimeout(() => setThoughtSaved(false), 2200);
  };

  const totalSeconds = Math.max(60, targetMinutes * 60);
  const progress = justFinished ? 1 : Math.min(1, Math.max(0, 1 - secondsLeft / totalSeconds));
  const nearDone = running || progress >= 0.8;
  const formatted = formatTimer(secondsLeft);

  const radius = 108;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const buddyMood = justFinished ? 'celebrate' : running ? 'focused' : energy;

  return (
    <div
      className={`grid gap-5 rise-in ${
        zenMode ? 'max-w-[620px] mx-auto' : 'md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]'
      }`}
    >
      {/* Main Timer Ring Card */}
      <section className="glass-sheet relative flex flex-col items-center p-4 sm:p-8 text-center">
        <button
          type="button"
          onClick={onToggleZen}
          aria-pressed={zenMode}
          aria-label={zenMode ? 'Exit Zen mode' : 'Enter Zen mode'}
          className="absolute right-3 top-3 sm:right-4 sm:top-4 inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-white/85 bg-white/70 px-3 text-xs font-extrabold text-[var(--muted)] hover:bg-white hover:text-[var(--ink)] cursor-pointer"
        >
          {zenMode ? <Minimize2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" /> : <Maximize2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />}
          <span className={zenMode ? 'inline' : 'hidden sm:inline'}>
            {zenMode ? 'Exit Zen' : 'Zen mode'}
          </span>
        </button>

        <p
          className={`text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--muted)] ${
            zenMode ? 'mt-14 sm:mt-0' : 'mt-12 sm:mt-0'
          }`}
        >
          {block
            ? `${block.kind === 'break' ? 'Recovery break' : block.kind === 'warmup' ? 'Warm-up block' : 'Focus block'} · ${block.startLabel}–${block.endLabel}`
            : `Open focus timer · ${formatMinutesLabel(targetMinutes)}`}
        </p>

        <div className="relative mt-5 sm:mt-6 flex items-center justify-center">
          <div className={`absolute -top-7 z-10 scale-90 sm:scale-100 ${justFinished ? 'mascot-celebrate' : ''}`}>
            <PaceBuddy mood={buddyMood} size={78} />
          </div>
          <svg
            width="260"
            height="260"
            viewBox="0 0 260 260"
            className="-rotate-90 h-[220px] w-[220px] sm:h-[260px] sm:w-[260px]"
          >
            <circle
              cx="130"
              cy="130"
              r={radius}
              fill="rgba(255, 255, 255, 0.56)"
              stroke="var(--accent-ring)"
              strokeWidth="14"
            />
            <circle
              cx="130"
              cy="130"
              r={radius}
              fill="none"
              stroke={justFinished ? 'var(--done)' : blockTypeStroke(block?.kind)}
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 450ms ease-out' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-5">
            <span
              className={`font-display tabular-nums font-black leading-none text-[var(--ink)] ${
                secondsLeft >= 3600 ? 'text-[32px] sm:text-[38px]' : 'text-[46px] sm:text-[56px]'
              }`}
            >
              {formatted}
            </span>
            <span className="mt-1.5 sm:mt-2 text-sm font-bold text-[var(--muted)]">
              {justFinished ? 'Block complete!' : `of ${formatMinutesLabel(targetMinutes)}`}
            </span>
          </div>
        </div>

        <h2 className="font-display mt-4 sm:mt-5 max-w-md text-xl sm:text-2xl font-black leading-snug text-[var(--ink)]">
          {block ? block.title : 'Open focus session'}
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)] max-w-md">
          {justFinished
            ? `Nice work! +${formatMinutesLabel(targetMinutes)} added to today’s focus total.`
            : block
            ? block.tip
            : 'Use presets or custom time up to 8 hours.'}
        </p>

        {/* Celebration / End-of-block state */}
        {justFinished ? (
          <div className="mt-5 flex w-full max-w-md flex-wrap items-center justify-center gap-2.5">
            {upNextBlocks.length > 0 ? (
              <button
                type="button"
                onClick={onStartNextBlock}
                className="pill-btn pill-btn-primary min-h-[48px] flex-1 min-w-[160px]"
              >
                <ArrowRight className="h-4 w-4" />
                Start next block
              </button>
            ) : (
              <button
                type="button"
                onClick={onBackToday}
                className="pill-btn pill-btn-primary min-h-[48px] flex-1 min-w-[160px]"
              >
                Back to Today
              </button>
            )}
            <button
              type="button"
              onClick={onAddFiveMore}
              className="pill-btn pill-btn-glass min-h-[48px] min-w-[120px]"
            >
              <Plus className="h-4 w-4" />
              5m more
            </button>
          </div>
        ) : (
          <>
            {/* Quick -5m / +5m & collapsible duration picker */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onAdjustDuration(Math.max(1, targetMinutes - 5))}
                className="pill-btn pill-btn-glass min-h-[44px] px-3 sm:px-3.5 text-sm"
                aria-label="Subtract 5 minutes"
              >
                <Minus className="h-3.5 w-3.5" />
                5m
              </button>
              <button
                type="button"
                onClick={() => onAdjustDuration(Math.min(MAX_TIMER_MINUTES, targetMinutes + 5))}
                className="pill-btn pill-btn-glass min-h-[44px] px-3 sm:px-3.5 text-sm"
                aria-label="Add 5 minutes"
              >
                <Plus className="h-3.5 w-3.5" />
                5m
              </button>
              <button
                type="button"
                onClick={() => setShowAdjust((s) => !s)}
                aria-expanded={showAdjust}
                className="pill-btn pill-btn-glass min-h-[44px] px-3 sm:px-3.5 text-sm"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span className="sm:hidden">Length</span>
                <span className="hidden sm:inline">Adjust length</span>
              </button>
            </div>

            {showAdjust && (
              <div className="mt-3 w-full max-w-md rounded-2xl border border-white/85 bg-white/60 p-3.5 text-left">
                <DurationPicker
                  value={targetMinutes}
                  minMinutes={1}
                  onChange={(mins) => {
                    onAdjustDuration(mins);
                  }}
                  idPrefix="timer"
                />
              </div>
            )}

            {/* Primary CTA Hierarchy: Start/Pause is solid primary; Finish block is secondary */}
            <div className="mt-5 grid w-full max-w-md grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={onToggleRun}
                className="pill-btn pill-btn-primary min-h-[48px] px-3"
              >
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running ? 'Pause' : 'Start'}
              </button>

              {block ? (
                <button
                  type="button"
                  onClick={onFinishBlock}
                  className={`pill-btn min-h-[48px] px-3 ${
                    nearDone ? 'pill-btn-finish-ready' : 'pill-btn-glass'
                  }`}
                >
                  <Check className="h-4 w-4" />
                  Finish block
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onBackToday}
                  className="pill-btn pill-btn-glass min-h-[48px] px-3"
                >
                  Back to Today
                </button>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-bold text-[var(--muted)]">
              <button
                type="button"
                onClick={onReset}
                className="inline-flex min-h-[44px] items-center gap-1.5 hover:text-[var(--ink)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to {formatMinutesLabel(targetMinutes)}
              </button>
              <span className="hidden sm:inline opacity-80">
                Space to start/pause · R to reset
              </span>
            </div>
          </>
        )}
      </section>

      {/* Right Column (hidden in Zen mode): Up Next + Park a thought + Step tip */}
      {!zenMode && (
        <aside className="flex flex-col gap-4 sm:gap-5">
          {/* Up Next Queue */}
          <section className="glass-sheet p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-black text-[var(--ink)]">Up next</h3>
              <button
                type="button"
                onClick={onBackToday}
                className="inline-flex min-h-[44px] items-center text-xs font-extrabold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Full schedule
              </button>
            </div>

            {upNextBlocks.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">
                This is the last block in today’s flow. Wrap it up to celebrate!
              </p>
            ) : (
              <ul className="space-y-2">
                {upNextBlocks.slice(0, 3).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelectBlock(item)}
                      className="w-full rounded-2xl border border-white/85 bg-white/70 p-3 text-left hover:bg-white cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--muted)] tabular-nums">
                          {item.startLabel}–{item.endLabel} · {formatMinutesLabel(item.durationMinutes)}
                        </span>
                        <span
                          className={`${blockTypeColor(item.kind)} rounded-full px-2 py-0.5 text-[10px] font-extrabold capitalize`}
                        >
                          {item.kind === 'warmup' ? 'warm-up' : item.kind}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-extrabold text-[var(--ink)] line-clamp-1">
                        {item.title}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Park a Thought quick-capture */}
          <section className="glass-sheet p-5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-[#B45309]" />
              <h3 className="font-display text-base font-black text-[var(--ink)]">
                Park a thought
              </h3>
            </div>
            <p className="text-xs text-[var(--muted)]">
              Jot down distractions here so they land in Today’s inbox without breaking focus.
            </p>
            <form onSubmit={handleParkSubmit} className="flex gap-2">
              <label htmlFor="park-thought" className="sr-only">
                Park a distracting thought
              </label>
              <input
                id="park-thought"
                type="text"
                maxLength={200}
                value={thoughtText}
                onChange={(e) => setThoughtText(e.target.value)}
                placeholder="e.g. Email Prof. Santos"
                className="min-w-0 flex-1 min-h-[44px] rounded-full border border-white/85 bg-white/85 px-3.5 text-base sm:text-sm focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="pill-btn pill-btn-glass min-h-[44px] px-4 text-sm shrink-0"
              >
                Park
              </button>
            </form>
            {thoughtSaved && (
              <p role="status" className="text-xs font-extrabold text-[var(--done)]">
                Parked to Today’s inbox.
              </p>
            )}
          </section>

          {/* Step tip */}
          <section className="glass-sheet p-5">
            <div className="flex items-center gap-2 text-[var(--accent)]">
              <Sparkles className="h-4 w-4" />
              <h3 className="font-display text-base font-black text-[var(--ink)]">
                How to tackle this step
              </h3>
            </div>
            <p className="mt-1.5 text-sm text-[var(--muted)]">
              {block
                ? block.tip
                : 'Pick a realistic length—you can pause or adjust anytime without losing progress.'}
            </p>
          </section>
        </aside>
      )}
    </div>
  );
};
