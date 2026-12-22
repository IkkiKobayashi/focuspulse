import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AuthUser,
  BlockKind,
  DayDot,
  EnergyLevel,
  FocusPlan,
  LaterTask,
  ParkedThought,
  StreakSummary,
  ThemeId,
  TimeboxBlock,
  UserPreferences,
} from './types.js';

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  recovery_hash?: string | null;
  theme?: string;
  reduce_effects?: number;
  sound_enabled?: number;
  created_at: string;
}

interface PlanRow {
  id: number;
  user_id: number;
  title: string;
  brain_dump: string;
  energy: EnergyLevel;
  available_minutes: number;
  provider: 'gemini' | 'openai' | 'local';
  strategy_note: string;
  is_pinned?: number;
  created_at: string;
}

interface BlockRow {
  id: number;
  plan_id: number;
  position: number;
  title: string;
  parent_task: string;
  tip: string;
  kind: BlockKind;
  duration_minutes: number;
  start_label: string;
  end_label: string;
  done: number;
  completed_minutes: number;
}

interface ThoughtRow {
  id: number;
  user_id: number;
  text: string;
  created_at: string;
}

const VALID_THEMES: ThemeId[] = ['mint', 'peach', 'sky'];

function normalizeTheme(raw: unknown): ThemeId {
  return raw === 'peach' || raw === 'sky' ? raw : 'mint';
}

export function localIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return localIsoDate(d);
}

