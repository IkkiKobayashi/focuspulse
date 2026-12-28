export type EnergyLevel = 'low' | 'medium' | 'high';

export type BlockKind = 'warmup' | 'focus' | 'break';

export type ThemeId = 'mint' | 'peach' | 'sky';

export type UserId = string | number;

export interface UserPreferences {
  theme: ThemeId;
  reduceEffects: boolean;
  soundEnabled: boolean;
}

export interface AuthUser {
  id: UserId;
  username: string;
  email?: string;
  preferences?: UserPreferences;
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
  userId: UserId;
  title: string;
  brainDump: string;
  energy: EnergyLevel;
  availableMinutes: number;
  provider: 'gemini' | 'openai' | 'local';
  strategyNote: string;
  isPinned: boolean;
  createdAt: string;
  blocks: TimeboxBlock[];
}

export interface ParkedThought {
  id: number;
  userId: UserId;
  text: string;
  createdAt: string;
}

export interface LaterTask {
  id: number;
  title: string;
  durationMinutes: number;
}

export interface AgentAction {
  tool: string;
  summary: string;
}

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
  actions?: AgentAction[];
  mode?: 'gateway' | 'local';
}

export interface StarterTemplate {
  id: string;
  title: string;
  subtitle: string;
  energy: EnergyLevel;
  availableMinutes: number;
  brainDump: string;
  strategyNote: string;
  blocks: Array<{
    title: string;
    parentTask: string;
    tip: string;
    kind: BlockKind;
    durationMinutes: number;
  }>;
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
