import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronUp,
  Clock,
  Copy,
  History,
  KeyRound,
  Pause,
  Play,
  Plus,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { AgentDrawer, type AgentSyncPayload } from './components/AgentDrawer';
import { AuthScreen } from './components/AuthScreen';
import { FocusTimerView } from './components/FocusTimerView';
import { ForgotPassword } from './components/ForgotPassword';
import { DeskBackdropArt, PaceBuddy } from './components/Mascot';
import { PlanBuilderModal } from './components/PlanBuilderModal';
import { ProfilePopover } from './components/ProfilePopover';
import { SavedPlansView } from './components/SavedPlansView';
import { TodayView } from './components/TodayView';
import { apiFetch } from './lib/api';
import { isSupabaseAuth, supabase } from './lib/supabase';
import type {
  AuthUser,
  BlockKind,
  EnergyLevel,
  FocusPlan,
  LaterTask,
  ParkedThought,
  StarterTemplate,
  StreakSummary,
  ThemeId,
  TimeboxBlock,
  UserPreferences,
} from './types';
import {
  formatClock,
  formatDisplayDate,
  formatTimer,
  getGreeting,
  playGentleChime,
} from './utils/time';
import { isRecoveryUrl, readAuthErrorFromUrl } from './utils/authUrl';

type Tab = 'today' | 'timer' | 'history';

const PUBLIC_AUTH_PATHS = new Set(['/login', '/register', '/forgot-password', '/reset-password']);

function pathToTab(pathname: string): Tab {
  if (pathname === '/timer') return 'timer';
  if (pathname === '/plans' || pathname === '/history') return 'history';
  return 'today';
}

function tabToPath(tab: Tab): string {
  if (tab === 'timer') return '/timer';
  if (tab === 'history') return '/plans';
  return '/';
}

const DEFAULT_PREFS: UserPreferences = {
  theme: 'mint',
  reduceEffects: false,
  soundEnabled: true,
};

function readLocalPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem('pace_prefs');
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    const theme: ThemeId =
      parsed.theme === 'peach' || parsed.theme === 'sky' ? parsed.theme : 'mint';
    return {
      theme,
      reduceEffects: Boolean(parsed.reduceEffects),
      soundEnabled: parsed.soundEnabled !== undefined ? Boolean(parsed.soundEnabled) : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [recoveryMode, setRecoveryMode] = useState(false);

  const [tab, setTabState] = useState<Tab>(() => pathToTab(window.location.pathname));

  const setTab = useCallback((next: Tab) => {
    setTabState(next);
    const targetPath = tabToPath(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  }, []);
  const [plan, setPlan] = useState<FocusPlan | null>(null);
  const [recentPlans, setRecentPlans] = useState<FocusPlan[]>([]);
  const [templates, setTemplates] = useState<StarterTemplate[]>([]);
  const [streak, setStreak] = useState<StreakSummary | null>(null);
  const [thoughts, setThoughts] = useState<ParkedThought[]>([]);
  const [laterTasks, setLaterTasks] = useState<LaterTask[]>([]);
  const [recoveryCodeBanner, setRecoveryCodeBanner] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [repacing, setRepacing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<UserPreferences>(readLocalPrefs);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);

  // Plan builder form state
  const [energy, setEnergy] = useState<EnergyLevel>('medium');
  const [availableMinutes, setAvailableMinutes] = useState<number>(90);
  const [brainDump, setBrainDump] = useState<string>('');

  // Live timer state
  const [activeBlockId, setActiveBlockId] = useState<number | null>(null);
  const [targetMinutes, setTargetMinutes] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [justFinished, setJustFinished] = useState<boolean>(false);

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const activeBlockRef = useRef<TimeboxBlock | null>(null);
  const targetMinutesRef = useRef(targetMinutes);
  targetMinutesRef.current = targetMinutes;

  // Apply active theme to root <html>
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    try {
      localStorage.setItem('pace_prefs', JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  // Live countdown in browser tab title
  useEffect(() => {
    if (timerRunning) {
      document.title = `${formatTimer(secondsLeft)} · Pace`;
    } else if (justFinished) {
      document.title = 'Done! · Pace';
    } else {
      document.title = 'Pace — Energy-Matched Timeboxing';
    }
  }, [timerRunning, secondsLeft, justFinished]);

  // Lock background scroll while a modal or bottom sheet is open
  useEffect(() => {
    if (builderOpen || coachOpen || mobileProfileOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [builderOpen, coachOpen, mobileProfileOpen]);

  const refreshPlansList = useCallback(async () => {
    const res = await apiFetch('/api/plans');
    if (res.ok) {
      const data = (await res.json()) as { plans: FocusPlan[] };
      setRecentPlans(data.plans);
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [todayRes, listRes, tplRes] = await Promise.all([
        apiFetch('/api/plans/today'),
        apiFetch('/api/plans'),
        apiFetch('/api/templates'),
      ]);
      if (todayRes.status === 401) {
        setUser(null);
        return;
      }
      if (!todayRes.ok) throw new Error('Could not load today’s schedule.');
      const todayData = (await todayRes.json()) as {
        plan: FocusPlan | null;
        streak: StreakSummary;
        thoughts?: ParkedThought[];
        laterTasks?: LaterTask[];
      };
      setPlan(todayData.plan);
      setStreak(todayData.streak);
      setThoughts(todayData.thoughts ?? []);
      setLaterTasks(todayData.laterTasks ?? []);

      if (todayData.plan) {
        setEnergy(todayData.plan.energy);
        setAvailableMinutes(todayData.plan.availableMinutes);
        const firstPending = todayData.plan.blocks.find((b) => !b.done);
        if (firstPending) {
          setActiveBlockId(firstPending.id);
          setTargetMinutes(firstPending.durationMinutes);
          setSecondsLeft(firstPending.durationMinutes * 60);
        }
      }

      if (listRes.ok) {
        const listData = (await listRes.json()) as { plans: FocusPlan[] };
        setRecentPlans(listData.plans);
      }
      if (tplRes.ok) {
        const tplData = (await tplRes.json()) as { templates: StarterTemplate[] };
        setTemplates(tplData.templates);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong loading Pace.');
    } finally {
      setLoading(false);
    }
  }, []);

  const clearSessionState = useCallback(() => {
    setUser(null);
    setPlan(null);
    setRecentPlans([]);
    setThoughts([]);
    setLaterTasks([]);
    setRecoveryCodeBanner(null);
    setStreak(null);
    setTimerRunning(false);
    setJustFinished(false);
    setZenMode(false);
  }, []);

  const syncProfileFromApi = useCallback(async (): Promise<AuthUser | null> => {
    const res = await apiFetch('/api/auth/me');
    if (!res.ok) return null;
    const data = (await res.json()) as { user: AuthUser };
    setUser(data.user);
    setAuthError(null);
    if (data.user.preferences) setPrefs(data.user.preferences);
    const hasPkceCode = new URLSearchParams(window.location.search).has('code');
    if (
      hasPkceCode ||
      (PUBLIC_AUTH_PATHS.has(window.location.pathname) &&
        window.location.pathname !== '/reset-password')
    ) {
      window.history.replaceState(null, '', '/');
      setTabState('today');
    }
    return data.user;
  }, []);

  useEffect(() => {
    let active = true;

    const redirectToLoginIfProtected = () => {
      if (!PUBLIC_AUTH_PATHS.has(window.location.pathname)) {
        window.history.replaceState(null, '', '/login');
      }
    };

    if (isSupabaseAuth && supabase) {
      const client = supabase;
      const checkSupabaseAuth = async () => {
        try {
          const startedOnReset = isRecoveryUrl(
            window.location.pathname,
            window.location.search,
            window.location.hash
          );
          const urlError = readAuthErrorFromUrl(window.location.search, window.location.hash);
          if (urlError) {
            if (active) {
              setAuthError(urlError);
              setUser(null);
              setRecoveryMode(false);
            }
            window.history.replaceState(null, '', startedOnReset ? '/forgot-password' : '/login');
            return;
          }

          if (startedOnReset) {
            const {
              data: { session },
            } = await client.auth.getSession();
            if (session) {
              window.history.replaceState(null, '', '/reset-password');
              if (active) setRecoveryMode(true);
            } else {
              if (active) {
                setRecoveryMode(false);
                setUser(null);
                setAuthError(
                  'This password reset link is invalid or has expired. Request a new one below.'
                );
              }
              window.history.replaceState(null, '', '/forgot-password');
            }
            return;
          }

          const { data } = await client.auth.getClaims();
          if (!data?.claims) {
            if (active) {
              setUser(null);
              redirectToLoginIfProtected();
            }
            return;
          }

          const loaded = await syncProfileFromApi();
          if (active && !loaded) {
            setUser(null);
            redirectToLoginIfProtected();
          }
        } catch {
          if (active) {
            setUser(null);
            redirectToLoginIfProtected();
          }
        } finally {
          if (active) setAuthChecked(true);
        }
      };

      void checkSupabaseAuth();

      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((event) => {
        // Avoid awaiting Supabase calls synchronously inside onAuthStateChange (prevents lock deadlock).
        if (event === 'PASSWORD_RECOVERY') {
          setRecoveryMode(true);
          window.history.replaceState(null, '', '/reset-password');
          setAuthChecked(true);
          return;
        }
        if (event === 'SIGNED_OUT') {
          setRecoveryMode(false);
          clearSessionState();
          window.history.replaceState(null, '', '/login');
          return;
        }
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          window.setTimeout(() => {
            if (!active) return;
            if (window.location.pathname === '/reset-password') return;
            void syncProfileFromApi();
          }, 0);
        }
      });

      return () => {
        active = false;
        subscription.unsubscribe();
      };
    }

    const checkLocalAuth = async () => {
      try {
        const loaded = await syncProfileFromApi();
        if (active && !loaded) {
          setUser(null);
          redirectToLoginIfProtected();
        }
      } catch {
        if (active) {
          setUser(null);
          redirectToLoginIfProtected();
        }
      } finally {
        if (active) setAuthChecked(true);
      }
    };
    void checkLocalAuth();

    return () => {
      active = false;
    };
  }, [clearSessionState, syncProfileFromApi]);

  useEffect(() => {
    const onPopState = () => {
      if (!user) return;
      if (!PUBLIC_AUTH_PATHS.has(window.location.pathname)) {
        setTabState(pathToTab(window.location.pathname));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadWorkspace();
    }
  }, [user, loadWorkspace]);

  const nextPendingBlock: TimeboxBlock | null = useMemo(() => {
    if (!plan) return null;
    return plan.blocks.find((b) => !b.done) ?? null;
  }, [plan]);

  const activeBlock: TimeboxBlock | null = useMemo(() => {
    if (!plan) return null;
    if (activeBlockId !== null) {
      const found = plan.blocks.find((b) => b.id === activeBlockId);
      if (found && (!found.done || justFinished)) return found;
    }
    return nextPendingBlock;
  }, [plan, activeBlockId, nextPendingBlock, justFinished]);

  activeBlockRef.current = activeBlock;

  const upNextBlocks: TimeboxBlock[] = useMemo(() => {
    if (!plan) return [];
    return plan.blocks.filter((b) => !b.done && b.id !== activeBlock?.id);
  }, [plan, activeBlock]);

  const timerInProgress =
    timerRunning || (!justFinished && secondsLeft > 0 && secondsLeft < targetMinutes * 60);

  const completeBlock = useCallback(
    async (block: TimeboxBlock, fromTimerCompletion = false) => {
      try {
        const res = await apiFetch(`/api/blocks/${block.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            done: true,
            completedMinutes: fromTimerCompletion ? targetMinutesRef.current : block.durationMinutes,
            recalculateFromNow: fromTimerCompletion,
            nowLabel: formatClock(new Date()),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          block: TimeboxBlock;
          plan: FocusPlan;
          streak: StreakSummary;
        };
        setPlan(data.plan);
        setStreak(data.streak);
        setRecentPlans((prev) => prev.map((p) => (p.id === data.plan.id ? data.plan : p)));
      } catch {
        setErrorMsg('Could not mark block done.');
      }
    },
    []
  );

  // Timer tick & gentle end-of-block celebration
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setJustFinished(true);
          if (prefsRef.current.soundEnabled) playGentleChime();
          const current = activeBlockRef.current;
          if (current && !current.done) {
            void completeBlock(current, true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, completeBlock]);

  const handleUpdatePrefs = async (patch: Partial<UserPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
    try {
      const res = await apiFetch('/api/user/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { preferences: UserPreferences };
        setPrefs(data.preferences);
      }
    } catch {
      // keep optimistic local preference
    }
  };

  const loadBlockIntoTimer = (block: TimeboxBlock, autoStart: boolean) => {
    setActiveBlockId(block.id);
    setTargetMinutes(block.durationMinutes);
    setSecondsLeft(block.durationMinutes * 60);
    setJustFinished(false);
    setTimerRunning(autoStart);
    setTab('timer');
  };

  const handleAdjustTimerDuration = async (newMinutes: number) => {
    const clamped = Math.max(1, Math.min(480, Math.round(newMinutes)));
    setTimerRunning(false);
    setJustFinished(false);
    setTargetMinutes(clamped);
    setSecondsLeft(clamped * 60);

    if (activeBlock && !activeBlock.done) {
      try {
        const res = await apiFetch(`/api/blocks/${activeBlock.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ durationMinutes: clamped }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            block: TimeboxBlock;
            plan: FocusPlan;
            streak: StreakSummary;
          };
          setPlan(data.plan);
          setStreak(data.streak);
        }
      } catch {
        // keep timer responsive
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
      const res = await apiFetch('/api/plans/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brainDump: trimmed,
          energy,
          availableMinutes,
          startLabel: formatClock(new Date()),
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
        setActiveBlockId(first.id);
        setTargetMinutes(first.durationMinutes);
        setSecondsLeft(first.durationMinutes * 60);
      }
      setTimerRunning(false);
      setJustFinished(false);
      setBuilderOpen(false);
      setBrainDump('');
      await refreshPlansList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate plan.');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleDone = async (block: TimeboxBlock) => {
    const nextDone = !block.done;
    try {
      const res = await apiFetch(`/api/blocks/${block.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          done: nextDone,
          completedMinutes: nextDone ? block.durationMinutes : 0,
          recalculateFromNow: nextDone && activeBlockId === block.id,
          nowLabel: formatClock(new Date()),
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        block: TimeboxBlock;
        plan: FocusPlan;
        streak: StreakSummary;
      };
      setPlan(data.plan);
      setStreak(data.streak);
      setRecentPlans((prev) => prev.map((p) => (p.id === data.plan.id ? data.plan : p)));
      if (activeBlockId === block.id && nextDone) {
        setTimerRunning(false);
        if (tab === 'timer') setJustFinished(true);
      }
    } catch {
      setErrorMsg('Could not update block status.');
    }
  };

  const handleEditBlock = async (blockId: number, patch: { title: string; durationMinutes: number }) => {
    try {
      const res = await apiFetch(`/api/blocks/${blockId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        block: TimeboxBlock;
        plan: FocusPlan;
        streak: StreakSummary;
      };
      setPlan(data.plan);
      setStreak(data.streak);
      if (activeBlockId === blockId && !timerRunning) {
        setTargetMinutes(data.block.durationMinutes);
        setSecondsLeft(data.block.durationMinutes * 60);
      }
    } catch {
      setErrorMsg('Could not save block edits.');
    }
  };

  const handleDeleteBlock = async (blockId: number) => {
    try {
      const res = await apiFetch(`/api/blocks/${blockId}`, { method: 'DELETE' });
      if (!res.ok) return;
      const data = (await res.json()) as { plan: FocusPlan | null; streak: StreakSummary };
      if (data.plan) setPlan(data.plan);
      setStreak(data.streak);
      if (activeBlockId === blockId) {
        setTimerRunning(false);
        setActiveBlockId(null);
      }
    } catch {
      setErrorMsg('Could not remove block.');
    }
  };

  const handleReorderBlocks = async (orderedIds: number[]) => {
    if (!plan) return;
    try {
      const res = await apiFetch(`/api/plans/${plan.id}/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blockIds: orderedIds }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { plan: FocusPlan; streak: StreakSummary };
      setPlan(data.plan);
      setStreak(data.streak);
    } catch {
      setErrorMsg('Could not reorder blocks.');
    }
  };

  const handleShiftToNow = async () => {
    if (!plan) return;
    try {
      const res = await apiFetch(`/api/plans/${plan.id}/shift-now`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startLabel: formatClock(new Date()) }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { plan: FocusPlan; streak: StreakSummary };
      setPlan(data.plan);
      setStreak(data.streak);
    } catch {
      setErrorMsg('Could not shift schedule to current time.');
    }
  };

  const handleRepace = async (targetEnergy: EnergyLevel) => {
    if (!plan) return;
    setRepacing(true);
    try {
      const res = await apiFetch(`/api/plans/${plan.id}/repace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ energy: targetEnergy, startLabel: formatClock(new Date()) }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { plan: FocusPlan; streak: StreakSummary };
      setPlan(data.plan);
      setEnergy(targetEnergy);
      setStreak(data.streak);
      const firstUnfinished = data.plan.blocks.find((b) => !b.done);
      if (firstUnfinished && !timerRunning) {
        setActiveBlockId(firstUnfinished.id);
        setTargetMinutes(firstUnfinished.durationMinutes);
        setSecondsLeft(firstUnfinished.durationMinutes * 60);
      }
      await refreshPlansList();
    } catch {
      setErrorMsg('Could not re-pace remaining blocks.');
    } finally {
      setRepacing(false);
    }
  };

  const handleQuickAdd = async (title: string, durationMinutes: number, kind: BlockKind) => {
    if (!plan) return;
    try {
      const res = await apiFetch(`/api/plans/${plan.id}/blocks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, durationMinutes, kind }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        block: TimeboxBlock;
        plan: FocusPlan;
        streak: StreakSummary;
      };
      setPlan(data.plan);
      setStreak(data.streak);
    } catch {
      setErrorMsg('Could not add block.');
    }
  };

  const handleParkThought = async (text: string) => {
    try {
      const res = await apiFetch('/api/thoughts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { thought: ParkedThought };
      setThoughts((prev) => [data.thought, ...prev]);
    } catch {
      setErrorMsg('Could not save thought.');
    }
  };

  const handleDismissThought = async (thoughtId: number) => {
    setThoughts((prev) => prev.filter((t) => t.id !== thoughtId));
    try {
      await apiFetch(`/api/thoughts/${thoughtId}`, { method: 'DELETE' });
    } catch {
      // ignore
    }
  };

  const handlePromoteThought = async (thought: ParkedThought) => {
    await handleQuickAdd(thought.text, 15, 'focus');
    await handleDismissThought(thought.id);
  };

  const handleDismissLater = async (taskId: number) => {
    setLaterTasks((prev) => prev.filter((t) => t.id !== taskId));
    try {
      await apiFetch(`/api/later/${taskId}`, { method: 'DELETE' });
    } catch {
      // ignore
    }
  };

  const handlePromoteLater = async (task: LaterTask) => {
    await handleQuickAdd(task.title, task.durationMinutes || 15, 'focus');
    await handleDismissLater(task.id);
  };

  const handleCarryOver = async (keepIds: number[]) => {
    if (!plan) return;
    try {
      const res = await apiFetch(`/api/plans/${plan.id}/carry-over`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keepIds, startLabel: formatClock(new Date()) }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        plan: FocusPlan;
        streak: StreakSummary;
        laterTasks: LaterTask[];
      };
      setPlan(data.plan);
      setStreak(data.streak);
      setLaterTasks(data.laterTasks);
      await refreshPlansList();
    } catch {
      setErrorMsg('Could not carry over unfinished tasks.');
    }
  };

  const handleRotateRecoveryCode = async () => {
    setProfileOpen(false);
    setMobileProfileOpen(false);
    try {
      const res = await apiFetch('/api/auth/recovery-code', { method: 'POST' });
      if (!res.ok) return;
      const data = (await res.json()) as { recoveryCode: string };
      setCopiedCode(false);
      setRecoveryCodeBanner(data.recoveryCode);
    } catch {
      setErrorMsg('Could not generate a new recovery code.');
    }
  };

  const handleUseTemplate = async (templateId: string) => {
    try {
      const res = await apiFetch('/api/plans/template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, startLabel: formatClock(new Date()) }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { plan: FocusPlan; streak: StreakSummary };
      setPlan(data.plan);
      setStreak(data.streak);
      setEnergy(data.plan.energy);
      const first = data.plan.blocks[0];
      if (first) {
        setActiveBlockId(first.id);
        setTargetMinutes(first.durationMinutes);
        setSecondsLeft(first.durationMinutes * 60);
      }
      setTimerRunning(false);
      setJustFinished(false);
      await refreshPlansList();
      setTab('today');
    } catch {
      setErrorMsg('Could not load starter template.');
    }
  };

  const handleUseSavedPlan = async (selected: FocusPlan) => {
    const hasDone = selected.blocks.some((b) => b.done);
    if (!hasDone) {
      setPlan(selected);
      setEnergy(selected.energy);
      const first = selected.blocks.find((b) => !b.done) ?? selected.blocks[0];
      if (first) {
        setActiveBlockId(first.id);
        setTargetMinutes(first.durationMinutes);
        setSecondsLeft(first.durationMinutes * 60);
      }
      setTab('today');
      return;
    }

    try {
      const res = await apiFetch(`/api/plans/${selected.id}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useToday: true, startLabel: formatClock(new Date()) }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { plan: FocusPlan; streak: StreakSummary };
      setPlan(data.plan);
      setStreak(data.streak);
      setEnergy(data.plan.energy);
      const first = data.plan.blocks[0];
      if (first) {
        setActiveBlockId(first.id);
        setTargetMinutes(first.durationMinutes);
        setSecondsLeft(first.durationMinutes * 60);
      }
      await refreshPlansList();
      setTab('today');
    } catch {
      setErrorMsg('Could not load that plan for today.');
    }
  };

  const handleDuplicatePlan = async (planId: number) => {
    try {
      const res = await apiFetch(`/api/plans/${planId}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useToday: false, startLabel: formatClock(new Date()) }),
      });
      if (!res.ok) return;
      await refreshPlansList();
    } catch {
      setErrorMsg('Could not duplicate plan.');
    }
  };

  const handleTogglePin = async (target: FocusPlan) => {
    try {
      const res = await apiFetch(`/api/plans/${target.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPinned: !target.isPinned }),
      });
      if (!res.ok) return;
      await refreshPlansList();
    } catch {
      setErrorMsg('Could not update pin status.');
    }
  };

  const handleDeletePlan = async (planId: number) => {
    try {
      const res = await apiFetch(`/api/plans/${planId}`, { method: 'DELETE' });
      if (!res.ok) return;
      const data = (await res.json()) as { streak: StreakSummary };
      setStreak(data.streak);
      const remaining = recentPlans.filter((p) => p.id !== planId);
      setRecentPlans(remaining);
      if (plan?.id === planId) {
        setPlan(remaining[0] ?? null);
      }
    } catch {
      setErrorMsg('Could not delete plan.');
    }
  };

  const handleAgentSync = (payload: AgentSyncPayload) => {
    setPlan(payload.plan);
    setStreak(payload.streak);
    setThoughts(payload.thoughts);
    setLaterTasks(payload.laterTasks);
    if (payload.plan) {
      setEnergy(payload.plan.energy);
      const firstUnfinished = payload.plan.blocks.find((b) => !b.done);
      if (firstUnfinished && !timerRunning) {
        setActiveBlockId(firstUnfinished.id);
        setTargetMinutes(firstUnfinished.durationMinutes);
        setSecondsLeft(firstUnfinished.durationMinutes * 60);
      }
    }
    void refreshPlansList();
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    setMobileProfileOpen(false);
    setCoachOpen(false);
    if (isSupabaseAuth && supabase) {
      await supabase.auth.signOut();
    } else {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    }
    setRecoveryMode(false);
    clearSessionState();
    window.history.replaceState(null, '', '/login');
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center font-bold text-[var(--muted)]">
        Opening Pace...
      </div>
    );
  }

  if (recoveryMode && isSupabaseAuth) {
    return (
      <ForgotPassword
        mode="update"
        onBack={() => {
          void supabase?.auth.signOut();
          setRecoveryMode(false);
          setAuthError(null);
          clearSessionState();
          window.history.replaceState(null, '', '/login');
        }}
        onDone={(u) => {
          setRecoveryMode(false);
          setAuthError(null);
          setUser(u);
          if (u.preferences) setPrefs(u.preferences);
          setTabState('today');
          window.history.replaceState(null, '', '/');
        }}
      />
    );
  }

  if (!user) {
    const pathname = window.location.pathname;
    const initialMode = pathname === '/register' ? 'register' : 'login';
    return (
      <AuthScreen
        initialMode={initialMode}
        initialForgot={pathname === '/forgot-password'}
        initialError={authError}
        onAuthenticated={(u, recoveryCode) => {
          setAuthError(null);
          setUser(u);
          if (u.preferences) setPrefs(u.preferences);
          setTabState('today');
          if (window.location.pathname !== '/') {
            window.history.replaceState(null, '', '/');
          }
          if (recoveryCode) {
            setCopiedCode(false);
            setRecoveryCodeBanner(recoveryCode);
          }
        }}
      />
    );
  }

  const now = new Date();
  const buddyMood = justFinished ? 'celebrate' : timerRunning ? 'focused' : energy;
  const showMiniTimer = tab !== 'timer' && timerInProgress && activeBlock;

  const isPlanFromEarlierDay = (p: FocusPlan | null): boolean => {
    if (!p) return false;
    const planDate = new Date(p.createdAt);
    if (Number.isNaN(planDate.getTime())) return false;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return planDate.getTime() < startOfToday.getTime();
  };

  const carryOverBlocks =
    plan && isPlanFromEarlierDay(plan) ? plan.blocks.filter((b) => !b.done) : [];
  const sidebarDone = plan ? plan.blocks.filter((b) => b.done).length : 0;
  const sidebarTotal = plan ? plan.blocks.length : 0;
  const sidebarPct = sidebarTotal > 0 ? Math.round((sidebarDone / sidebarTotal) * 100) : 0;

  return (
    <div
      className={`min-h-screen relative ${
        showMiniTimer ? 'pb-mobile-nav-timer' : 'pb-mobile-nav'
      } ${prefs.reduceEffects ? 'reduce-effects' : ''}`}
    >
      {!zenMode && <DeskBackdropArt companionMood={buddyMood} />}

      <div
        className={`relative z-10 mx-auto px-3.5 py-4 sm:px-6 sm:py-5 ${
          zenMode && tab === 'timer'
            ? 'max-w-[740px]'
            : 'max-w-[1160px] md:grid md:grid-cols-[220px_minmax(0,1fr)] md:gap-6'
        }`}
      >
        {/* Desktop Glass Navigation Rail (hidden in Zen mode) */}
        {!(zenMode && tab === 'timer') && (
          <aside className="hidden md:flex md:flex-col md:justify-between glass-sheet p-4 h-[calc(100vh-40px)] sticky top-5">
            <div>
              <div className="flex items-center gap-2.5 px-2 pt-1 pb-5">
                <PaceBuddy mood={buddyMood} size={42} className="shrink-0" />
                <span className="font-display text-2xl font-black tracking-tight text-[var(--ink)]">
                  Pace
                </span>
              </div>

              <nav className="flex flex-col gap-1.5" aria-label="Main navigation">
                <button
                  type="button"
                  onClick={() => {
                    setZenMode(false);
                    setTab('today');
                  }}
                  className={`flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 text-left font-extrabold cursor-pointer transition-colors ${
                    tab === 'today'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink)] hover:bg-white/60'
                  }`}
                >
                  <Sun className="h-4 w-4 shrink-0" />
                  <span>Today</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('timer')}
                  className={`flex min-h-[44px] items-center justify-between gap-2 rounded-2xl px-3.5 text-left font-extrabold cursor-pointer transition-colors ${
                    tab === 'timer'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink)] hover:bg-white/60'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Clock className="h-4 w-4 shrink-0" />
                    <span>Timer</span>
                  </span>
                  {timerRunning && (
                    <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-extrabold text-white tabular-nums">
                      {formatTimer(secondsLeft)}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setZenMode(false);
                    setTab('history');
                  }}
                  className={`flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 text-left font-extrabold cursor-pointer transition-colors ${
                    tab === 'history'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink)] hover:bg-white/60'
                  }`}
                >
                  <History className="h-4 w-4 shrink-0" />
                  <span>Saved plans</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCoachOpen(true)}
                  className="flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 text-left font-extrabold text-[var(--ink)] hover:bg-white/60 cursor-pointer transition-colors"
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <span>Coach</span>
                </button>
              </nav>
            </div>

            {/* Consolidated Profile, Themes, Reduce Effects & Log out */}
            <div className="relative border-t border-[var(--ink)]/10 pt-3 space-y-2.5">
              {sidebarTotal > 0 && (
                <div className="px-2 space-y-1">
                  <div className="flex justify-between text-[11px] font-extrabold text-[var(--muted)] tabular-nums">
                    <span>Today</span>
                    <span>
                      {sidebarDone}/{sidebarTotal} done
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--accent-ring)' }}
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${sidebarPct}%`,
                        backgroundColor: sidebarPct === 100 ? 'var(--done)' : 'var(--accent)',
                      }}
                    />
                  </div>
                </div>
              )}

              <ProfilePopover
                open={profileOpen}
                username={user.username}
                email={user.email}
                showRecoveryCode={!isSupabaseAuth}
                preferences={prefs}
                anchorClassName="absolute bottom-14 left-0"
                onClose={() => setProfileOpen(false)}
                onUpdatePrefs={handleUpdatePrefs}
                onRotateRecoveryCode={() => void handleRotateRecoveryCode()}
                onLogout={handleLogout}
              />
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                aria-expanded={profileOpen}
                className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-2xl px-2.5 text-left hover:bg-white/65 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-black text-white">
                    {user.username.charAt(0).toUpperCase()}
                  </span>
                  <span className="truncate text-sm font-extrabold text-[var(--ink)]">
                    {user.username}
                  </span>
                </span>
                <ChevronUp className="h-4 w-4 shrink-0 text-[var(--muted)]" />
              </button>
            </div>
          </aside>
        )}

        {/* Main Workspace */}
        <main className="min-w-0 space-y-4 sm:space-y-5">
          {/* Header (hidden in Zen mode) */}
          {!(zenMode && tab === 'timer') && (
            <>
              {/* Dedicated Mobile Top Brand Bar */}
              <div className="flex md:hidden items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <PaceBuddy mood={buddyMood} size={34} className="shrink-0" />
                  <span className="font-display text-xl font-black tracking-tight text-[var(--ink)]">
                    Pace
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {tab === 'today' && (
                    <button
                      type="button"
                      onClick={() => setBuilderOpen(true)}
                      className="pill-btn pill-btn-primary min-h-[44px] px-3.5 text-sm"
                    >
                      <Plus className="h-4 w-4" />
                      Plan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMobileProfileOpen(true)}
                    aria-label="Open account and theme settings"
                    aria-expanded={mobileProfileOpen}
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-black text-white shadow-sm cursor-pointer"
                  >
                    {user.username.charAt(0).toUpperCase()}
                  </button>
                </div>
              </div>

              <header className="flex items-center justify-between gap-3 px-0.5 sm:px-1">
                <div className="min-w-0 flex-1">
                  <h1 className="font-display text-[22px] sm:text-[26px] font-black leading-tight text-[var(--ink)] break-words">
                    {getGreeting(now)}, {user.username}
                  </h1>
                  <p className="text-sm font-bold text-[var(--muted)]">{formatDisplayDate(now)}</p>
                </div>

                <div className="hidden md:flex items-center gap-2 shrink-0">
                  {tab === 'today' && (
                    <button
                      type="button"
                      onClick={() => setBuilderOpen(true)}
                      className="pill-btn pill-btn-primary min-h-[44px] px-4 text-sm"
                    >
                      <Plus className="h-4 w-4" />
                      New plan
                    </button>
                  )}
                </div>
              </header>
            </>
          )}

          {recoveryCodeBanner && (
            <div
              role="status"
              className="glass-sheet p-4 border-[var(--warmup-border)] flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--warmup-bg)] text-[var(--warmup-fg)]">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[var(--ink)]">
                    Save your recovery code (shown once)
                  </p>
                  <p className="text-sm font-black tracking-wider text-[var(--accent)] tabular-nums break-all">
                    {recoveryCodeBanner}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(recoveryCodeBanner);
                    setCopiedCode(true);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 text-xs font-extrabold text-white cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => setRecoveryCodeBanner(null)}
                  aria-label="Dismiss recovery code"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 text-[var(--muted)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50/95 px-4 py-3 text-sm font-bold text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="glass-sheet p-8 text-center font-bold text-[var(--muted)]">
              Loading your schedule...
            </div>
          ) : tab === 'timer' ? (
            <FocusTimerView
              block={activeBlock}
              upNextBlocks={upNextBlocks}
              energy={energy}
              secondsLeft={secondsLeft}
              targetMinutes={targetMinutes}
              running={timerRunning}
              justFinished={justFinished}
              zenMode={zenMode}
              onToggleZen={() => setZenMode((z) => !z)}
              onToggleRun={() => {
                setJustFinished(false);
                setTimerRunning((r) => !r);
              }}
              onReset={() => {
                setTimerRunning(false);
                setJustFinished(false);
                setSecondsLeft(targetMinutes * 60);
              }}
              onAdjustDuration={handleAdjustTimerDuration}
              onAddFiveMore={() => {
                setJustFinished(false);
                setTargetMinutes((m) => Math.min(480, m + 5));
                setSecondsLeft(5 * 60);
                setTimerRunning(true);
              }}
              onFinishBlock={() => {
                if (activeBlock && !activeBlock.done) {
                  setTimerRunning(false);
                  setJustFinished(true);
                  if (prefs.soundEnabled) playGentleChime();
                  void completeBlock(activeBlock, true);
                }
              }}
              onStartNextBlock={() => {
                const next = upNextBlocks[0];
                if (next) loadBlockIntoTimer(next, true);
                else setTab('today');
              }}
              onSelectBlock={(b) => loadBlockIntoTimer(b, false)}
              onParkThought={handleParkThought}
              onBackToday={() => {
                setZenMode(false);
                setTab('today');
              }}
            />
          ) : tab === 'history' ? (
            <SavedPlansView
              plans={recentPlans}
              templates={templates}
              activePlanId={plan?.id ?? null}
              onUsePlan={(p) => void handleUseSavedPlan(p)}
              onUseTemplate={(id) => void handleUseTemplate(id)}
              onDuplicatePlan={(id) => void handleDuplicatePlan(id)}
              onTogglePin={(p) => void handleTogglePin(p)}
              onDeletePlan={(id) => void handleDeletePlan(id)}
            />
          ) : (
            <TodayView
              plan={plan}
              streak={streak}
              thoughts={thoughts}
              laterTasks={laterTasks}
              carryOverBlocks={carryOverBlocks}
              activeBlock={activeBlock}
              timerRunning={timerRunning}
              timerInProgress={timerInProgress}
              secondsLeft={secondsLeft}
              repacing={repacing}
              onStartBlock={(b) => loadBlockIntoTimer(b, true)}
              onOpenTimer={() => setTab('timer')}
              onOpenBuilder={() => setBuilderOpen(true)}
              onToggleDone={(b) => void handleToggleDone(b)}
              onEditBlock={handleEditBlock}
              onDeleteBlock={(id) => void handleDeleteBlock(id)}
              onReorderBlocks={(ids) => void handleReorderBlocks(ids)}
              onShiftToNow={() => void handleShiftToNow()}
              onRepace={handleRepace}
              onQuickAdd={handleQuickAdd}
              onPromoteThought={handlePromoteThought}
              onDismissThought={(id) => void handleDismissThought(id)}
              onConfirmCarryOver={(ids) => void handleCarryOver(ids)}
              onPromoteLater={handlePromoteLater}
              onDismissLater={(id) => void handleDismissLater(id)}
            />
          )}
        </main>
      </div>

      {/* Persistent Floating Mini-Timer Pill when navigating away while active */}
      {showMiniTimer && activeBlock && (
        <div className="mini-timer-pos fixed z-40 glass-modal flex items-center gap-2.5 rounded-full py-2 pl-2.5 pr-2">
          <button
            type="button"
            onClick={() => setTab('timer')}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <PaceBuddy mood={timerRunning ? 'focused' : energy} size={34} className="shrink-0" />
            <div className="min-w-0">
              <p className="font-display text-base font-black leading-none tabular-nums text-[var(--ink)]">
                {formatTimer(secondsLeft)}
              </p>
              <p className="truncate text-xs font-bold text-[var(--muted)] mt-0.5">
                {activeBlock.title}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setTimerRunning((r) => !r)}
            aria-label={timerRunning ? 'Pause timer' : 'Resume timer'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white cursor-pointer"
          >
            {timerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
        </div>
      )}

      {/* Mobile Account & Appearance Bottom Sheet */}
      <ProfilePopover
        open={mobileProfileOpen}
        username={user.username}
        email={user.email}
        showRecoveryCode={!isSupabaseAuth}
        preferences={prefs}
        mobileSheet
        onClose={() => setMobileProfileOpen(false)}
        onUpdatePrefs={handleUpdatePrefs}
        onRotateRecoveryCode={() => void handleRotateRecoveryCode()}
        onLogout={handleLogout}
      />

      {/* Plan Builder Modal */}
      <PlanBuilderModal
        open={builderOpen}
        energy={energy}
        availableMinutes={availableMinutes}
        brainDump={brainDump}
        generating={generating}
        onChangeEnergy={setEnergy}
        onChangeMinutes={setAvailableMinutes}
        onChangeBrainDump={setBrainDump}
        onSubmit={handleGenerate}
        onClose={() => setBuilderOpen(false)}
      />

      {/* Pace Coach AI Agent Drawer */}
      <AgentDrawer
        open={coachOpen}
        energy={energy}
        onClose={() => setCoachOpen(false)}
        onSync={handleAgentSync}
      />

      {/* Mobile Floating Glass Bottom Tab Bar */}
      {!(zenMode && tab === 'timer') && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed left-3 right-3 z-30 glass-sheet flex min-h-[64px] items-center gap-1 p-1.5"
          style={{ bottom: 'calc(12px + env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            aria-current={tab === 'today' ? 'page' : undefined}
            onClick={() => {
              setZenMode(false);
              setTab('today');
            }}
            className={`flex flex-1 min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 text-[11px] font-extrabold cursor-pointer transition-colors ${
              tab === 'today' && !coachOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink)]'
            }`}
          >
            <Sun className="h-[18px] w-[18px]" />
            <span>Today</span>
          </button>

          <button
            type="button"
            aria-current={tab === 'timer' ? 'page' : undefined}
            onClick={() => setTab('timer')}
            className={`relative flex flex-1 min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 text-[11px] font-extrabold cursor-pointer transition-colors ${
              tab === 'timer' && !coachOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink)]'
            }`}
          >
            <span className="relative flex items-center justify-center">
              <Clock className="h-[18px] w-[18px]" />
              {timerRunning && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--accent)]"
                />
              )}
            </span>
            <span className="tabular-nums whitespace-nowrap">
              {timerRunning ? formatTimer(secondsLeft) : 'Timer'}
            </span>
          </button>

          <button
            type="button"
            aria-current={tab === 'history' ? 'page' : undefined}
            onClick={() => {
              setZenMode(false);
              setTab('history');
            }}
            className={`flex flex-1 min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 text-[11px] font-extrabold cursor-pointer transition-colors ${
              tab === 'history' && !coachOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink)]'
            }`}
          >
            <History className="h-[18px] w-[18px]" />
            <span>Plans</span>
          </button>

          <button
            type="button"
            onClick={() => setCoachOpen(true)}
            aria-expanded={coachOpen}
            className={`flex flex-1 min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 text-[11px] font-extrabold cursor-pointer transition-colors ${
              coachOpen ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--ink)]'
            }`}
          >
            <Sparkles className={`h-[18px] w-[18px] ${coachOpen ? '' : 'text-[var(--accent)]'}`} />
            <span>Coach</span>
          </button>
        </nav>
      )}
    </div>
  );
}

export default App;
