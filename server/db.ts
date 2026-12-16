import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AuthUser, BlockKind, DayDot, EnergyLevel, FocusPlan, StreakSummary, TimeboxBlock } from './types.js';

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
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

function isoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function shortWeekday(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()] ?? 'T';
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolved = dbPath ?? process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'focuspulse.db');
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
  `);

  migrateLegacySchema(db);
  return db;
}

function migrateLegacySchema(db: DatabaseSync): void {
  if (!(db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).some((c) => c.name === 'recovery_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN recovery_hash TEXT');
  }
  db.exec('CREATE TABLE IF NOT EXISTS later_tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, duration_minutes INTEGER NOT NULL, created_at TEXT NOT NULL)');
  const cols = db.prepare('PRAGMA table_info(plans)').all() as Array<{ name: string }>;
  const hasUserId = cols.some((c) => c.name === 'user_id');
  if (!hasUserId) {
    db.exec('ALTER TABLE plans ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1');
  }
}

export function findUserByUsername(db: DatabaseSync, username: string): UserRow | null {
  const row = db
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
    .get(username.trim()) as unknown as UserRow | undefined;
  return row ?? null;
}

export function findUserById(db: DatabaseSync, id: number): AuthUser | null {
  const row = db
    .prepare('SELECT id, username FROM users WHERE id = ?')
    .get(id) as unknown as AuthUser | undefined;
  return row ?? null;
}

export function createUser(db: DatabaseSync, username: string, passwordHash: string): AuthUser {
  const now = new Date().toISOString();
  const res = db
    .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
    .run(username.trim(), passwordHash, now);
  const userId = Number(res.lastInsertRowid);
  return { id: userId, username: username.trim() };
}

export function seedStarterPlanForUser(db: DatabaseSync, userId: number): void {
  const insertCheckin = db.prepare(
    'INSERT OR IGNORE INTO user_daily_checkins (user_id, day_iso, focus_minutes) VALUES (?, ?, ?)'
  );
  insertCheckin.run(userId, isoDateOffset(0), 0);

  const now = new Date().toISOString();
  const sampleDump =
    'Review today’s notes, work through main coding task, take a short stretch break, wrap up remaining follow-ups';

  const result = db
    .prepare(
      `INSERT INTO plans (user_id, title, brain_dump, energy, available_minutes, provider, strategy_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      'Starter focus flow',
      sampleDump,
      'medium',
      90,
      'local',
      'Started with a 15-minute warm-up block, followed by focused 25-minute sprints and a short breather.',
      now
    );

  const planId = Number(result.lastInsertRowid);
  const blockStmt = db.prepare(`
    INSERT INTO blocks (plan_id, position, title, parent_task, tip, kind, duration_minutes, start_label, end_label, done, completed_minutes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedBlocks: Array<[string, string, string, BlockKind, number, string, string]> = [
    [
      'Skim today’s notes & pick your first clear goal',
      'Review today’s notes',
      'Write down the single concrete outcome you want from this session.',
      'warmup',
      15,
      '1:00 PM',
      '1:15 PM',
    ],
    [
      'Core build sprint on your main task',
      'Work through main coding task',
      'Silence notifications until this block’s timer ring finishes.',
      'focus',
      25,
      '1:15 PM',
      '1:40 PM',
    ],
    [
      'Stand up, stretch & refill water',
      'Take a short stretch break',
      'Step away from the screen for a few minutes so your next round stays sharp.',
      'break',
      5,
      '1:40 PM',
      '1:45 PM',
    ],
    [
      'Test, polish & check off remaining items',
      'Wrap up remaining follow-ups',
      'Verify what works before closing out the session.',
      'focus',
      25,
      '1:45 PM',
      '2:10 PM',
    ],
  ];

  seedBlocks.forEach((b, idx) => {
    blockStmt.run(planId, idx, b[0], b[1], b[2], b[3], b[4], b[5], b[6], 0, 0);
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
    createdAt: row.created_at,
    blocks,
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

export function listRecentPlans(db: DatabaseSync, userId: number, limit = 8): FocusPlan[] {
  const rows = db
    .prepare('SELECT * FROM plans WHERE user_id = ? ORDER BY id DESC LIMIT ?')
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
    blocks: Array<Omit<TimeboxBlock, 'id' | 'planId' | 'position' | 'done' | 'completedMinutes'>>;
  }
): FocusPlan {
  const now = new Date().toISOString();
  const planRes = db
    .prepare(
      `INSERT INTO plans (user_id, title, brain_dump, energy, available_minutes, provider, strategy_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      input.title,
      input.brainDump,
      input.energy,
      input.availableMinutes,
      input.provider,
      input.strategyNote,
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

export function carryOverPlan(db: DatabaseSync, userId: number, planId: number, keepIds: number[]): boolean {
  const old = getPlanById(db, planId, userId);
  if (!old) return false;
  const pending = old.blocks.filter((b) => !b.done);
  let start = formatClock(new Date());
  const kept = pending.filter((b) => keepIds.includes(b.id)).map((b) => {
    const moved = { ...b, startLabel: start, endLabel: addMinutesToLabel(start, b.durationMinutes) };
    start = moved.endLabel;
    return moved;
  });
  db.exec('BEGIN');
  try {
    if (kept.length) {
      savePlan(db, userId, { ...old, availableMinutes: kept.reduce((n, b) => n + b.durationMinutes, 0), blocks: kept });
    }
    const remove = db.prepare('DELETE FROM blocks WHERE id = ?');
    const later = db.prepare('INSERT INTO later_tasks (user_id, title, duration_minutes, created_at) VALUES (?, ?, ?, ?)');
    pending.filter((b) => !keepIds.includes(b.id)).forEach((b) => later.run(userId, b.title, b.durationMinutes, new Date().toISOString()));
    pending.forEach((b) => remove.run(b.id));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return true;
}

export function setCredentials(db: DatabaseSync, userId: number, recoveryHash: string, passwordHash?: string): void {
  if (passwordHash) db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
  db.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').run(recoveryHash, userId);
}

export function listLater(db: DatabaseSync, userId: number): Array<{ id: number; title: string }> {
  return db.prepare('SELECT id, title FROM later_tasks WHERE user_id = ? ORDER BY id').all(userId) as unknown as Array<{ id: number; title: string }>;
}

export function deleteLater(db: DatabaseSync, userId: number, id: number): void {
  db.prepare('DELETE FROM later_tasks WHERE id = ? AND user_id = ?').run(id, userId);
}

export function updateBlock(
  db: DatabaseSync,
  userId: number,
  blockId: number,
  patch: { done?: boolean; completedMinutes?: number; title?: string; durationMinutes?: number }
): TimeboxBlock | null {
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

  const updated = db.prepare('SELECT * FROM blocks WHERE id = ?').get(blockId) as unknown as BlockRow;
  return mapBlock(updated);
}

export function addManualBlock(
  db: DatabaseSync,
  userId: number,
  planId: number,
  input: { title: string; durationMinutes: number; kind?: BlockKind }
): TimeboxBlock | null {
  const plan = getPlanById(db, planId, userId);
  if (!plan) return null;

  const durationMinutes = Math.max(1, Math.min(480, Math.round(input.durationMinutes)));
  const nextPos = plan.blocks.length;
  const startLabel = plan.blocks.length > 0 ? plan.blocks[plan.blocks.length - 1].endLabel : formatClock(new Date());
  const endLabel = addMinutesToLabel(startLabel, durationMinutes);
  const kind: BlockKind = input.kind ?? 'focus';

  const res = db
    .prepare(
      `INSERT INTO blocks (plan_id, position, title, parent_task, tip, kind, duration_minutes, start_label, end_label, done, completed_minutes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
    )
    .run(
      planId,
      nextPos,
      input.title.trim(),
      input.title.trim(),
      'Added manually to your current schedule.',
      kind,
      durationMinutes,
      startLabel,
      endLabel
    );

  const row = db.prepare('SELECT * FROM blocks WHERE id = ?').get(Number(res.lastInsertRowid)) as unknown as BlockRow;
  return mapBlock(row);
}

export function deleteBlock(db: DatabaseSync, userId: number, blockId: number): boolean {
  const res = db
    .prepare(
      `DELETE FROM blocks
       WHERE id = ? AND plan_id IN (SELECT id FROM plans WHERE user_id = ?)`
    )
    .run(blockId, userId);
  return res.changes > 0;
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
  const total = (hours * 60 + mins + deltaMinutes) % (24 * 60);
  const nextHours24 = Math.floor(total / 60);
  const nextMins = total % 60;
  const nextAmPm = nextHours24 >= 12 ? 'PM' : 'AM';
  const nextHours12 = nextHours24 % 12 === 0 ? 12 : nextHours24 % 12;
  return `${nextHours12}:${String(nextMins).padStart(2, '0')} ${nextAmPm}`;
}
