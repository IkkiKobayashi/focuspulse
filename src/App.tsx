import React, { useEffect, useMemo, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  BatteryFull,
  CalendarDays,
  Check,
  Clock,
  Flame,
  History,
  LogOut,
  Plus,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { CarryOver } from './components/CarryOver';
import { useTimer } from './useTimer';
import { AuthScreen } from './components/AuthScreen';
import { DeskBackdropArt, DeskBuddy } from './components/Mascot';
import { FocusTimerView, formatMinutesLabel } from './components/FocusTimerView';
import type { AuthUser, EnergyLevel, FocusPlan, StreakSummary, TimeboxBlock } from './types';

type Tab = 'today' | 'timer' | 'history';

const MAX_WINDOW_MINUTES = 480; // 8 hours

const SAMPLE_DUMPS: Record<EnergyLevel, string> = {
  low: 'Reply to group chat about project slides, tidy desktop folder, skim IT 204 summary notes, stretch and drink water',
  medium: 'Review database normalization notes, finish API validation helper, draft club event announcement, take a short walk',
  high: 'Build user login integration tests, refactor Express error handler, outline capstone architecture slides, stretch and hydrate',
};

function formatDisplayDate(d: Date): string {
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function getGreeting(d: Date): string {
  const h = d.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [tab, setTab] = useState<Tab>('today');
  const [plan, setPlan] = useState<FocusPlan | null>(null);
  const [recentPlans, setRecentPlans] = useState<FocusPlan[]>([]);
  const [streak, setStreak] = useState<StreakSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reduceEffects, setReduceEffects] = useState(false);

  // Planner inputs (flexible 15m - 480m / 8h window)
  const [energy, setEnergy] = useState<EnergyLevel>('medium');
  const [availableMinutes, setAvailableMinutes] = useState<number>(60);
  const [brainDump, setBrainDump] = useState<string>('');

  // Quick manual block form
  const [quickTitle, setQuickTitle] = useState('');
  const [quickMins, setQuickMins] = useState(15);

  const timer = useTimer();
  const { blockId: activeBlockId, target: targetMinutes, left: secondsLeft, running: timerRunning } = timer;
  const [showPlan, setShowPlan] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [later, setLater] = useState<Array<{ id: number; title: string }>>([]);
  const [reminderTime, setReminderTime] = useState('09:00');
  const loadLater = async () => {
    const r = await fetch('/api/later');
    if (r.ok) setLater(((await r.json()) as { tasks: Array<{ id: number; title: string }> }).tasks);
  };
  const planLater = async (t: { id: number; title: string }) => {
    await fetch(`/api/later/${t.id}`, { method: 'DELETE' });
    setBrainDump((d) => (d ? `${d}\n${t.title}` : t.title));
    setShowPlanner(true);
    void loadLater();
  };
  const newRecoveryCode = async () => {
    const r = await fetch('/api/auth/recovery-code', { method: 'POST' });
    if (r.ok) setRecoveryCode(((await r.json()) as { recoveryCode: string }).recoveryCode);
  };
  const downloadReminder = () => {
    const p = (n: number) => String(n).padStart(2, '0');
    const d = new Date();
    const day = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
    const [h, m] = reminderTime.split(':');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FocusPulse//EN', 'BEGIN:VEVENT', `UID:focuspulse-${day}`, `DTSTAMP:${day}T000000`, `DTSTART:${day}T${h}${m}00`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY', 'SUMMARY:FocusPulse: start your next focus block', 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Time for a focus block', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    link.download = 'focuspulse-reminder.ics';
    link.click();
  };
  const [showPlanner, setShowPlanner] = useState(false);

  const loadToday = async () => {
    void loadLater();
    setLoading(true);
    setErrorMsg(null);
    try {
      const [todayRes, listRes] = await Promise.all([
        fetch('/api/plans/today'),
        fetch('/api/plans'),
      ]);
      if (todayRes.status === 401) {
        setUser(null);
        return;
      }
      if (!todayRes.ok) throw new Error('Could not load today’s schedule.');
      const todayData = (await todayRes.json()) as {
        plan: FocusPlan | null;
        streak: StreakSummary;
      };
      setPlan(todayData.plan);
      setStreak(todayData.streak);

      if (todayData.plan) {
        setEnergy(todayData.plan.energy);
        const firstPending = todayData.plan.blocks.find((b) => !b.done);
        if (firstPending) {
          timer.select(firstPending.id, firstPending.durationMinutes);
        }
      }

      if (listRes.ok) {
        const listData = (await listRes.json()) as { plans: FocusPlan[] };
        setRecentPlans(listData.plans);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong loading data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch('/api/auth/me');
        if (res.ok) {
          const data = (await res.json()) as { user: AuthUser };
          setUser(data.user);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setAuthChecked(true);
      }
    };
    void checkAuth();
  }, []);

  useEffect(() => {
    if (user) {
      void loadToday();
    }
  }, [user]);

  const nextPendingBlock: TimeboxBlock | null = useMemo(() => {
    if (!plan) return null;
    return plan.blocks.find((b) => !b.done) ?? null;
  }, [plan]);

  const activeBlock: TimeboxBlock | null = useMemo(() => {
    if (!plan) return null;
    if (activeBlockId !== null) {
      const found = plan.blocks.find((b) => b.id === activeBlockId && !b.done);
      if (found) return found;
    }
    return nextPendingBlock;
  }, [plan, activeBlockId, nextPendingBlock]);

  const startBlockTimer = (block: TimeboxBlock) => {
    timer.select(block.id, block.durationMinutes, activeBlockId !== block.id);
    timer.start();
    setTab('timer');
  };

  const handleAdjustTimerDuration = async (newMinutes: number) => {
    const clamped = Math.max(1, Math.min(MAX_WINDOW_MINUTES, Math.round(newMinutes)));
    timer.select(activeBlock?.id ?? null, clamped, true);

    if (activeBlock) {
      try {
        const res = await fetch(`/api/blocks/${activeBlock.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ durationMinutes: clamped }),
        });
        if (res.ok) {
          const data = (await res.json()) as { block: TimeboxBlock; streak: StreakSummary };
          setPlan((prev) =>
            prev
              ? {
                  ...prev,
                  blocks: prev.blocks.map((b) => (b.id === activeBlock.id ? data.block : b)),
                }
              : prev
          );
          setStreak(data.streak);
        }
      } catch {
        // Keep local adjustable timer responsive even if network is slow
      }
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = brainDump.trim();
    if (trimmed.length < 3) {
      setErrorMsg('Write at least one task first, or click "Load sample" to try an example.');
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch('/api/plans/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brainDump: trimmed,
          energy,
          availableMinutes,
        }),
      });
      const data = (await res.json()) as {
        plan?: FocusPlan;
        streak?: StreakSummary;
        error?: string;
      };
      if (!res.ok || !data.plan) {
        throw new Error(data.error ?? 'Could not build your timeboxed flow.');
      }
      setPlan(data.plan);
      if (data.streak) setStreak(data.streak);
      const first = data.plan.blocks[0];
      if (first) {
        timer.select(first.id, first.durationMinutes, true);
      }
      setShowPlanner(false);
      const listRes = await fetch('/api/plans');
      if (listRes.ok) {
        const listData = (await listRes.json()) as { plans: FocusPlan[] };
        setRecentPlans(listData.plans);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate plan.');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleDone = async (block: TimeboxBlock) => {
    try {
      const res = await fetch(`/api/blocks/${block.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          done: !block.done,
          completedMinutes: !block.done ? block.durationMinutes : 0,
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { block: TimeboxBlock; streak: StreakSummary };
      setPlan((prev) =>
        prev
          ? {
              ...prev,
              blocks: prev.blocks.map((b) => (b.id === block.id ? data.block : b)),
            }
          : prev
      );
      setStreak(data.streak);
      if (activeBlockId === block.id && data.block.done) {
        const next = plan?.blocks.find((b) => !b.done && b.id !== block.id);
        if (next) timer.select(next.id, next.durationMinutes, true);
        else timer.clear();
      }
    } catch {
      setErrorMsg('Could not update block status.');
    }
  };

  const handleDeleteBlock = async (blockId: number) => {
    try {
      const res = await fetch(`/api/blocks/${blockId}`, { method: 'DELETE' });
      if (!res.ok) return;
      const data = (await res.json()) as { streak: StreakSummary };
      setPlan((prev) =>
        prev ? { ...prev, blocks: prev.blocks.filter((b) => b.id !== blockId) } : prev
      );
      setStreak(data.streak);
    } catch {
      setErrorMsg('Could not remove block.');
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || quickTitle.trim().length < 2) return;
    try {
      const res = await fetch(`/api/plans/${plan.id}/blocks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: quickTitle.trim(), durationMinutes: quickMins }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { block: TimeboxBlock; streak: StreakSummary };
      setPlan((prev) => (prev ? { ...prev, blocks: [...prev.blocks, data.block] } : prev));
      setStreak(data.streak);
      setQuickTitle('');
    } catch {
      setErrorMsg('Could not add micro-step.');
    }
  };

  const handleCarryOver = async (keepIds: number[]) => {
    if (!plan) return;
    const res = await fetch(`/api/plans/${plan.id}/carry-over`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keepIds }),
    });
    if (!res.ok) return setErrorMsg('Could not carry over your tasks.');
    timer.clear();
    await loadToday();
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setPlan(null);
    setRecentPlans([]);
    setStreak(null);
    timer.clear();
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[var(--muted)]">
        Checking session...
      </div>
    );
  }

  if (!user) {
    const initialMode = window.location.pathname === '/register' ? 'register' : 'login';
    return <AuthScreen initialMode={initialMode} onAuthenticated={(u, c) => { setUser(u); if (c) setRecoveryCode(c); }} />;
  }

  const doneCount = plan ? plan.blocks.filter((b) => b.done).length : 0;
  const totalCount = plan ? plan.blocks.length : 0;
  const doneToday = plan && new Date(plan.createdAt).toDateString() === new Date().toDateString() ? plan.blocks.filter((b) => b.done) : [];
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
  const allDone = totalCount > 0 && doneCount === totalCount;
  const sideTools = (
    <>
      <details className="rounded-2xl bg-white/60 p-3 text-sm">
        <summary className="cursor-pointer font-bold">Later ({later.length})</summary>
        {later.length === 0 && <p className="pt-2 text-[var(--muted)]">Nothing waiting. Tasks you untick when carrying over land here.</p>}
        {later.map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-2 pt-2 font-bold">
            {t.title}
            <span className="flex gap-1">
              <button type="button" className="pill-btn pill-btn-glass" onClick={() => planLater(t)}>Plan it</button>
              <button type="button" className="pill-btn pill-btn-glass" aria-label={`Remove ${t.title}`} onClick={async () => { await fetch(`/api/later/${t.id}`, { method: 'DELETE' }); void loadLater(); }}>Remove</button>
            </span>
          </div>
        ))}
      </details>
      <details className="rounded-2xl bg-white/60 p-3 text-sm">
        <summary className="cursor-pointer font-bold">Reminders and account</summary>
        <div className="flex flex-wrap items-center gap-2 pt-3">
          <label className="font-bold">Daily reminder at <input type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} className="rounded-xl border bg-white/80 px-2 py-1" /></label>
          <button type="button" className="pill-btn pill-btn-glass" onClick={downloadReminder}>Add to calendar</button>
          <button type="button" className="pill-btn pill-btn-glass" onClick={newRecoveryCode}>New recovery code</button>
        </div>
      </details>
    </>
  );
  const sideCards = (
    <>
      {activeBlock && (
        <div className="space-y-2 rounded-2xl bg-white/60 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Up next</p>
          <p className="font-bold leading-snug">{activeBlock.title}</p>
          {timerRunning && <p role="timer" className="font-display text-2xl font-extrabold tabular-nums">{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</p>}
          <button type="button" className="pill-btn pill-btn-primary w-full" onClick={timerRunning ? timer.pause : () => startBlockTimer(activeBlock)}>{timerRunning ? 'Pause' : 'Start'}</button>
        </div>
      )}
      {totalCount > 0 && (
        <div className="space-y-2 rounded-2xl bg-white/60 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Progress</p>
          <p className="font-bold">{doneCount} of {totalCount} blocks · {streak?.todayMinutes ?? 0} min focused</p>
          <div role="progressbar" aria-label="Blocks done" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full bg-white/80">
            <div className="h-2 rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
          </div>
          {streak && <p className="text-sm">{streak.streakDays}-day streak</p>}
        </div>
      )}
    </>
  );
  const summary = doneToday.length ? `Today: ${doneToday.length} block${doneToday.length > 1 ? 's' : ''} done · ${doneToday.reduce((n, b) => n + b.durationMinutes, 0)} minutes focused` : '';
  const pctDone = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const now = new Date();
  const windowHours = Math.floor(availableMinutes / 60);
  const windowMins = availableMinutes % 60;

  return (
    <div className={`min-h-screen relative pb-24 md:pb-10 ${reduceEffects ? 'reduce-effects' : ''}`}>
      <DeskBackdropArt />

      <div className="relative z-10 mx-auto max-w-[1160px] px-4 py-5 sm:px-6 md:grid md:grid-cols-[210px_minmax(0,1fr)] md:gap-6">
        {/* Desktop Glass Navigation Rail */}
        <aside className="hidden md:flex md:flex-col md:justify-between glass-sheet p-4 h-[calc(100vh-40px)] sticky top-5">
          <div>
            <div className="flex items-center gap-2.5 px-2 pt-1 pb-4">
              <DeskBuddy mood="calm" size={40} />
              <span className="font-display text-xl font-extrabold text-[var(--ink)]">FocusPulse</span>
            </div>

            <nav className="mt-2 flex flex-col gap-1.5" aria-label="Main navigation">
              <button
                type="button"
                onClick={() => setTab('today')}
                className={`flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 text-left font-bold cursor-pointer transition-colors ${
                  tab === 'today'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink)] hover:bg-white/55'
                }`}
              >
                <Sun className="h-4 w-4 shrink-0" />
                <span>Today</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('timer')}
                className={`flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 text-left font-bold cursor-pointer transition-colors ${
                  tab === 'timer'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink)] hover:bg-white/55'
                }`}
              >
                <Clock className="h-4 w-4 shrink-0" />
                <span>Focus timer</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('history')}
                className={`flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 text-left font-bold cursor-pointer transition-colors ${
                  tab === 'history'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink)] hover:bg-white/55'
                }`}
              >
                <History className="h-4 w-4 shrink-0" />
                <span>Saved plans</span>
              </button>
            </nav>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto py-3">
            {sideCards}
            {sideTools}
            <div className="mt-auto flex items-center gap-3 pt-2">
              <DeskBuddy mood={timerRunning ? 'focused' : allDone ? 'cheer' : 'calm'} size={56} />
              <p className="text-sm font-bold">{timerRunning ? 'You’re in the zone.' : allDone ? 'All done. Nice work!' : 'Ready when you are.'}</p>
            </div>
          </div>

          <div className="border-t border-white/60 pt-3 space-y-2">
            <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 px-2 text-xs font-bold text-[var(--muted)]">
              <span>Reduce effects</span>
              <input
                type="checkbox"
                checked={reduceEffects}
                onChange={(e) => setReduceEffects(e.target.checked)}
                className="h-4 w-4 accent-[#0F766E]"
              />
            </label>

            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-2xl px-3 text-left text-sm font-bold text-[var(--muted)] hover:bg-white/65 hover:text-[var(--ink)] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Log out ({user.username})</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="min-w-0 space-y-5">
          {/* Header */}
          <header className="flex flex-wrap items-end justify-between gap-3 px-1">
            <div>
              <h1 className="font-display text-[26px] font-extrabold leading-tight">
                {getGreeting(now)}, {user.username}
              </h1>
              <p className="text-sm text-[var(--muted)]">{formatDisplayDate(now)}</p>
            </div>

            <div className="flex items-center gap-2">
              {plan && (
                <div className="flex items-center gap-2 rounded-full bg-white/65 px-3.5 py-1.5 text-xs font-bold text-[var(--muted)] border border-white/80">
                  <span>
                    Planner:{' '}
                    {plan.provider === 'local'
                      ? 'Local smart mode'
                      : plan.provider === 'gemini'
                      ? 'Gemini AI'
                      : 'OpenAI'}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="md:hidden pill-btn pill-btn-glass min-h-[38px] px-3 text-xs"
              >
                <LogOut className="h-3.5 w-3.5" />
                Log out
              </button>
            </div>
          </header>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm font-bold text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="glass-sheet p-8 text-center text-[var(--muted)]">
              Loading your schedule...
            </div>
          ) : tab === 'timer' ? (
            <FocusTimerView
              block={activeBlock}
              secondsLeft={secondsLeft}
              targetMinutes={targetMinutes}
              running={timerRunning}
              finished={timer.done}
              onToggleRun={timerRunning ? timer.pause : timer.start}
              onReset={timer.reset}
              onTestSound={timer.testSound}
              onAdjustDuration={handleAdjustTimerDuration}
              onFinishBlock={() => {
                if (activeBlock) void handleToggleDone(activeBlock);
              }}
              onBackToday={() => setTab('today')}
            />
          ) : tab === 'history' ? (
            <section className="space-y-4">
              <div className="glass-sheet p-5">
                <h2 className="font-display text-lg font-bold">Recent timeboxed plans</h2>
                <p className="text-sm text-[var(--muted)]">
                  Saved automatically in SQLite. Open any past flow to make it your active schedule.
                </p>
              </div>

              <div className="grid-auto">
                {recentPlans.map((item) => {
                  const completed = item.blocks.filter((b) => b.done).length;
                  return (
                    <article key={item.id} className="glass-sheet p-5 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--accent)]">
                            {item.energy} energy · {formatMinutesLabel(item.availableMinutes)}
                          </span>
                          <span className="text-xs text-[var(--muted)] tabular-nums">
                            {completed}/{item.blocks.length} done
                          </span>
                        </div>
                        <h3 className="font-display mt-1 text-lg font-bold">{item.title}</h3>
                        <p className="mt-1 text-sm text-[var(--muted)] line-clamp-2">
                          {item.brainDump}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPlan(item);
                          setTab('today');
                        }}
                        className="pill-btn pill-btn-glass w-full"
                      >
                        Open this plan
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          ) : (
            /* TODAY VIEW */
            <>
              {plan && nextPendingBlock && new Date(plan.createdAt).toDateString() !== now.toDateString() ? (
                <CarryOver key={plan.id} blocks={plan.blocks.filter((x) => !x.done)} onConfirm={handleCarryOver} />
              ) : (
                <section className="glass-sheet p-8 text-center space-y-3">
                  <h2 className="font-display text-2xl font-extrabold">{activeBlock ? activeBlock.title : 'All caught up. Nice work!'}</h2>
                  {summary && <p className="text-sm font-bold text-[var(--accent)]">{summary}</p>}
                  {activeBlock && (
                    <>
                      <p className="text-sm text-[var(--muted)]">{formatMinutesLabel(activeBlock.durationMinutes)} · {activeBlock.tip}</p>
                      <button type="button" onClick={() => startBlockTimer(activeBlock)} className="pill-btn pill-btn-primary w-full">Start</button>
                      <button type="button" onClick={() => handleToggleDone(activeBlock)} className="pill-btn pill-btn-glass w-full">Done</button>
                    </>
                  )}
                  <div className="flex justify-center gap-4 text-sm underline">
                    {plan && <button type="button" onClick={() => setShowPlan((v) => !v)}>{showPlan ? 'Hide plan' : `See plan (${doneCount}/${totalCount})`}</button>}
                    <button type="button" onClick={() => setShowPlanner((v) => !v)}>New plan</button>
                  </div>
                </section>
              )}

              {recoveryCode && (
                <section role="status" className="glass-sheet space-y-2 p-5">
                  <p className="font-bold">Save your recovery code. It is shown only once and lets you reset your password:</p>
                  <p className="font-mono text-lg font-extrabold select-all">{recoveryCode}</p>
                  <button type="button" className="pill-btn pill-btn-glass" onClick={() => setRecoveryCode(null)}>I’ve saved it</button>
                </section>
              )}
              <div className="space-y-3 md:hidden">{sideTools}</div>

              {(showPlanner || !plan) && (<>
              {/* Energy & Brain-Dump Composer */}
              <section className="glass-sheet p-5">
                <form onSubmit={handleGenerate} className="space-y-4">
                  <h2 className="font-display text-lg font-bold">What’s on your mind?</h2>
                  {!plan && <p className="text-sm text-[var(--muted)]">Welcome! Type what you need to do and I’ll turn it into small steps.</p>}

                  <div>
                    <div>
                      <span className="block text-xs font-bold uppercase tracking-[0.07em] text-[var(--muted)] mb-2">
                        How’s your energy?
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'low', label: 'Low', sub: 'Gentle', Icon: Battery },
                            { id: 'medium', label: 'Medium', sub: 'Steady', Icon: BatteryCharging },
                            { id: 'high', label: 'High', sub: 'Deep', Icon: BatteryFull },
                          ] as const
                        ).map(({ id, label, sub, Icon }) => {
                          const selected = energy === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setEnergy(id)}
                              className={`flex min-h-[52px] flex-col items-center justify-center rounded-2xl border px-2 py-2 text-center cursor-pointer transition-colors ${
                                selected
                                  ? 'border-[#0F766E] bg-[#0F766E] text-white shadow-sm'
                                  : 'border-white/80 bg-white/60 text-[var(--ink)] hover:bg-white/85'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 text-sm font-bold">
                                <Icon className="h-4 w-4" />
                                <span>{label}</span>
                              </div>
                              <span
                                className={`text-[11px] ${
                                  selected ? 'text-teal-100' : 'text-[var(--muted)]'
                                }`}
                              >
                                {sub}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                  </div>

                  <div>
                    <label htmlFor="brain-dump" className="sr-only">
                      Tasks to break down
                    </label>
                    <textarea
                      id="brain-dump"
                      rows={3}
                      value={brainDump}
                      onChange={(e) => setBrainDump(e.target.value)}
                      placeholder="Add tasks separated by commas or new lines, e.g. Review IT 204 notes, clean desktop, reply to group chat"
                      className="w-full rounded-2xl border border-white/85 bg-white/75 p-3.5 text-[15px] placeholder:text-[var(--muted)]/80 focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={generating}
                    className="pill-btn pill-btn-primary w-full sm:w-auto"
                  >
                    <Sparkles className="h-4 w-4" />
                    {generating ? 'Building your blocks...' : 'Break down & timebox'}
                  </button>
                </form>
                <details className="mt-3">
                  <summary className="cursor-pointer py-2 text-sm font-bold text-[var(--muted)]">More options</summary>
                  <div className="space-y-4">
                    {/* Flexible Available Window (15m to 8 hours / 480m) */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-[0.07em] text-[var(--muted)]">
                          Available window (up to 8h)
                        </span>
                        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent)] tabular-nums">
                          {formatMinutesLabel(availableMinutes)}
                        </span>
                      </div>

                      <div className="grid grid-cols-5 gap-1.5">
                        {[30, 60, 120, 240, 480].map((mins) => {
                          const selected = availableMinutes === mins;
                          return (
                            <button
                              key={mins}
                              type="button"
                              onClick={() => setAvailableMinutes(mins)}
                              className={`min-h-[44px] rounded-2xl border text-xs sm:text-sm font-bold tabular-nums cursor-pointer transition-colors ${
                                selected
                                  ? 'border-[#0F766E] bg-[#0F766E] text-white'
                                  : 'border-white/80 bg-white/60 text-[var(--ink)] hover:bg-white/85'
                              }`}
                            >
                              {formatMinutesLabel(mins)}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-0.5">
                        <input
                          type="range"
                          min={15}
                          max={MAX_WINDOW_MINUTES}
                          step={15}
                          value={availableMinutes}
                          onChange={(e) => setAvailableMinutes(Number(e.target.value))}
                          aria-label="Available time window in minutes"
                          className="min-w-[140px] flex-1 accent-[#0F766E] cursor-pointer"
                        />
                        <div className="flex items-center gap-1.5 text-xs font-bold">
                          <input
                            type="number"
                            min={0}
                            max={8}
                            aria-label="Available hours"
                            value={windowHours}
                            onChange={(e) => {
                              const h = Math.max(0, Math.min(8, Number(e.target.value) || 0));
                              const m = h === 8 ? 0 : windowMins;
                              setAvailableMinutes(Math.max(15, Math.min(MAX_WINDOW_MINUTES, h * 60 + m)));
                            }}
                            className="w-12 rounded-xl border border-white/85 bg-white/80 px-2 py-1.5 text-center tabular-nums"
                          />
                          <span>h</span>
                          <input
                            type="number"
                            min={0}
                            max={windowHours === 8 ? 0 : 59}
                            step={5}
                            aria-label="Available minutes"
                            value={windowMins}
                            onChange={(e) => {
                              const m = Math.max(0, Math.min(windowHours === 8 ? 0 : 59, Number(e.target.value) || 0));
                              setAvailableMinutes(Math.max(15, Math.min(MAX_WINDOW_MINUTES, windowHours * 60 + m)));
                            }}
                            className="w-12 rounded-xl border border-white/85 bg-white/80 px-2 py-1.5 text-center tabular-nums"
                          />
                          <span>m</span>
                        </div>
                      </div>
                    </div>
                    <button type="button" onClick={() => setBrainDump(SAMPLE_DUMPS[energy])} className="pill-btn pill-btn-glass text-sm">Load sample</button>
                  {/* Quick manual micro-step add */}
                  {plan && (
                    <form onSubmit={handleQuickAdd} className="flex flex-wrap gap-2 pt-2">
                      <input
                        type="text"
                        value={quickTitle}
                        onChange={(e) => setQuickTitle(e.target.value)}
                        placeholder="Add a quick micro-step, e.g. Push README edits"
                        className="min-w-0 flex-1 rounded-full border border-white/85 bg-white/80 px-4 py-2.5 text-sm focus:border-[#0F766E] focus:outline-none"
                      />
                      <select
                        value={quickMins}
                        onChange={(e) => setQuickMins(Number(e.target.value))}
                        aria-label="Duration in minutes"
                        className="rounded-full border border-white/85 bg-white/80 px-3 py-2.5 text-sm font-bold tabular-nums"
                      >
                        <option value={10}>10m</option>
                        <option value={15}>15m</option>
                        <option value={25}>25m</option>
                        <option value={45}>45m</option>
                        <option value={60}>1h</option>
                        <option value={120}>2h</option>
                      </select>
                      <button type="submit" className="pill-btn pill-btn-glass min-h-[44px]">
                        <Plus className="h-4 w-4" />
                        Add step
                      </button>
                    </form>
                  )}
                  </div>
                </details>
              </section>
              </>)}

              {/* Two-column Schedule + Streak */}
              {showPlan && <div className="grid gap-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)] items-start">
                {/* Left: Timeboxed Flow */}
                <section className="glass-sheet p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold">
                        {plan ? plan.title : 'Today’s blocks'}
                      </h2>
                      <p className="text-sm text-[var(--muted)]">
                        {doneCount} of {totalCount} blocks done · {pctDone}% complete
                      </p>
                    </div>
                    {plan && (
                      <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold text-[var(--accent)]">
                        {plan.energy} energy · {formatMinutesLabel(plan.availableMinutes)}
                      </span>
                    )}
                  </div>

                  {/* 8px progress pill */}
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#0F766E]/20">
                    <div
                      className="h-full rounded-full transition-all duration-300 ease-out"
                      style={{
                        width: `${pctDone}%`,
                        backgroundColor: pctDone === 100 ? 'var(--done)' : 'var(--accent)',
                      }}
                    />
                  </div>

                  {plan && (
                    <p className="text-sm text-[var(--muted)]">{plan.strategyNote}</p>
                  )}

                  <ul className="space-y-2.5">
                    {plan?.blocks.map((block) => (
                      <li
                        key={block.id}
                        className={`rounded-2xl border p-3.5 transition-colors ${
                          block.done
                            ? 'border-emerald-200/80 bg-white/45 opacity-80'
                            : 'border-white/85 bg-white/75'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => handleToggleDone(block)}
                            aria-label={block.done ? `Mark ${block.title} not done` : `Mark ${block.title} done`}
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border cursor-pointer transition-colors ${
                              block.done
                                ? 'border-[#15803D] bg-[#15803D] text-white'
                                : 'border-[#0F766E]/40 bg-white text-transparent hover:border-[#0F766E]'
                            }`}
                          >
                            <Check className="h-4 w-4" />
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="tabular-nums text-xs font-bold text-[var(--muted)]">
                                {block.startLabel}–{block.endLabel} · {formatMinutesLabel(block.durationMinutes)}
                              </span>
                              <span
                                className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                                style={{
                                  backgroundColor:
                                    block.kind === 'break'
                                      ? '#E0F2FE'
                                      : block.kind === 'warmup'
                                      ? '#FEF3C7'
                                      : '#CCFBF1',
                                  color:
                                    block.kind === 'break'
                                      ? '#075985'
                                      : block.kind === 'warmup'
                                      ? '#92400E'
                                      : '#0F766E',
                                }}
                              >
                                {block.kind === 'break'
                                  ? 'break'
                                  : block.kind === 'warmup'
                                  ? 'warm-up'
                                  : 'focus'}
                              </span>
                            </div>

                            <p
                              className={`mt-1 font-bold ${
                                block.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                              }`}
                            >
                              {block.title}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--muted)]">{block.tip}</p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {!block.done && (
                              <button
                                type="button"
                                onClick={() => startBlockTimer(block)}
                                className="min-h-[38px] rounded-full bg-[var(--accent-soft)] px-3 text-xs font-bold text-[var(--accent)] hover:bg-[#bce6df] cursor-pointer"
                              >
                                Focus
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteBlock(block.id)}
                              aria-label={`Delete ${block.title}`}
                              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>

                </section>

                {/* Right: Streak & Floating Timer Summary */}
                <aside className="space-y-5">
                  {streak && (
                    <section className="glass-sheet p-5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#B45309]">
                            <Flame className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="font-display text-2xl font-extrabold leading-none tabular-nums">
                              {streak.streakDays} {streak.streakDays === 1 ? 'day' : 'days'}
                            </h3>
                            <p className="text-xs font-bold text-[var(--done)] mt-1">
                              {streak.todayCounted ? 'Today counts' : 'Finish 1 block to count today'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
                        {streak.weekDots.map((dot) => (
                          <div key={dot.date} className="flex flex-col items-center gap-1.5">
                            <span
                              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                                dot.completed
                                  ? 'bg-[var(--accent)] text-white'
                                  : 'bg-[#0F766E]/15 text-[var(--muted)]'
                              } ${dot.isToday ? 'ring-2 ring-[#0F766E]/40 ring-offset-1' : ''}`}
                            >
                              {dot.completed ? '✓' : ''}
                            </span>
                            <span className="text-[11px] font-bold text-[var(--muted)]">
                              {dot.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  <section className="glass-sheet p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <DeskBuddy mood={timerRunning ? 'focused' : 'calm'} size={52} />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--muted)]">
                            {timerRunning ? 'Focusing now' : 'Adjustable timer'}
                          </p>
                          <p className="font-display text-2xl font-extrabold tabular-nums">
                            {formatMinutesLabel(targetMinutes)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('timer')}
                        className="pill-btn pill-btn-primary min-h-[44px] px-4"
                      >
                        Open
                      </button>
                    </div>
                  </section>

                  <section className="glass-sheet p-5">
                    <div className="flex items-center gap-2 text-[var(--muted)]">
                      <CalendarDays className="h-4 w-4" />
                      <h3 className="font-display text-base font-bold text-[var(--ink)]">
                        How energy matching works
                      </h3>
                    </div>
                    <ul className="mt-2.5 space-y-1.5 text-sm text-[var(--muted)]">
                      <li>· Low energy starts with 10–15m warm-up wins.</li>
                      <li>· Medium energy pairs steady 20–25m sprints with breaks.</li>
                      <li>· High energy front-loads your heaviest build work first.</li>
                    </ul>
                  </section>
                </aside>
              </div>}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Glass Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-3 left-3 right-3 z-30 glass-sheet flex h-16 items-center justify-around px-2"
      >
        <button
          type="button"
          onClick={() => setTab('today')}
          className={`flex min-h-[44px] min-w-[78px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-bold cursor-pointer ${
            tab === 'today' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--ink)]'
          }`}
        >
          <Sun className="h-4 w-4" />
          <span>Today</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('timer')}
          className={`flex min-h-[44px] min-w-[78px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-bold cursor-pointer ${
            tab === 'timer' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--ink)]'
          }`}
        >
          <Clock className="h-4 w-4" />
          <span>Timer</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('history')}
          className={`flex min-h-[44px] min-w-[78px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-bold cursor-pointer ${
            tab === 'history' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--ink)]'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Plans</span>
        </button>
      </nav>
    </div>
  );
}

export default App;
