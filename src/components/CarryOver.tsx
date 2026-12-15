import { useState } from 'react';
import type { TimeboxBlock } from '../types';

export function CarryOver({ blocks, onConfirm }: { blocks: TimeboxBlock[]; onConfirm: (keepIds: number[]) => void }) {
  const [dropped, setDropped] = useState<number[]>([]);
  return (
    <section className="glass-sheet p-5 space-y-3">
      <h2 className="font-display text-xl font-extrabold">Still want to do these?</h2>
      <p className="text-sm text-[var(--muted)]">Untick anything you want to drop. Dropped tasks are deleted.</p>
      {blocks.map((b) => (
        <label key={b.id} className="flex min-h-[44px] items-center gap-3 font-bold">
          <input type="checkbox" className="h-5 w-5 accent-[#0F766E]" checked={!dropped.includes(b.id)}
            onChange={() => setDropped((d) => (d.includes(b.id) ? d.filter((i) => i !== b.id) : [...d, b.id]))} />
          {b.title}
        </label>
      ))}
      <button type="button" className="pill-btn pill-btn-primary w-full"
        onClick={() => onConfirm(blocks.filter((b) => !dropped.includes(b.id)).map((b) => b.id))}>Continue</button>
    </section>
  );
}
