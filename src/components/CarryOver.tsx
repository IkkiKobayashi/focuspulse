import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { TimeboxBlock } from '../types';
import { formatMinutesLabel } from '../utils/time';

interface CarryOverProps {
  blocks: TimeboxBlock[];
  onConfirm: (keepIds: number[]) => void;
}

export const CarryOver: React.FC<CarryOverProps> = ({ blocks, onConfirm }) => {
  const [dropped, setDropped] = useState<number[]>([]);

  const toggle = (id: number) => {
    setDropped((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const keepIds = blocks.filter((b) => !dropped.includes(b.id)).map((b) => b.id);

  return (
    <section className="glass-sheet p-5 space-y-3 border-[var(--accent)]/35">
      <div>
        <h2 className="font-display text-lg font-black text-[var(--ink)]">
          Still want to do these?
        </h2>
        <p className="text-sm text-[var(--muted)]">
          You have unfinished blocks from an earlier plan. Untick anything to move it to your Later list.
        </p>
      </div>

      <div className="space-y-1.5">
        {blocks.map((b) => (
          <label
            key={b.id}
            className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/85 bg-white/75 px-3.5 py-2 text-sm font-bold text-[var(--ink)]"
          >
            <span className="flex items-center gap-3 min-w-0">
              <input
                type="checkbox"
                checked={!dropped.includes(b.id)}
                onChange={() => toggle(b.id)}
                className="h-5 w-5 shrink-0 cursor-pointer"
                style={{ accentColor: 'var(--accent)' }}
              />
              <span className="truncate">{b.title}</span>
            </span>
            <span className="shrink-0 text-xs font-extrabold text-[var(--muted)] tabular-nums">
              {formatMinutesLabel(b.durationMinutes)}
            </span>
          </label>
        ))}
      </div>

      <button
        type="button"
        onClick={() => onConfirm(keepIds)}
        className="pill-btn pill-btn-primary w-full"
      >
        <ArrowRight className="h-4 w-4" />
        Continue ({keepIds.length} kept, {dropped.length} to Later)
      </button>
    </section>
  );
};