function shortWeekday(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()] ?? 'T';
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const defaultPath = process.env.VERCEL
    ? path.join('/tmp', 'pace.db')
    : path.join(process.cwd(), 'data', 'focuspulse.db');
  const resolved = dbPath ?? process.env.DB_PATH ?? defaultPath;
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new DatabaseSync(resolved);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      recovery_hash TEXT,
      theme TEXT NOT NULL DEFAULT 'mint',
      reduce_effects INTEGER NOT NULL DEFAULT 0,
      sound_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      brain_dump TEXT NOT NULL,
      energy TEXT NOT NULL CHECK(energy IN ('low', 'medium', 'high')),
      available_minutes INTEGER NOT NULL,
      provider TEXT NOT NULL DEFAULT 'local',
      strategy_note TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      title TEXT NOT NULL,
      parent_task TEXT NOT NULL,
      tip TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('warmup', 'focus', 'break')),
      duration_minutes INTEGER NOT NULL,
      start_label TEXT NOT NULL,
      end_label TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      completed_minutes INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS user_daily_checkins (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      day_iso TEXT NOT NULL,
      focus_minutes INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, day_iso)
    );

    CREATE TABLE IF NOT EXISTS parked_thoughts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS later_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      created_at TEXT NOT NULL
    );
  `);

  migrateLegacySchema(db);
  return db;
}

function migrateLegacySchema(db: DatabaseSync): void {
  const planCols = db.prepare('PRAGMA table_info(plans)').all() as Array<{ name: string }>;
  if (!planCols.some((c) => c.name === 'user_id')) {
    db.exec('ALTER TABLE plans ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1');
  }
  if (!planCols.some((c) => c.name === 'is_pinned')) {
    db.exec('ALTER TABLE plans ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0');
  }

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'theme')) {
    db.exec("ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'mint'");
  }
  if (!userCols.some((c) => c.name === 'reduce_effects')) {
    db.exec('ALTER TABLE users ADD COLUMN reduce_effects INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.some((c) => c.name === 'sound_enabled')) {
    db.exec('ALTER TABLE users ADD COLUMN sound_enabled INTEGER NOT NULL DEFAULT 1');
  }
  if (!userCols.some((c) => c.name === 'recovery_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN recovery_hash TEXT');
  }
}

function mapUserPreferences(row: UserRow): UserPreferences {
  return {
    theme: normalizeTheme(row.theme),
    reduceEffects: Boolean(row.reduce_effects),
    soundEnabled: row.sound_enabled === undefined ? true : Boolean(row.sound_enabled),
  };
}

export function findUserByUsername(db: DatabaseSync, username: string): UserRow | null {
  const row = db
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
    .get(username.trim()) as unknown as UserRow | undefined;
  return row ?? null;
}

export function findUserById(db: DatabaseSync, id: number): AuthUser | null {
  const row = db
    .prepare('SELECT id, username, theme, reduce_effects, sound_enabled FROM users WHERE id = ?')
    .get(id) as unknown as UserRow | undefined;
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    preferences: mapUserPreferences(row),
  };
}

export function getUserPreferences(db: DatabaseSync, userId: number): UserPreferences {
  const row = db
    .prepare('SELECT theme, reduce_effects, sound_enabled FROM users WHERE id = ?')
    .get(userId) as unknown as UserRow | undefined;
  if (!row) return { theme: 'mint', reduceEffects: false, soundEnabled: true };
  return mapUserPreferences(row);
}

export function updateUserPreferences(
  db: DatabaseSync,
  userId: number,
  patch: Partial<UserPreferences>
): UserPreferences {
  const current = getUserPreferences(db, userId);
  const nextTheme: ThemeId =
    patch.theme && VALID_THEMES.includes(patch.theme) ? patch.theme : current.theme;
  const nextReduce = patch.reduceEffects !== undefined ? patch.reduceEffects : current.reduceEffects;
  const nextSound = patch.soundEnabled !== undefined ? patch.soundEnabled : current.soundEnabled;

  db.prepare('UPDATE users SET theme = ?, reduce_effects = ?, sound_enabled = ? WHERE id = ?').run(
    nextTheme,
    nextReduce ? 1 : 0,
    nextSound ? 1 : 0,
    userId
  );

  return {
    theme: nextTheme,
    reduceEffects: nextReduce,
    soundEnabled: nextSound,
  };
}

export function createUser(db: DatabaseSync, username: string, passwordHash: string): AuthUser {
  const now = new Date().toISOString();
  const res = db
    .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
    .run(username.trim(), passwordHash, now);
  const userId = Number(res.lastInsertRowid);
  seedStarterPlanForUser(db, userId);
  return {
    id: userId,
    username: username.trim(),
    preferences: { theme: 'mint', reduceEffects: false, soundEnabled: true },
  };
}

export function seedStarterPlanForUser(db: DatabaseSync, userId: number, startLabel?: string): void {
  const insertCheckin = db.prepare(
    'INSERT OR IGNORE INTO user_daily_checkins (user_id, day_iso, focus_minutes) VALUES (?, ?, ?)'
  );
  insertCheckin.run(userId, isoDateOffset(0), 0);

  const now = new Date().toISOString();
  const sampleDump =
    'Review today’s notes, work through main coding task, take a short stretch break, wrap up remaining follow-ups';

  const result = db
    .prepare(
      `INSERT INTO plans (user_id, title, brain_dump, energy, available_minutes, provider, strategy_note, is_pinned, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      userId,
      'Starter focus flow',
      sampleDump,
      'medium',
      70,
      'local',
      'Started with a 15-minute warm-up block, followed by focused 25-minute sprints and a short breather.',
      now
    );

  const planId = Number(result.lastInsertRowid);
  const blockStmt = db.prepare(`
    INSERT INTO blocks (plan_id, position, title, parent_task, tip, kind, duration_minutes, start_label, end_label, done, completed_minutes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedBlocks: Array<[string, string, string, BlockKind, number]> = [
    [
      'Skim today’s notes & pick your first clear goal',
      'Review today’s notes',
      'Write down the single concrete outcome you want from this session.',
      'warmup',
      15,
    ],
    [
      'Core build sprint on your main task',
      'Work through main coding task',
      'Silence notifications until this block’s timer ring finishes.',
      'focus',
      25,
    ],
    [
      'Stand up, stretch & refill water',
      'Take a short stretch break',
      'Step away from the screen for a few minutes so your next round stays sharp.',
      'break',
      5,
    ],
    [
      'Test, polish & check off remaining items',
      'Wrap up remaining follow-ups',
      'Verify what works before closing out the session.',
      'focus',
      25,
    ],
  ];

  let cursor = startLabel ?? formatClock(new Date());
  seedBlocks.forEach((b, idx) => {
    const blockStart = cursor;
    const blockEnd = addMinutesToLabel(blockStart, b[4]);
    cursor = blockEnd;
    blockStmt.run(planId, idx, b[0], b[1], b[2], b[3], b[4], blockStart, blockEnd, 0, 0);
  });
}

function mapBlock(row: BlockRow): TimeboxBlock {
  return {
    id: row.id,
    planId: row.plan_id,
    position: row.position,
    title: row.title,
    parentTask: row.parent_task,
    tip: row.tip,
    kind: row.kind,
    durationMinutes: row.duration_minutes,
    startLabel: row.start_label,
    endLabel: row.end_label,
    done: Boolean(row.done),
    completedMinutes: row.completed_minutes,
  };
}

function mapPlan(row: PlanRow, blocks: TimeboxBlock[]): FocusPlan {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    brainDump: row.brain_dump,
    energy: row.energy,
    availableMinutes: row.available_minutes,
    provider: row.provider,
    strategyNote: row.strategy_note,
    isPinned: Boolean(row.is_pinned),
    createdAt: row.created_at,
    blocks,
  };
}

function mapThought(row: ThoughtRow): ParkedThought {
  return {
    id: row.id,
    userId: row.user_id,
    text: row.text,
    createdAt: row.created_at,
  };
}

export function getLatestPlan(db: DatabaseSync, userId: number): FocusPlan | null {
  const row = db
    .prepare('SELECT * FROM plans WHERE user_id = ? ORDER BY id DESC LIMIT 1')
    .get(userId) as unknown as PlanRow | undefined;
  if (!row) return null;
  const blockRows = db
    .prepare('SELECT * FROM blocks WHERE plan_id = ? ORDER BY position ASC, id ASC')
    .all(row.id) as unknown as BlockRow[];
  return mapPlan(row, blockRows.map(mapBlock));
}

export function getPlanById(db: DatabaseSync, planId: number, userId: number): FocusPlan | null {
  const row = db
    .prepare('SELECT * FROM plans WHERE id = ? AND user_id = ?')
    .get(planId, userId) as unknown as PlanRow | undefined;
  if (!row) return null;
  const blockRows = db
    .prepare('SELECT * FROM blocks WHERE plan_id = ? ORDER BY position ASC, id ASC')
    .all(row.id) as unknown as BlockRow[];
  return mapPlan(row, blockRows.map(mapBlock));
}

export function listRecentPlans(db: DatabaseSync, userId: number, limit = 20): FocusPlan[] {
  const rows = db
    .prepare('SELECT * FROM plans WHERE user_id = ? ORDER BY is_pinned DESC, id DESC LIMIT ?')
    .all(userId, limit) as unknown as PlanRow[];
  const blockStmt = db.prepare('SELECT * FROM blocks WHERE plan_id = ? ORDER BY position ASC, id ASC');
  return rows.map((row) => {
    const blockRows = blockStmt.all(row.id) as unknown as BlockRow[];
    return mapPlan(row, blockRows.map(mapBlock));
  });
}

export function savePlan(
  db: DatabaseSync,
  userId: number,
  input: {
    title: string;
    brainDump: string;
    energy: EnergyLevel;
    availableMinutes: number;
    provider: 'gemini' | 'openai' | 'local';
    strategyNote: string;
    isPinned?: boolean;
    blocks: Array<Omit<TimeboxBlock, 'id' | 'planId' | 'position' | 'done' | 'completedMinutes'>>;
  }
): FocusPlan {
  const now = new Date().toISOString();
  const planRes = db
    .prepare(
      `INSERT INTO plans (user_id, title, brain_dump, energy, available_minutes, provider, strategy_note, is_pinned, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      input.title,
      input.brainDump,
      input.energy,
      input.availableMinutes,
      input.provider,
      input.strategyNote,
      input.isPinned ? 1 : 0,
      now
    );

  const planId = Number(planRes.lastInsertRowid);
  const blockStmt = db.prepare(
    `INSERT INTO blocks (plan_id, position, title, parent_task, tip, kind, duration_minutes, start_label, end_label, done, completed_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
  );

  input.blocks.forEach((b, idx) => {
    blockStmt.run(planId, idx, b.title, b.parentTask, b.tip, b.kind, b.durationMinutes, b.startLabel, b.endLabel);
  });

  return getPlanById(db, planId, userId)!;
}

export function recalculatePlanTimestamps(
  db: DatabaseSync,
  userId: number,
  planId: number,
  opts?: { fromNow?: boolean; startLabel?: string }
): FocusPlan | null {
  const plan = getPlanById(db, planId, userId);
  if (!plan) return null;

  const fromNow = opts?.fromNow ?? false;
  const updateStmt = db.prepare('UPDATE blocks SET position = ?, start_label = ?, end_label = ? WHERE id = ?');

  let cursor: string;
  if (fromNow) {
    cursor = opts?.startLabel ?? formatClock(new Date());
  } else {
    cursor = opts?.startLabel ?? plan.blocks[0]?.startLabel ?? formatClock(new Date());
  }

  let totalMinutes = 0;
  plan.blocks.forEach((b, idx) => {
    totalMinutes += b.durationMinutes;
    if (fromNow && b.done) {
      updateStmt.run(idx, b.startLabel, b.endLabel, b.id);
    } else {
      const start = cursor;
      const end = addMinutesToLabel(start, b.durationMinutes);
      cursor = end;
      updateStmt.run(idx, start, end, b.id);
    }
  });

  db.prepare('UPDATE plans SET available_minutes = ? WHERE id = ? AND user_id = ?').run(
    Math.max(15, Math.min(480, totalMinutes)),
    planId,
    userId
  );

  return getPlanById(db, planId, userId);
}

export function shiftPlanToNow(
  db: DatabaseSync,
  userId: number,
  planId: number,
  startLabel?: string
): FocusPlan | null {
  return recalculatePlanTimestamps(db, userId, planId, {
    fromNow: true,
    startLabel: startLabel ?? formatClock(new Date()),
  });
}

export function reorderPlanBlocks(
  db: DatabaseSync,
  userId: number,
  planId: number,
  orderedBlockIds: number[],
  startLabel?: string
): FocusPlan | null {
  const plan = getPlanById(db, planId, userId);
  if (!plan) return null;

  const existingIds = new Set(plan.blocks.map((b) => b.id));
  if (
    orderedBlockIds.length !== plan.blocks.length ||
    !orderedBlockIds.every((id) => existingIds.has(id)) ||
    new Set(orderedBlockIds).size !== existingIds.size
  ) {
    return null;
  }

  const posStmt = db.prepare('UPDATE blocks SET position = ? WHERE id = ? AND plan_id = ?');
  orderedBlockIds.forEach((id, idx) => {
    posStmt.run(idx, id, planId);
  });

  return recalculatePlanTimestamps(db, userId, planId, {
    fromNow: false,
    startLabel: startLabel ?? plan.blocks[0]?.startLabel ?? formatClock(new Date()),
  });
}

export function replaceUnfinishedBlocks(
  db: DatabaseSync,
  userId: number,
  planId: number,
  input: {
    energy: EnergyLevel;
    strategyNote: string;
    blocks: Array<Omit<TimeboxBlock, 'id' | 'planId' | 'position' | 'done' | 'completedMinutes'>>;
  }
): FocusPlan | null {
  const plan = getPlanById(db, planId, userId);
  if (!plan) return null;

  const doneBlocks = plan.blocks.filter((b) => b.done);
  db.prepare('DELETE FROM blocks WHERE plan_id = ? AND done = 0').run(planId);

  const posStmt = db.prepare('UPDATE blocks SET position = ? WHERE id = ?');
  doneBlocks.forEach((b, idx) => posStmt.run(idx, b.id));

  const insertStmt = db.prepare(
    `INSERT INTO blocks (plan_id, position, title, parent_task, tip, kind, duration_minutes, start_label, end_label, done, completed_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
  );

  let nextPos = doneBlocks.length;
  for (const b of input.blocks) {
    insertStmt.run(
      planId,
      nextPos,
      b.title,
      b.parentTask,
      b.tip,
      b.kind,
      b.durationMinutes,
      b.startLabel,
      b.endLabel
    );
    nextPos += 1;
  }

  const doneMinutes = doneBlocks.reduce((sum, b) => sum + b.durationMinutes, 0);
  const newMinutes = input.blocks.reduce((sum, b) => sum + b.durationMinutes, 0);
  db.prepare('UPDATE plans SET energy = ?, strategy_note = ?, available_minutes = ? WHERE id = ? AND user_id = ?').run(
    input.energy,
    input.strategyNote,
    Math.max(15, Math.min(480, doneMinutes + newMinutes)),
    planId,
    userId
  );

  return getPlanById(db, planId, userId);
}

export function updatePlanMeta(
  db: DatabaseSync,
  userId: number,
  planId: number,
  patch: { isPinned?: boolean; title?: string }
): FocusPlan | null {
  const plan = getPlanById(db, planId, userId);
  if (!plan) return null;

  const nextPinned = patch.isPinned !== undefined ? (patch.isPinned ? 1 : 0) : plan.isPinned ? 1 : 0;
  const nextTitle = patch.title !== undefined && patch.title.trim() ? patch.title.trim() : plan.title;

  db.prepare('UPDATE plans SET is_pinned = ?, title = ? WHERE id = ? AND user_id = ?').run(
    nextPinned,
    nextTitle,
    planId,
    userId
  );

  return getPlanById(db, planId, userId);
}

export function duplicatePlan(
  db: DatabaseSync,
  userId: number,
  planId: number,
  opts?: { resetDone?: boolean; startLabel?: string; titleSuffix?: string }
): FocusPlan | null {
  const source = getPlanById(db, planId, userId);
  if (!source) return null;

  const suffix = opts?.titleSuffix ?? '';
  const title = suffix ? `${source.title}${suffix}` : source.title;
  let cursor = opts?.startLabel ?? formatClock(new Date());

  const blocks = source.blocks.map((b) => {
    const startLabel = cursor;
    const endLabel = addMinutesToLabel(startLabel, b.durationMinutes);
    cursor = endLabel;
    return {
      title: b.title,
      parentTask: b.parentTask,
      tip: b.tip,
      kind: b.kind,
      durationMinutes: b.durationMinutes,
      startLabel,
      endLabel,
    };
  });

  return savePlan(db, userId, {
    title,
    brainDump: source.brainDump,
    energy: source.energy,
    availableMinutes: source.availableMinutes,
    provider: source.provider,
    strategyNote: source.strategyNote,
    isPinned: false,
    blocks,
  });
}

export function deletePlan(db: DatabaseSync, userId: number, planId: number): boolean {
  const res = db.prepare('DELETE FROM plans WHERE id = ? AND user_id = ?').run(planId, userId);
  return res.changes > 0;
}

export function updateBlock(
  db: DatabaseSync,
  userId: number,
  blockId: number,
  patch: {
    done?: boolean;
    completedMinutes?: number;
    title?: string;
    durationMinutes?: number;
    recalculateFromNow?: boolean;
    nowLabel?: string;
  }
): { block: TimeboxBlock; plan: FocusPlan } | null {
  const existing = db
    .prepare(
      `SELECT b.* FROM blocks b
       JOIN plans p ON p.id = b.plan_id
       WHERE b.id = ? AND p.user_id = ?`
    )
    .get(blockId, userId) as unknown as BlockRow | undefined;
  if (!existing) return null;

  const nextDuration =
    patch.durationMinutes !== undefined
      ? Math.max(1, Math.min(480, Math.round(patch.durationMinutes)))
      : existing.duration_minutes;
  const nextEndLabel =
    patch.durationMinutes !== undefined
      ? addMinutesToLabel(existing.start_label, nextDuration)
      : existing.end_label;

  const nextDone = patch.done !== undefined ? (patch.done ? 1 : 0) : existing.done;
  const nextCompletedMinutes =
    patch.completedMinutes !== undefined
      ? Math.max(0, Math.round(patch.completedMinutes))
      : patch.done === true && existing.completed_minutes === 0
      ? nextDuration
      : patch.done === false
      ? 0
      : existing.completed_minutes;
  const nextTitle = patch.title !== undefined && patch.title.trim() ? patch.title.trim() : existing.title;

  db.prepare(
    'UPDATE blocks SET done = ?, completed_minutes = ?, title = ?, duration_minutes = ?, end_label = ? WHERE id = ?'
  ).run(nextDone, nextCompletedMinutes, nextTitle, nextDuration, nextEndLabel, blockId);

  if (patch.done === true || (patch.completedMinutes !== undefined && patch.completedMinutes > existing.completed_minutes)) {
    const delta = Math.max(0, nextCompletedMinutes - existing.completed_minutes);
    const today = isoDateOffset(0);
    db.prepare(
      `INSERT INTO user_daily_checkins (user_id, day_iso, focus_minutes) VALUES (?, ?, ?)
       ON CONFLICT(user_id, day_iso) DO UPDATE SET focus_minutes = focus_minutes + excluded.focus_minutes`
    ).run(userId, today, delta);
  }

  let plan: FocusPlan | null = null;
  if (patch.recalculateFromNow) {
    plan = recalculatePlanTimestamps(db, userId, existing.plan_id, {
      fromNow: true,
      startLabel: patch.nowLabel ?? formatClock(new Date()),
    });
  } else if (patch.durationMinutes !== undefined) {
    plan = recalculatePlanTimestamps(db, userId, existing.plan_id, { fromNow: false });
  } else {
    plan = getPlanById(db, existing.plan_id, userId);
  }

  const updated = db.prepare('SELECT * FROM blocks WHERE id = ?').get(blockId) as unknown as BlockRow;
  return { block: mapBlock(updated), plan: plan! };
}

export function addManualBlock(
  db: DatabaseSync,
  userId: number,
  planId: number,
  input: { title: string; durationMinutes: number; kind?: BlockKind }
): { block: TimeboxBlock; plan: FocusPlan } | null {
  const plan = getPlanById(db, planId, userId);
  if (!plan) return null;

  const durationMinutes = Math.max(1, Math.min(480, Math.round(input.durationMinutes)));
  const nextPos = plan.blocks.length;
  const startLabel = plan.blocks.length > 0 ? plan.blocks[plan.blocks.length - 1].endLabel : formatClock(new Date());
  const endLabel = addMinutesToLabel(startLabel, durationMinutes);
  const kind: BlockKind = input.kind ?? 'focus';
  const tip =
    kind === 'break'
      ? 'Step away from the screen so your next block stays sharp.'
      : kind === 'warmup'
      ? 'Start light—just build easy momentum.'
      : 'Stay on this single step until the timer finishes.';

  const res = db
    .prepare(
      `INSERT INTO blocks (plan_id, position, title, parent_task, tip, kind, duration_minutes, start_label, end_label, done, completed_minutes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
    )
    .run(planId, nextPos, input.title.trim(), input.title.trim(), tip, kind, durationMinutes, startLabel, endLabel);

  const row = db.prepare('SELECT * FROM blocks WHERE id = ?').get(Number(res.lastInsertRowid)) as unknown as BlockRow;
  const updatedPlan = getPlanById(db, planId, userId)!;
  return { block: mapBlock(row), plan: updatedPlan };
}

export function deleteBlock(
  db: DatabaseSync,
  userId: number,
  blockId: number
): { deleted: boolean; plan: FocusPlan | null } {
  const existing = db
    .prepare(
      `SELECT b.plan_id FROM blocks b
       JOIN plans p ON p.id = b.plan_id
       WHERE b.id = ? AND p.user_id = ?`
    )
    .get(blockId, userId) as unknown as { plan_id: number } | undefined;
  if (!existing) return { deleted: false, plan: null };

  const res = db.prepare('DELETE FROM blocks WHERE id = ?').run(blockId);
  if (res.changes === 0) return { deleted: false, plan: null };

  const updatedPlan = recalculatePlanTimestamps(db, userId, existing.plan_id, { fromNow: false });
  return { deleted: true, plan: updatedPlan };
}

export function listParkedThoughts(db: DatabaseSync, userId: number): ParkedThought[] {
  const rows = db
    .prepare('SELECT * FROM parked_thoughts WHERE user_id = ? ORDER BY id DESC LIMIT 30')
    .all(userId) as unknown as ThoughtRow[];
  return rows.map(mapThought);
}

export function addParkedThought(db: DatabaseSync, userId: number, text: string): ParkedThought {
  const now = new Date().toISOString();
  const res = db
    .prepare('INSERT INTO parked_thoughts (user_id, text, created_at) VALUES (?, ?, ?)')
    .run(userId, text.trim(), now);
  const row = db
    .prepare('SELECT * FROM parked_thoughts WHERE id = ?')
    .get(Number(res.lastInsertRowid)) as unknown as ThoughtRow;
  return mapThought(row);
}

export function deleteParkedThought(db: DatabaseSync, userId: number, thoughtId: number): boolean {
  const res = db
    .prepare('DELETE FROM parked_thoughts WHERE id = ? AND user_id = ?')
    .run(thoughtId, userId);
  return res.changes > 0;
}

export function setCredentials(
  db: DatabaseSync,
  userId: number,
  recoveryHash: string,
  passwordHash?: string
): void {
  if (passwordHash) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
  }
  db.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').run(recoveryHash, userId);
}

export function listLater(db: DatabaseSync, userId: number): LaterTask[] {
  const rows = db
    .prepare('SELECT id, title, duration_minutes FROM later_tasks WHERE user_id = ? ORDER BY id DESC')
    .all(userId) as unknown as Array<{ id: number; title: string; duration_minutes: number }>;
  return rows.map((r) => ({ id: r.id, title: r.title, durationMinutes: r.duration_minutes }));
}

export function deleteLater(db: DatabaseSync, userId: number, id: number): boolean {
  const res = db
    .prepare('DELETE FROM later_tasks WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return res.changes > 0;
}

export function carryOverPlan(
  db: DatabaseSync,
  userId: number,
  planId: number,
  keepIds: number[],
  startLabel?: string
): FocusPlan | null {
  const old = getPlanById(db, planId, userId);
  if (!old) return null;
  const pending = old.blocks.filter((b) => !b.done);
  if (pending.length === 0) return getLatestPlan(db, userId);

  const keepSet = new Set(keepIds);
  let cursor = startLabel ?? formatClock(new Date());
  const kept = pending
    .filter((b) => keepSet.has(b.id))
    .map((b) => {
      const start = cursor;
      const end = addMinutesToLabel(start, b.durationMinutes);
      cursor = end;
      return {
        title: b.title,
        parentTask: b.parentTask,
        tip: b.tip,
        kind: b.kind,
        durationMinutes: b.durationMinutes,
        startLabel: start,
        endLabel: end,
      };
    });

  let createdPlan: FocusPlan | null = null;
  db.exec('BEGIN');
  try {
    if (kept.length > 0) {
      createdPlan = savePlan(db, userId, {
        title: old.title,
        brainDump: old.brainDump,
        energy: old.energy,
        availableMinutes: Math.max(15, kept.reduce((n, b) => n + b.durationMinutes, 0)),
        provider: old.provider,
        strategyNote: 'Carried over unfinished blocks from your previous session.',
        isPinned: false,
        blocks: kept,
      });
    }
    const laterStmt = db.prepare(
      'INSERT INTO later_tasks (user_id, title, duration_minutes, created_at) VALUES (?, ?, ?, ?)'
    );
    const removeStmt = db.prepare('DELETE FROM blocks WHERE id = ?');
    const nowIso = new Date().toISOString();
    for (const b of pending) {
      if (!keepSet.has(b.id)) {
        laterStmt.run(userId, b.title, b.durationMinutes, nowIso);
      }
      removeStmt.run(b.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return createdPlan ?? getLatestPlan(db, userId);
}

export function getStreakSummary(db: DatabaseSync, userId: number): StreakSummary {
  const todayIso = isoDateOffset(0);
  const checkins = db
    .prepare('SELECT day_iso, focus_minutes FROM user_daily_checkins WHERE user_id = ?')
    .all(userId) as Array<{
    day_iso: string;
    focus_minutes: number;
  }>;
  const byDay = new Map(checkins.map((c) => [c.day_iso, c.focus_minutes]));

  const weekDots: DayDot[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const iso = isoDateOffset(offset);
    const mins = byDay.get(iso) ?? 0;
    weekDots.push({
      label: shortWeekday(iso),
      date: iso,
      completed: mins > 0,
      isToday: offset === 0,
    });
  }

  let streakDays = 0;
  for (let offset = 0; offset < 60; offset += 1) {
    const iso = isoDateOffset(offset);
    if ((byDay.get(iso) ?? 0) > 0) {
      streakDays += 1;
    } else if (offset === 0) {
      continue;
    } else {
      break;
    }
  }

  const latest = getLatestPlan(db, userId);
  const totalBlocks = latest ? latest.blocks.length : 0;
  const completedBlocks = latest ? latest.blocks.filter((b) => b.done).length : 0;

  return {
    streakDays,
    todayCounted: (byDay.get(todayIso) ?? 0) > 0,
    todayMinutes: byDay.get(todayIso) ?? 0,
    completedBlocks,
    totalBlocks,
    weekDots,
  };
}

export function formatClock(date: Date): string {
  const hours24 = date.getHours();
  const mins = date.getMinutes();
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function addMinutesToLabel(label: string, deltaMinutes: number): string {
  const match = label.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return label;
  let hours = Number(match[1]);
  const mins = Number(match[2]);
  const ampm = match[3].toUpperCase();
  if (ampm === 'PM' && hours !== 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;
  const total = ((hours * 60 + mins + deltaMinutes) % (24 * 60) + 24 * 60) % (24 * 60);
  const nextHours24 = Math.floor(total / 60);
  const nextMins = total % 60;
  const nextAmPm = nextHours24 >= 12 ? 'PM' : 'AM';
  const nextHours12 = nextHours24 % 12 === 0 ? 12 : nextHours24 % 12;
  return `${nextHours12}:${String(nextMins).padStart(2, '0')} ${nextAmPm}`;
}
