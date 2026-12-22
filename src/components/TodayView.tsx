import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Battery,
  BatteryCharging,
  BatteryFull,
  Check,
  Clock,
  Coffee,
  Flame,
  GripVertical,
  Lightbulb,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BlockKind,
  EnergyLevel,
  FocusPlan,
  LaterTask,
  ParkedThought,
  StreakSummary,
  TimeboxBlock,
} from '../types';
import { formatMinutesLabel, formatTimer } from '../utils/time';
import { CarryOver } from './CarryOver';
import { PaceBuddy } from './Mascot';

function kindLabel(kind: BlockKind): string {
  if (kind === 'break') return 'Break';
  if (kind === 'warmup') return 'Warm-up';
  return 'Focus';
}

function kindActionLabel(kind: BlockKind): string {
  if (kind === 'break') return 'Start break';
  if (kind === 'warmup') return 'Warm up';
  return 'Focus';
}

function kindClass(kind: BlockKind): string {
  if (kind === 'break') return 'kind-pill-break';
  if (kind === 'warmup') return 'kind-pill-warmup';
  return 'kind-pill-focus';
}

interface TodayViewProps {
  plan: FocusPlan | null;
  streak: StreakSummary | null;
  thoughts: ParkedThought[];
  laterTasks?: LaterTask[];
  carryOverBlocks?: TimeboxBlock[];
  activeBlock: TimeboxBlock | null;
  timerRunning: boolean;
  timerInProgress: boolean;
  secondsLeft: number;
  repacing: boolean;
  onStartBlock: (block: TimeboxBlock) => void;
  onOpenTimer: () => void;
  onOpenBuilder: () => void;
  onToggleDone: (block: TimeboxBlock) => void;
  onEditBlock: (blockId: number, patch: { title: string; durationMinutes: number }) => Promise<void>;
  onDeleteBlock: (blockId: number) => void;
  onReorderBlocks: (orderedIds: number[]) => void;
  onShiftToNow: () => void;
  onRepace: (energy: EnergyLevel) => Promise<void>;
  onQuickAdd: (title: string, durationMinutes: number, kind: BlockKind) => Promise<void>;
  onPromoteThought: (thought: ParkedThought) => Promise<void>;
  onDismissThought: (thoughtId: number) => void;
  onConfirmCarryOver?: (keepIds: number[]) => void;
  onPromoteLater?: (task: LaterTask) => Promise<void>;
  onDismissLater?: (taskId: number) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  plan,
  streak,
  thoughts,
  laterTasks = [],
  carryOverBlocks = [],
  activeBlock,
  timerRunning,
  timerInProgress,
  secondsLeft,
  repacing,
  onStartBlock,
  onOpenTimer,
  onOpenBuilder,
  onToggleDone,
  onEditBlock,
  onDeleteBlock,
  onReorderBlocks,
  onShiftToNow,
  onRepace,
  onQuickAdd,
  onPromoteThought,
  onDismissThought,
  onConfirmCarryOver,
  onPromoteLater,
  onDismissLater,
}) => {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMins, setEditMins] = useState(15);
  const [repaceOpen, setRepaceOpen] = useState(false);
  const [expandedActionsId, setExpandedActionsId] = useState<number | null>(null);

  const [quickTitle, setQuickTitle] = useState('');
  const [quickMins, setQuickMins] = useState(15);
  const [quickKind, setQuickKind] = useState<BlockKind>('focus');

  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);

  const nextPendingBlock = plan ? plan.blocks.find((b) => !b.done) ?? null : null;
  const heroBlock = (timerInProgress && activeBlock) || nextPendingBlock;
  const doneCount = plan ? plan.blocks.filter((b) => b.done).length : 0;
  const totalCount = plan ? plan.blocks.length : 0;
  const pctDone = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const unfinishedCount = totalCount - doneCount;

  const beginEdit = (block: TimeboxBlock) => {
    setEditingId(block.id);
    setEditTitle(block.title);
    setEditMins(block.durationMinutes);
  };

  const saveEdit = async (e: React.FormEvent, blockId: number) => {
    e.preventDefault();
    if (editTitle.trim().length < 2) return;
    await onEditBlock(blockId, {
      title: editTitle.trim(),
      durationMinutes: Math.max(1, Math.min(480, Math.round(editMins) || 15)),
    });
    setEditingId(null);
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    if (!plan) return;
    const target = index + delta;
    if (target < 0 || target >= plan.blocks.length) return;
    const ids = plan.blocks.map((b) => b.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    onReorderBlocks(ids);
  };

  const handleDrop = (targetId: number) => {
    if (!plan || draggedId === null || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const ids = plan.blocks.map((b) => b.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const [moved] = ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, moved);
      onReorderBlocks(ids);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || quickTitle.trim().length < 2) return;
    await onQuickAdd(quickTitle.trim(), quickMins, quickKind);
    setQuickTitle('');
  };

  return (
    <div className="space-y-5 rise-in">
      {carryOverBlocks.length > 0 && onConfirmCarryOver && (
        <CarryOver blocks={carryOverBlocks} onConfirm={onConfirmCarryOver} />
      )}

      {/* Hero Active Block Card — focal point above the fold */}
      <section className="glass-sheet p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
          <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
            <PaceBuddy
              mood={
                timerRunning
                  ? 'focused'
                  : !heroBlock && totalCount > 0
                  ? 'celebrate'
                  : plan?.energy ?? 'medium'
              }
              size={56}
              className="shrink-0 sm:h-[60px] sm:w-[60px]"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.07em] text-[var(--muted)]">
                  {timerRunning
                    ? 'Active right now'
                    : heroBlock
                    ? 'Next up'
                    : 'Today’s flow'}
                </span>
                {heroBlock && (
                  <span
                    className={`${kindClass(heroBlock.kind)} rounded-full px-2.5 py-0.5 text-[11px] font-extrabold`}
                  >
                    {kindLabel(heroBlock.kind)}
                  </span>
                )}
              </div>

              <h2 className="font-display mt-1 text-xl sm:text-2xl font-black leading-snug text-[var(--ink)]">
                {heroBlock ? heroBlock.title : 'All caught up. Nice work!'}
              </h2>

              {heroBlock ? (
                <p className="mt-0.5 text-sm text-[var(--muted)] tabular-nums">
                  {heroBlock.startLabel}–{heroBlock.endLabel} ·{' '}
                  {formatMinutesLabel(heroBlock.durationMinutes)}
                </p>
              ) : (
                <p className="mt-0.5 text-sm text-[var(--muted)]">
                  Build another short flow whenever you’re ready.
                </p>
              )}
            </div>
          </div>

          {streak && (
            <div className="shrink-0 flex sm:flex-col items-center justify-between sm:justify-center gap-2 sm:gap-0.5 rounded-2xl bg-white/60 border border-white/80 px-3.5 sm:px-4 py-2 sm:py-2.5 sm:text-center">
              <span className="flex items-baseline gap-1.5">
                <span className="font-display tabular-nums text-xl sm:text-[28px] font-black leading-none text-[var(--accent)]">
                  {streak.todayMinutes}m
                </span>
                <span className="sm:hidden text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--muted)]">
                  focused
                </span>
              </span>
              <span className="hidden sm:inline text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--muted)]">
                focused today
              </span>
              <span className="inline-flex sm:hidden items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-extrabold text-[#B45309] tabular-nums">
                <Flame className="h-3 w-3" />
                {streak.streakDays}d streak
              </span>
            </div>
          )}
        </div>

        <div className="mt-3.5 sm:mt-4 flex flex-wrap gap-2.5">
          {timerInProgress && activeBlock ? (
            <button
              type="button"
              onClick={onOpenTimer}
              className="pill-btn pill-btn-primary min-h-[48px] w-full sm:flex-1 tabular-nums"
            >
              <Clock className="h-4 w-4" />
              Back to your timer · {formatTimer(secondsLeft)}
            </button>
          ) : heroBlock ? (
            <button
              type="button"
              onClick={() => onStartBlock(heroBlock)}
              className="pill-btn pill-btn-primary min-h-[48px] w-full sm:flex-1"
            >
              {heroBlock.kind === 'break' ? (
                <Coffee className="h-4 w-4" />
              ) : (
                <Clock className="h-4 w-4" />
              )}
              {heroBlock.kind === 'break'
                ? `Start ${formatMinutesLabel(heroBlock.durationMinutes)} break`
                : heroBlock.kind === 'warmup'
                ? `Start ${formatMinutesLabel(heroBlock.durationMinutes)} warm-up`
                : `Start ${formatMinutesLabel(heroBlock.durationMinutes)} focus block`}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenBuilder}
              className="pill-btn pill-btn-primary min-h-[48px] w-full sm:flex-1"
            >
              <Plus className="h-4 w-4" />
              Plan another flow
            </button>
          )}
        </div>
      </section>

      {/* Main two-column workspace: Schedule + Streak/Inbox */}
      <div className="grid gap-4 sm:gap-5 md:grid-cols-[minmax(0,1.45fr)_minmax(0,0.85fr)] items-start">
        {/* Left: Today's Schedule */}
        <section className="glass-sheet p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-black text-[var(--ink)]">
                  {plan ? plan.title : 'Today’s schedule'}
                </h2>
                {plan && (
                  <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-extrabold capitalize text-[var(--accent)]">
                    {plan.energy} energy
                  </span>
                )}
              </div>
              <p className="text-sm text-[var(--muted)] tabular-nums">
                {doneCount} of {totalCount} blocks done · {pctDone}% complete
              </p>
            </div>

            {plan && unfinishedCount > 0 && (
              <div className="flex w-full sm:w-auto items-center gap-2">
                <button
                  type="button"
                  onClick={onShiftToNow}
                  className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-full border border-white/85 bg-white/75 px-3.5 text-xs font-extrabold text-[var(--ink)] hover:bg-white cursor-pointer whitespace-nowrap"
                >
                  <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Shift to now
                </button>
                <button
                  type="button"
                  onClick={() => setRepaceOpen((o) => !o)}
                  aria-expanded={repaceOpen}
                  className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-full border border-white/85 bg-white/75 px-3.5 text-xs font-extrabold text-[var(--ink)] hover:bg-white cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Re-pace
                </button>
              </div>
            )}
          </div>

          {/* Mid-day Re-pace inline selector */}
          {repaceOpen && plan && unfinishedCount > 0 && (
            <div className="rounded-2xl border border-white/85 bg-white/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-[var(--ink)]">
                  Re-pace the {unfinishedCount} remaining block{unfinishedCount === 1 ? '' : 's'} — completed work stays saved.
                </p>
                <button
                  type="button"
                  onClick={() => setRepaceOpen(false)}
                  aria-label="Close re-pace"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-black/5 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'low', label: 'Low', sub: '10–15m', Icon: Battery },
                    { id: 'medium', label: 'Medium', sub: '15–25m', Icon: BatteryCharging },
                    { id: 'high', label: 'High', sub: '25–30m', Icon: BatteryFull },
                  ] as const
                ).map(({ id, label, sub, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    disabled={repacing}
                    onClick={async () => {
                      await onRepace(id);
                      setRepaceOpen(false);
                    }}
                    className={`flex min-h-[52px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                      plan.energy === id
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-white/90 bg-white/85 text-[var(--ink)] hover:bg-white'
                    }`}
                  >
                    <span className="flex items-center gap-1">
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </span>
                    <span className={plan.energy === id ? 'text-white/85 text-[10px]' : 'text-[var(--muted)] text-[10px]'}>
                      {sub}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 8px progress pill */}
          <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--accent-ring)' }}>
            <div
              className="h-full rounded-full transition-[width] duration-300 ease-out"
              style={{
                width: `${pctDone}%`,
                backgroundColor: pctDone === 100 ? 'var(--done)' : 'var(--accent)',
              }}
            />
          </div>

          {!plan || plan.blocks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--ink)]/15 bg-white/45 p-6 text-center space-y-3">
              <p className="text-sm font-bold text-[var(--muted)]">
                No blocks scheduled yet. Create a plan matched to your energy to get started.
              </p>
              <button type="button" onClick={onOpenBuilder} className="pill-btn pill-btn-primary">
                <Plus className="h-4 w-4" />
                New plan
              </button>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {plan.blocks.map((block, index) => {
                const isEditing = editingId === block.id;
                const isDragOver = dragOverId === block.id && draggedId !== block.id;

                return (
                  <li
                    key={block.id}
                    draggable={!isEditing}
                    onDragStart={() => setDraggedId(block.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverId(block.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === block.id) setDragOverId(null);
                    }}
                    onDrop={() => handleDrop(block.id)}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    className={`rounded-2xl border p-3.5 transition-colors ${
                      isDragOver
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/60'
                        : block.done
                        ? 'border-emerald-200/80 bg-white/45 opacity-80'
                        : 'border-white/85 bg-white/75'
                    }`}
                  >
                    {isEditing ? (
                      <form onSubmit={(e) => saveEdit(e, block.id)} className="space-y-2.5">
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            aria-label="Edit block title"
                            className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-white/90 bg-white px-3 text-base sm:text-sm font-bold focus:border-[var(--accent)] focus:outline-none"
                          />
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={480}
                              value={editMins}
                              onChange={(e) => setEditMins(Number(e.target.value) || 1)}
                              aria-label="Edit block duration in minutes"
                              className="w-20 min-h-[44px] rounded-xl border border-white/90 bg-white px-2.5 text-center text-base sm:text-sm font-bold tabular-nums focus:border-[var(--accent)] focus:outline-none"
                            />
                            <span className="text-xs font-bold text-[var(--muted)]">min</span>
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="min-h-[44px] flex-1 sm:flex-none rounded-full border border-white/90 bg-white/80 px-4 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="min-h-[44px] flex-1 sm:flex-none rounded-full bg-[var(--accent)] px-5 text-xs font-extrabold text-white cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-2.5 sm:space-y-0">
                        <div className="flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-3">
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onToggleDone(block)}
                              aria-label={
                                block.done
                                  ? `Mark ${block.title} not done`
                                  : `Mark ${block.title} done`
                              }
                              className="-ml-1.5 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl cursor-pointer"
                            >
                              <span
                                className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                                  block.done
                                    ? 'border-[var(--done)] bg-[var(--done)] text-white'
                                    : 'border-[var(--accent)]/40 bg-white text-transparent hover:border-[var(--accent)]'
                                }`}
                              >
                                <Check className="h-4 w-4" />
                              </span>
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span
                                  className="hidden sm:inline-flex text-[var(--muted)]/60 cursor-grab active:cursor-grabbing"
                                  aria-hidden="true"
                                  title="Drag to reorder"
                                >
                                  <GripVertical className="h-3.5 w-3.5" />
                                </span>
                                <span className="tabular-nums text-xs font-bold text-[var(--muted)]">
                                  {block.startLabel}–{block.endLabel} ·{' '}
                                  {formatMinutesLabel(block.durationMinutes)}
                                </span>
                                <span
                                  className={`${kindClass(block.kind)} rounded-full px-2 py-0.5 text-[11px] font-extrabold`}
                                >
                                  {kindLabel(block.kind)}
                                </span>
                              </div>

                              <p
                                className={`mt-1 font-extrabold leading-snug ${
                                  block.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                                }`}
                              >
                                {block.title}
                              </p>
                              <p className="mt-0.5 text-xs text-[var(--muted)]">{block.tip}</p>
                            </div>

                            {/* Completed block mobile compact menu trigger */}
                            {block.done && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedActionsId((curr) =>
                                    curr === block.id ? null : block.id
                                  )
                                }
                                aria-label={`More actions for ${block.title}`}
                                aria-expanded={expandedActionsId === block.id}
                                className="sm:hidden -mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-black/5 cursor-pointer"
                              >
                                <MoreHorizontal className="h-5 w-5" />
                              </button>
                            )}
                          </div>

                          {/* Desktop inline actions */}
                          <div className="hidden sm:flex items-center justify-end gap-1 shrink-0">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveBlock(index, -1)}
                                aria-label={`Move ${block.title} up`}
                                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-black/5 hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === plan.blocks.length - 1}
                                onClick={() => moveBlock(index, 1)}
                                aria-label={`Move ${block.title} down`}
                                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-black/5 hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => beginEdit(block)}
                                aria-label={`Edit ${block.title}`}
                                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-black/5 hover:text-[var(--ink)] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteBlock(block.id)}
                                aria-label={`Delete ${block.title}`}
                                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {!block.done && (
                              <button
                                type="button"
                                onClick={() => onStartBlock(block)}
                                className={`${kindClass(block.kind)} min-h-[38px] rounded-full px-3 text-xs font-extrabold whitespace-nowrap cursor-pointer hover:brightness-95`}
                              >
                                {kindActionLabel(block.kind)}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Mobile clean action row for pending blocks */}
                        {!block.done && (
                          <div className="flex sm:hidden items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => onStartBlock(block)}
                              className={`${kindClass(block.kind)} flex min-h-[44px] flex-1 items-center justify-center rounded-full px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer hover:brightness-95`}
                            >
                              {kindActionLabel(block.kind)}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedActionsId((curr) =>
                                  curr === block.id ? null : block.id
                                )
                              }
                              aria-label={`More actions for ${block.title}`}
                              aria-expanded={expandedActionsId === block.id}
                              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border cursor-pointer transition-colors ${
                                expandedActionsId === block.id
                                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-white/85 bg-white/75 text-[var(--muted)]'
                              }`}
                            >
                              <MoreHorizontal className="h-5 w-5" />
                            </button>
                          </div>
                        )}

                        {/* Mobile expandable 4-button action strip */}
                        {expandedActionsId === block.id && (
                          <div className="grid sm:hidden grid-cols-4 gap-1.5 border-t border-[var(--ink)]/8 pt-2.5">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => moveBlock(index, -1)}
                              className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl bg-white/75 text-[11px] font-bold text-[var(--ink)] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                              Up
                            </button>
                            <button
                              type="button"
                              disabled={index === plan.blocks.length - 1}
                              onClick={() => moveBlock(index, 1)}
                              className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl bg-white/75 text-[11px] font-bold text-[var(--ink)] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                              Down
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedActionsId(null);
                                beginEdit(block);
                              }}
                              className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl bg-white/75 text-[11px] font-bold text-[var(--ink)] cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedActionsId(null);
                                onDeleteBlock(block.id);
                              }}
                              className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl bg-red-50/90 text-[11px] font-bold text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Quick manual micro-step add — responsive layout so placeholder never clips on 390px */}
          {plan && (
            <form onSubmit={handleQuickSubmit} className="space-y-2 pt-2 border-t border-[var(--ink)]/8">
              <label htmlFor="quick-add-step" className="sr-only">
                Add a quick step
              </label>
              <input
                id="quick-add-step"
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="Add a quick step..."
                className="w-full min-h-[44px] rounded-full border border-white/85 bg-white/85 px-4 text-[15px] placeholder:text-[var(--muted)]/80 focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <select
                  value={quickKind}
                  onChange={(e) => setQuickKind(e.target.value as BlockKind)}
                  aria-label="Block type"
                  className="min-h-[44px] sm:flex-1 min-w-0 rounded-full border border-white/85 bg-white/85 px-3 text-base sm:text-sm font-bold"
                >
                  <option value="focus">Focus</option>
                  <option value="warmup">Warm-up</option>
                  <option value="break">Break</option>
                </select>
                <select
                  value={quickMins}
                  onChange={(e) => setQuickMins(Number(e.target.value))}
                  aria-label="Duration in minutes"
                  className="min-h-[44px] sm:flex-1 min-w-0 rounded-full border border-white/85 bg-white/85 px-3 text-base sm:text-sm font-bold tabular-nums"
                >
                  <option value={5}>5m</option>
                  <option value={10}>10m</option>
                  <option value={15}>15m</option>
                  <option value={25}>25m</option>
                  <option value={45}>45m</option>
                  <option value={60}>1h</option>
                  <option value={120}>2h</option>
                </select>
                <button
                  type="submit"
                  className="pill-btn pill-btn-glass min-h-[44px] col-span-2 sm:flex-none px-5 text-sm"
                >
                  <Plus className="h-4 w-4" />
                  Add step
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Right: Streak + Parked Thoughts Inbox */}
        <aside className="space-y-5">
          {streak && (
            <section className="glass-sheet p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#B45309]">
                  <Flame className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-2xl font-black leading-none tabular-nums">
                    {streak.streakDays} {streak.streakDays === 1 ? 'day' : 'days'}
                  </h3>
                  <p className="mt-1 text-xs font-extrabold text-[var(--done)]">
                    {streak.todayCounted ? 'Today counts' : 'Finish 1 block to count today'}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
                {streak.weekDots.map((dot) => (
                  <div key={dot.date} className="flex flex-col items-center gap-1.5">
                    <span
                      title={dot.date}
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold ${
                        dot.completed
                          ? 'bg-[var(--accent)] text-white'
                          : dot.isToday
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-black/5 text-[var(--muted)]'
                      } ${dot.isToday ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-white/60' : ''}`}
                    >
                      {dot.completed ? '✓' : ''}
                    </span>
                    <span
                      className={`text-[11px] font-extrabold ${
                        dot.isToday ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                      }`}
                    >
                      {dot.label}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Parked thoughts quick-capture inbox (populated from Focus Timer) */}
          {thoughts.length > 0 && (
            <section className="glass-sheet p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-[#B45309]" />
                <h3 className="font-display text-base font-black text-[var(--ink)]">
                  Parked thoughts ({thoughts.length})
                </h3>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Quick notes saved during your timer so nothing interrupts focus.
              </p>
              <ul className="space-y-2">
                {thoughts.map((t) => (
                  <li
                    key={t.id}
                    className="rounded-2xl border border-white/85 bg-white/75 p-3 space-y-2"
                  >
                    <p className="text-sm font-bold text-[var(--ink)]">{t.text}</p>
                    <div className="flex items-center gap-2">
                      {plan && (
                        <button
                          type="button"
                          onClick={() => void onPromoteThought(t)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-[var(--accent-soft)] px-3.5 text-xs font-extrabold text-[var(--accent)] cursor-pointer hover:brightness-95"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add to today
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDismissThought(t.id)}
                        className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-bold text-[var(--muted)] hover:bg-black/5 hover:text-[var(--ink)] cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Later list (from unfinished carry-over blocks) */}
          {laterTasks.length > 0 && (
            <section className="glass-sheet p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[var(--accent)]" />
                <h3 className="font-display text-base font-black text-[var(--ink)]">
                  Later ({laterTasks.length})
                </h3>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Tasks you set aside from an earlier day.
              </p>
              <ul className="space-y-2">
                {laterTasks.map((task) => (
                  <li
                    key={task.id}
                    className="rounded-2xl border border-white/85 bg-white/75 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[var(--ink)]">{task.title}</p>
                      <span className="shrink-0 text-xs font-bold text-[var(--muted)] tabular-nums">
                        {formatMinutesLabel(task.durationMinutes)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {plan && onPromoteLater && (
                        <button
                          type="button"
                          onClick={() => void onPromoteLater(task)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-[var(--accent-soft)] px-3.5 text-xs font-extrabold text-[var(--accent)] cursor-pointer hover:brightness-95"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add to today
                        </button>
                      )}
                      {onDismissLater && (
                        <button
                          type="button"
                          onClick={() => onDismissLater(task.id)}
                          className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-bold text-[var(--muted)] hover:bg-black/5 hover:text-[var(--ink)] cursor-pointer"
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
};
