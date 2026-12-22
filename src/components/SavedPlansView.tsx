import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Pin,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { BlockKind, EnergyLevel, FocusPlan, StarterTemplate } from '../types';
import { formatMinutesLabel, formatShortPlanDate } from '../utils/time';

type EnergyFilter = 'all' | EnergyLevel | 'pinned';

function kindBadgeClass(kind: BlockKind): string {
  if (kind === 'break') return 'kind-pill-break';
  if (kind === 'warmup') return 'kind-pill-warmup';
  return 'kind-pill-focus';
}

interface SavedPlansViewProps {
  plans: FocusPlan[];
  templates: StarterTemplate[];
  activePlanId: number | null;
  onUsePlan: (plan: FocusPlan) => void;
  onUseTemplate: (templateId: string) => void;
  onDuplicatePlan: (planId: number) => void;
  onTogglePin: (plan: FocusPlan) => void;
  onDeletePlan: (planId: number) => void;
}

export const SavedPlansView: React.FC<SavedPlansViewProps> = ({
  plans,
  templates,
  activePlanId,
  onUsePlan,
  onUseTemplate,
  onDuplicatePlan,
  onTogglePin,
  onDeletePlan,
}) => {
  const [filter, setFilter] = useState<EnergyFilter>('all');
  const [expandedPlanId, setExpandedPlanId] = useState<number | null>(null);
  const [expandedTplId, setExpandedTplId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const hasPinned = plans.some((p) => p.isPinned);
  const filteredPlans = plans.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'pinned') return p.isPinned;
    return p.energy === filter;
  });

  const filters: Array<{ id: EnergyFilter; label: string }> = [
    { id: 'all', label: `All (${plans.length})` },
    { id: 'low', label: 'Low' },
    { id: 'medium', label: 'Medium' },
    { id: 'high', label: 'High' },
    ...(hasPinned ? [{ id: 'pinned' as EnergyFilter, label: 'Pinned' }] : []),
  ];

  return (
    <div className="space-y-6 rise-in">
      {/* Intro */}
      <section className="glass-sheet p-4 sm:p-5">
        <h2 className="font-display text-xl font-black text-[var(--ink)]">Saved plans & templates</h2>
        <p className="text-sm text-[var(--muted)]">
          Reuse a past flow or start from a template.
        </p>
      </section>

      {/* 3 Built-in Starter Templates */}
      {templates.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 px-1">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="font-display text-lg font-black text-[var(--ink)]">Starter templates</h3>
          </div>

          <div className="grid-auto">
            {templates.map((tpl) => {
              const isOpen = expandedTplId === tpl.id;
              return (
                <article key={tpl.id} className="glass-sheet p-4 sm:p-5 flex flex-col gap-3">
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-extrabold capitalize text-[var(--accent)]">
                        {tpl.energy} energy · {formatMinutesLabel(tpl.availableMinutes)}
                      </span>
                      <span className="text-xs font-bold text-[var(--muted)] tabular-nums">
                        {tpl.blocks.length} blocks
                      </span>
                    </div>
                    <h4 className="font-display mt-2 text-lg font-black text-[var(--ink)]">
                      {tpl.title}
                    </h4>
                    <p className="mt-0.5 text-sm text-[var(--muted)]">{tpl.subtitle}</p>

                    <button
                      type="button"
                      onClick={() => setExpandedTplId(isOpen ? null : tpl.id)}
                      className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-xs font-extrabold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      {isOpen ? 'Hide blocks' : 'Preview blocks'}
                    </button>

                    {isOpen && (
                      <ul className="mt-2 space-y-1.5 border-t border-[var(--ink)]/10 pt-2.5">
                        {tpl.blocks.map((b, i) => (
                          <li key={i} className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-bold text-[var(--ink)]">{b.title}</span>
                            <span
                              className={`${kindBadgeClass(b.kind)} shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums`}
                            >
                              {b.durationMinutes}m
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onUseTemplate(tpl.id)}
                    className="pill-btn pill-btn-primary w-full text-sm"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Use today
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* User's Saved Plans with Energy Filter */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 px-0.5 sm:px-1">
          <h3 className="font-display text-lg font-black text-[var(--ink)]">Your past flows</h3>
          <div
            className="flex flex-nowrap overflow-x-auto no-scrollbar gap-2 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
            role="group"
            aria-label="Filter plans by energy"
          >
            {filters.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  aria-pressed={active}
                  className={`min-h-[44px] shrink-0 rounded-full px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : 'border border-white/85 bg-white/70 text-[var(--ink)] hover:bg-white'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {filteredPlans.length === 0 ? (
          <div className="glass-sheet p-6 text-center text-sm font-bold text-[var(--muted)]">
            No saved plans match this filter yet. Try another filter or start from a starter template above.
          </div>
        ) : (
          <div className="grid-auto">
            {filteredPlans.map((item) => {
              const completed = item.blocks.filter((b) => b.done).length;
              const pct = item.blocks.length > 0 ? Math.round((completed / item.blocks.length) * 100) : 0;
              const isOpen = expandedPlanId === item.id;
              const isConfirming = confirmDeleteId === item.id;
              const isCurrent = item.id === activePlanId;

              return (
                <article key={item.id} className="glass-sheet p-4 sm:p-5 flex flex-col gap-3">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-extrabold capitalize text-[var(--accent)]">
                          {item.energy} · {formatMinutesLabel(item.availableMinutes)}
                        </span>
                        {item.isPinned && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-extrabold text-[#8A4505]">
                            <Pin className="h-2.5 w-2.5" />
                            Pinned
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-[var(--muted)]">
                        {formatShortPlanDate(item.createdAt)}
                      </span>
                    </div>

                    <h4 className="font-display mt-2 text-lg font-black text-[var(--ink)]">
                      {item.title}
                      {isCurrent && (
                        <span className="ml-2 text-xs font-extrabold text-[var(--done)]">
                          Active
                        </span>
                      )}
                    </h4>
                    <p className="mt-0.5 text-sm text-[var(--muted)] line-clamp-2">
                      {item.brainDump}
                    </p>

                    {/* Completion progress bar */}
                    <div className="mt-3 space-y-1">
                      <div className="flex justify-between text-xs font-bold text-[var(--muted)] tabular-nums">
                        <span>
                          {completed}/{item.blocks.length} blocks done
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div
                        className="h-1.5 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--accent-ring)' }}
                      >
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: pct === 100 ? 'var(--done)' : 'var(--accent)',
                          }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedPlanId(isOpen ? null : item.id)}
                      className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-xs font-extrabold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      {isOpen ? 'Hide blocks' : 'Preview blocks'}
                    </button>

                    {isOpen && (
                      <ul className="mt-2 space-y-1.5 border-t border-[var(--ink)]/10 pt-2.5">
                        {item.blocks.map((b) => (
                          <li key={b.id} className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`truncate font-bold ${
                                b.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                              }`}
                            >
                              {b.title}
                            </span>
                            <span
                              className={`${kindBadgeClass(b.kind)} shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums`}
                            >
                              {b.durationMinutes}m
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Actions */}
                  {isConfirming ? (
                    <div className="rounded-2xl border border-red-200 bg-red-50/90 p-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-red-800">Delete this plan?</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[44px] rounded-full bg-white px-4 text-xs font-bold text-[var(--ink)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeletePlan(item.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[44px] rounded-full bg-red-700 px-4 text-xs font-extrabold text-white cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => onUsePlan(item)}
                        className="pill-btn pill-btn-glass w-full text-sm"
                      >
                        <Play className="h-3.5 w-3.5 text-[var(--accent)]" />
                        Use today
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onDuplicatePlan(item.id)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-full border border-white/85 bg-white/65 px-2.5 text-xs font-extrabold text-[var(--ink)] hover:bg-white cursor-pointer whitespace-nowrap"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePin(item)}
                          className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-full border px-2.5 text-xs font-extrabold cursor-pointer whitespace-nowrap ${
                            item.isPinned
                              ? 'border-[#F5C76E] bg-[#FEF3C7] text-[#8A4505]'
                              : 'border-white/85 bg-white/65 text-[var(--ink)] hover:bg-white'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                          {item.isPinned ? 'Pinned' : 'Pin'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/85 bg-white/65 text-[var(--muted)] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
