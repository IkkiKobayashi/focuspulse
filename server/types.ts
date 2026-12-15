export type EnergyLevel = 'low' | 'medium' | 'high';

export type BlockKind = 'warmup' | 'focus' | 'break';

export interface AuthUser {
  id: number;
  username: string;
}

export interface TimeboxBlock {
  id: number;
  planId: number;
  position: number;
  title: string;
  parentTask: string;
  tip: string;
  kind: BlockKind;
  durationMinutes: number;
  startLabel: string;
  endLabel: string;
  done: boolean;
  completedMinutes: number;
}

export interface FocusPlan {
  id: number;
  userId: number;
  title: string;
  brainDump: string;
  energy: EnergyLevel;
  availableMinutes: number;
  provider: 'gemini' | 'openai' | 'local';
  strategyNote: string;
  createdAt: string;
  blocks: TimeboxBlock[];
}

export interface DayDot {
  label: string;
  date: string;
  completed: boolean;
  isToday: boolean;
}

export interface StreakSummary {
  streakDays: number;
  todayCounted: boolean;
  todayMinutes: number;
  completedBlocks: number;
  totalBlocks: number;
  weekDots: DayDot[];
}
