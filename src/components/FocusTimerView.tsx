import React from 'react';
import type { TimeboxBlock } from '../types';

const MAX_TIMER_MINUTES = 480; // 8 hours

interface FocusTimerViewProps {
  block: TimeboxBlock | null;
  secondsLeft: number;
  targetMinutes: number;
  running: boolean;
  finished: boolean;
  onTestSound: () => void;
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
  block, secondsLeft, targetMinutes, running, finished, onTestSound, onToggleRun, onReset, onAdjustDuration, onFinishBlock, onBackToday,
}) => (
  <section className="glass-sheet mx-auto max-w-md p-8 text-center space-y-4">
    <h2 className="font-display text-xl font-bold">{block ? block.title : 'Open focus session'}</h2>
    <p role="timer" className="font-display tabular-nums text-6xl font-extrabold">{formatTimer(secondsLeft)}</p>
    {finished && <p role="alert" className="font-bold text-[var(--accent)]">Time’s up!</p>}
    <div className="flex gap-3">
      <button type="button" onClick={onToggleRun} className="pill-btn pill-btn-primary flex-1">{running ? 'Pause' : 'Start'}</button>
      {block && <button type="button" onClick={onFinishBlock} className="pill-btn pill-btn-glass flex-1">Done</button>}
    </div>
    <details className="text-sm">
      <summary className="cursor-pointer font-bold text-[var(--muted)] py-2">Change time</summary>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        {[-5, 5].map((d) => <button key={d} type="button" className="pill-btn pill-btn-glass" onClick={() => onAdjustDuration(targetMinutes + d)}>{d > 0 ? '+' : ''}{d}m</button>)}
        {[15, 25, 45, 60].map((m) => <button key={m} type="button" className="pill-btn pill-btn-glass" onClick={() => onAdjustDuration(m)}>{m}m</button>)}
        <button type="button" className="pill-btn pill-btn-glass" onClick={onReset}>Reset</button>
        <button type="button" className="pill-btn pill-btn-glass" onClick={onTestSound}>Test sound</button>
      </div>
      <label className="mt-3 block font-bold">Custom minutes{' '}
        <input key={targetMinutes} type="number" min={1} max={MAX_TIMER_MINUTES} defaultValue={targetMinutes}
          onBlur={(e) => { const v = Number(e.target.value); if (v && v !== targetMinutes) onAdjustDuration(v); }}
          className="w-20 rounded-xl border bg-white/80 px-2 py-1 text-center" />
      </label>
    </details>
    <button type="button" onClick={onBackToday} className="text-sm underline cursor-pointer">Back to today</button>
  </section>
);
